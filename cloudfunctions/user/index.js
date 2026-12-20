// cloudfunctions/user/index.js - 学号认证、收藏、通知、用户主页
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const users = db.collection('users');

  const user = await getUser(users, OPENID);
  if (!user) return err('请先登录');

  switch (event.action) {
    // ===== 学号认证 =====
    case 'submitVerify': {
      if (user.verified || user.verifyStatus === 'pending') {
        return err(user.verified ? '已通过认证' : '认证审核中，请勿重复提交');
      }
      const { studentId, realName, phone, department, grade, nickname } = event;
      if (!/^\d{8,12}$/.test(studentId)) return err('学号格式有误');
      if (!realName) return err('请填写姓名');

      const dup = await users.where({ studentId, _id: _.neq(user._id) }).count();
      if (dup.total > 0) return err('该学号已被认证，如有疑问请联系客服');

      const upd = {
        studentId, realName, phone, department, grade,
        verifyStatus: 'pending',
        verifySubmittedAt: Date.now(),
        profileComplete: true,
      };
      if (nickname) upd.nickname = nickname.trim();
      await users.doc(user._id).update({ data: upd });
      return ok({ success: true });
    }

    // ===== 管理员审核（供管理端调用）=====
    case 'reviewVerify': {
      if (!isAdmin(user)) return err('无权限');
      const { targetUserId, pass, reason } = event;
      await users.doc(targetUserId).update({
        data: pass
          ? { verified: true, verifyStatus: 'approved' }
          : { verified: false, verifyStatus: 'rejected', rejectReason: reason || '信息核验未通过' },
      });
      await addNotification(db, targetUserId, 'system',
        pass ? '认证已通过 🎉' : '认证未通过',
        pass ? '你已完成CTBU学生认证，现在可以发布教材和约定啦！' : `原因：${reason || '信息核验未通过'}，请修改后重新提交`);
      return ok({ success: true });
    }

    // ===== 公开主页（其他人查看，不含学号/手机号/真名）=====
    case 'getUserHome': {
      const targetId = event.userId;
      if (!targetId) return err('参数错误');
      const u = await users.doc(targetId).get().catch(() => null);
      if (!u || !u.data) return err('用户不存在');

      const u0 = u.data;
      // 公开字段（剔除敏感字段）
      const publicInfo = {
        _id: u0._id,
        nickname: u0.nickname || 'CTBU同学',
        avatarUrl: u0.avatarUrl || '',
        department: u0.department || '',
        grade: u0.grade || '',
        verified: !!u0.verified,
        creditScore: u0.creditScore || 100,
        createdAt: u0.createdAt || 0,
      };

      // 头像转 https tempURL（云存储默认仅创建者可读）
      if (publicInfo.avatarUrl && publicInfo.avatarUrl.startsWith('cloud://')) {
        try {
          const r = await cloud.getTempFileURL({ fileList: [publicInfo.avatarUrl] });
          if (r.fileList && r.fileList[0]) publicInfo.avatarUrl = r.fileList[0].tempFileURL || '';
        } catch (e) { console.error(e); }
      }

      // 统计：在架数 / 已售数 / 好评数
      const [onSaleRes, soldRes, goodRes] = await Promise.all([
        db.collection('books').where({ sellerId: targetId, status: 'onsale' }).count(),
        db.collection('books').where({ sellerId: targetId, status: 'sold' }).count(),
        db.collection('reviews').where({ sellerId: targetId, rating: _.gte(4) }).count(),
      ]);
      const stats = {
        onSale: onSaleRes.total,
        sold: soldRes.total,
        goodReviews: goodRes.total,
      };

      // 最近评价（最多 5 条）
      const reviewsRes = await db.collection('reviews')
        .where({ sellerId: targetId })
        .orderBy('createdAt', 'desc')
        .limit(5)
        .get();
      const reviews = reviewsRes.data || [];

      // 最新在架书籍（最多 6 本）
      const booksRes = await db.collection('books')
        .where({ sellerId: targetId, status: 'onsale' })
        .orderBy('createdAt', 'desc')
        .limit(6)
        .get();
      let books = booksRes.data || [];
      // 转 tempURL
      if (books.length) {
        const ids = [];
        books.forEach((b) => (b.images || []).forEach((i) => i.startsWith && i.startsWith('cloud://') && ids.push(i)));
        if (ids.length) {
          try {
            const r = await cloud.getTempFileURL({ fileList: [...new Set(ids)] });
            const map = {};
            r.fileList.forEach((f) => { map[f.fileID] = f.tempFileURL || ''; });
            books.forEach((b) => { b.cover = (b.images && b.images[0]) ? (map[b.images[0]] || b.images[0]) : ''; });
          } catch (e) { books.forEach((b) => { b.cover = (b.images && b.images[0]) || ''; }); }
        } else {
          books.forEach((b) => { b.cover = (b.images && b.images[0]) || ''; });
        }
      }

      return ok({
        user: publicInfo,
        stats,
        reviews: reviews.map((r) => ({
          _id: r._id,
          rating: r.rating,
          content: r.content,
          createdAt: r.createdAt,
          buyerNickname: r.buyerNickname || '匿名',
        })),
        books,
        isSelf: user._id === targetId,
      });
    }

    // ===== 收藏 =====
    case 'addFavorite': {
      await users.doc(user._id).update({
        data: { favorites: _.addToSet(event.bookId) },
      });
      return ok({ success: true });
    }

    case 'removeFavorite': {
      await users.doc(user._id).update({
        data: { favorites: _.pull(event.bookId) },
      });
      return ok({ success: true });
    }

    // ===== 通知 =====
    case 'getNotifications': {
      const res = await db.collection('notifications')
        .where({ userId: user._id })
        .orderBy('createdAt', 'desc')
        .limit(30)
        .get();
      return ok({ list: res.data });
    }

    case 'readNotification': {
      await db.collection('notifications').doc(event.notificationId).update({
        data: { read: true },
      });
      return ok({ success: true });
    }

    default:
      return err('未知操作');
  }
};

async function getUser(users, openid) {
  const res = await users.where({ _openid: openid }).get();
  return res.data[0] || null;
}

async function addNotification(db, userId, type, title, content, link) {
  await db.collection('notifications').add({
    data: { userId, type, title, content, link: link || '', read: false, createdAt: Date.now() },
  });
}

function isAdmin(user) {
  const ADMIN_OPENIDS = [''];
  return ADMIN_OPENIDS.includes(user._openid);
}

function ok(data) { return { code: 0, data }; }
function err(message) { return { code: 1, message }; }