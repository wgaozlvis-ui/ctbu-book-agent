// cloudfunctions/login/index.js - 登录与用户资料
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const users = db.collection('users');

  switch (event.action) {
    case 'profile': {
      // 获取或创建用户 + 统计数据
      let user = await findUser(users, OPENID);
      let justCreated = false;
      if (!user) {
        const now = Date.now();
        const addRes = await users.add({
          data: {
            _openid: OPENID,
            nickname: '',
            avatarUrl: '',
            studentId: '',
            realName: '',
            department: '',
            grade: '',
            verified: false,        // 新用户未认证，必须补全资料后才视为已认证
            verifyStatus: '',
            profileComplete: false, // 资料是否完整（昵称/学号/院系/年级）
            creditScore: 100,
            points: 0,
            favorites: [],
            createdAt: now,
          },
        });
        user = { _id: addRes._id };
        justCreated = true;
      }

      const stats = {
        onSale: await countBy(db, 'books', { sellerId: user._id, status: 'onsale' }),
        sold: await countBy(db, 'books', { sellerId: user._id, status: 'sold' }),
        wanted: await countBy(db, 'wanteds', { userId: user._id, status: 'active' }),
        points: user.points || 0,
      };

      return ok({
        user: sanitize(user),
        stats,
        justCreated, // 首次登录，前端可用此判断是否弹窗引导补全资料
      });
    }

    case 'updateProfile': {
      const { nickname, avatarUrl } = event;
      const user = await findUser(users, OPENID);
      if (!user) return err('用户不存在');
      await users.doc(user._id).update({
        data: {
          nickname: nickname || user.nickname,
          avatarUrl: avatarUrl || user.avatarUrl,
        },
      });
      return ok({ success: true });
    }

    // ===== 必填资料补全 + CTBU 学号/班级认证 =====
    case 'completeProfile': {
      const user = await findUser(users, OPENID);
      if (!user) return err('用户不存在');

      const { nickname, studentId, realName, className, department, grade, phone, major } = event;
      const trimmedNick = (nickname || '').trim();
      if (!trimmedNick) return err('请填写昵称');
      if (trimmedNick.length > 16) return err('昵称请控制在16字以内');

      // CTBU 学号规则：10 位 = 入学年份(4) + 学院代码(2) + 班级(2) + 班内序号(2)
      const sid = (studentId || '').trim();
      if (!/^\d{10}$/.test(sid)) return err('学号格式有误（CTBU 学号为 10 位数字）');
      const entranceYear = Number(sid.slice(0, 4));
      const collegeCode = sid.slice(4, 6);
      const classNo = Number(sid.slice(6, 8));
      const seqNo = Number(sid.slice(8, 10));
      const curYear = new Date().getFullYear();
      if (entranceYear < 2000 || entranceYear > curYear) return err('学号中的入学年份有误');
      if (seqNo === 0) return err('学号末两位（班内序号）有误');

      const trimmedRealName = (realName || '').trim();
      if (!trimmedRealName) return err('请填写真实姓名');

      // 班级改为选填（学号中已含班级位）；填写时才校验与学号一致
      const trimmedClass = (className || '').trim();
      if (trimmedClass && !classMatches(trimmedClass, sid)) {
        return err(`班级与学号不符，学号显示为 ${classNo} 班`);
      }

      const trimmedMajor = (major || '').trim();
      if (!trimmedMajor) return err('请选择或填写专业');

      if (!department) return err('请选择院系');
      if (!grade) return err('请选择年级');
      if (Number(String(grade).slice(0, 4)) !== entranceYear) return err('年级与学号入学年份不一致');

      // 同一学号只能被一个账号认证
      const dup = await users.where({ studentId: sid, _id: _.neq(user._id) }).count();
      if (dup.total > 0) return err('该学号已被其他账号使用');

      const update = {
        nickname: trimmedNick,
        realName: trimmedRealName,
        studentId: sid,
        className: trimmedClass,
        major: trimmedMajor,
        entranceYear,
        collegeCode,
        classNo,
        department,
        grade,
        profileComplete: true,
        verified: true,          // 已通过学号规则自动校验，可正常使用
        verifyStatus: 'pending', // 人工复核兜底：后台可置 approved / rejected
        verifiedAt: Date.now(),
      };
      if (phone) update.phone = phone;

      await users.doc(user._id).update({ data: update });
      return ok({ success: true, verifyStatus: 'pending' });
    }

    // ===== 手机号快捷登录 / 绑定 =====
    case 'bindPhone': {
      const { code } = event;
      if (!code) return err('缺少授权 code');
      try {
        const r = await cloud.openapi.phonenumber.getPhoneNumber({ code });
        const phone = r.phoneInfo && r.phoneInfo.phoneNumber;
        if (!phone) return err('手机号解析失败');

        const user = await findUser(users, OPENID);
        if (!user) return err('用户不存在');

        // 同一手机号只允许绑定一个账号
        const dup = await users.where({ phone, _id: _.neq(user._id) }).count();
        if (dup.total > 0) return err('该手机号已被其他账号绑定');

        await users.doc(user._id).update({ data: { phone } });
        const phoneMask = phone.slice(0, 3) + '****' + phone.slice(7);
        return ok({ success: true, phoneMask });
      } catch (e) {
        return err('手机号组件未开通或调用失败');
      }
    }

    // ===== 退出登录 =====
    case 'logout': {
      try {
        const user = await findUser(users, OPENID);
        if (user) {
          await users.doc(user._id).update({ data: { lastLogoutAt: Date.now() } });
        }
      } catch (e) {
        // 退出不应因后端异常而阻断，前端会清理本地登录态
      }
      return ok({ success: true });
    }

    default:
      return err('未知操作');
  }
};

async function findUser(users, openid) {
  const res = await users.where({ _openid: openid }).get();
  return res.data[0] || null;
}

async function countBy(db, coll, where) {
  const res = await db.collection(coll).where(where).count();
  return res.total;
}

// 班级文本与学号中的班级位是否一致（规则与前端 utils/student-id.js 保持一致）
// 支持「会计2103班」「会计学3班」「3班」「03」
function classMatches(text, sid) {
  const nums = String(text || '').match(/\d+/g);
  if (!nums || !nums.length) return false;
  let n = nums[nums.length - 1];
  if (n.length > 2) n = n.slice(-2);
  return Number(n) === Number(sid.slice(6, 8));
}

function sanitize(u) {
  // 不下发学号/手机号/真名等敏感字段
  const { realName, studentId, phone, ...rest } = u;
  return rest;
}

function ok(data) {
  return { code: 0, data };
}
function err(message) {
  return { code: 1, message };
}