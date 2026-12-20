// cloudfunctions/wanted/index.js - 需求专区
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const DEADLINE_DAYS = 30;
const CAMPUSES = ['南岸校区', '兰花湖片区', '茶园校区'];

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const user = await getUser(OPENID);

  switch (event.action) {
    // ===== 发布需求 =====
    case 'create': {
      if (!user) return err('请先登录');
      if (!user.verified) return err('请先完成学号认证后再发布需求');

      const { title, course, expectPrice, condition } = event;
      if (typeof title !== 'string' || !title.trim() || title.length > 60) return err('请填写60字以内的书名');
      if (condition && !['S', 'A', 'B', 'C'].includes(condition)) return err('品相要求有误');
      if (expectPrice !== null && expectPrice !== undefined && expectPrice !== '' && (!Number.isFinite(Number(expectPrice)) || Number(expectPrice) <= 0 || Number(expectPrice) > 200)) return err('预算需在0—200元之间');
      if (event.campus && !CAMPUSES.includes(event.campus)) return err('请选择有效校区');
      const isbn = typeof event.isbn === 'string' ? event.isbn.replace(/[-\s]/g, '') : '';
      if (isbn && !/^(?:97[89]\d{10}|\d{9}[0-9Xx])$/.test(isbn)) return err('请核对10位或13位ISBN');

      const now = Date.now();
      const addRes = await db.collection('wanteds').add({
        data: {
          userId: user._id,
          userNickname: user.nickname || 'CTBU同学',
          userDept: user.department || '',
          title: title.trim(),
          course: typeof course === 'string' ? course.trim().slice(0, 40) : '',
          expectPrice: expectPrice ? Number(expectPrice) : null,
          campus: event.campus || '',
          isbn,
          edition: typeof event.edition === 'string' ? event.edition.trim().slice(0, 40) : '',
          condition: condition || '',
          status: 'active',
          deadline: now + DEADLINE_DAYS * 24 * 3600 * 1000,
          createdAt: now,
        },
      });

      // 积分 +5
      await db.collection('users').doc(user._id).update({ data: { points: _.inc(5) } });
      return ok({ wantedId: addRes._id });
    }

    // ===== 需求大厅列表 =====
    case 'list': {
      // 刷新过期状态
      const now = Date.now();
      await db.collection('wanteds')
        .where({ status: 'active', deadline: _.lt(now) })
        .update({ data: { status: 'expired' } }).catch(() => {});

      const page = Number.isInteger(event.page) && event.page >= 0 ? Math.min(event.page, 1000) : 0;
      const pageSize = Number.isInteger(event.pageSize) && event.pageSize > 0 ? Math.min(event.pageSize, 30) : 10;
      const conditions = { status: 'active', deadline: _.gt(now) };
      if (CAMPUSES.includes(event.campus)) conditions.campus = event.campus;
      if (event.mine === true) {
        if (!user) return err('请先登录');
        conditions.userId = user._id;
      }
      const res = await db.collection('wanteds')
        .where(conditions)
        .orderBy('createdAt', 'desc')
        .skip(page * pageSize)
        .limit(pageSize)
        .get();

      const list = res.data.map((w) => ({
        _id: w._id, title: w.title, course: w.course, expectPrice: w.expectPrice, condition: w.condition,
        campus: w.campus || '', isbn: w.isbn || '', edition: w.edition || '',
        userNickname: w.userNickname, userDept: w.userDept, createdAt: w.createdAt,
        isMine: !!user && w.userId === user._id,
        daysLeft: Math.max(1, Math.ceil((w.deadline - now) / (24 * 3600 * 1000))),
      }));
      return ok({ list });
    }

    // ===== 我的需求 =====
    case 'myWanteds': {
      if (!user) return err('请先登录');
      const res = await db.collection('wanteds')
        .where({ userId: user._id })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      return ok({ list: res.data });
    }

    // ===== 关闭需求 =====
    case 'close': {
      if (!user) return err('请先登录');
      const res = await db.collection('wanteds').doc(event.wantedId).get().catch(() => null);
      if (!res || !res.data) return err('需求不存在');
      if (res.data.userId !== user._id) return err('只能操作自己的需求');
      await db.collection('wanteds').doc(event.wantedId).update({
        data: { status: 'closed' },
      });
      return ok({ success: true });
    }

    default:
      return err('未知操作');
  }
};

async function getUser(openid) {
  const res = await db.collection('users').where({ _openid: openid }).get();
  return res.data[0] || null;
}

function ok(data) { return { code: 0, data }; }
function err(message) { return { code: 1, message }; }
