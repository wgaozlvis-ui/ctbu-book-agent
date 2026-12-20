// cloudfunctions/order/index.js - 交接约定记录
// 本小程序为免费互助工具：不参与线上收款、不抽成、无资金往来。
// 约定仅作为双方的「交接约定凭证」，费用由双方线下当面自行结清。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const user = await getUser(OPENID);

  switch (event.action) {
    // ===== 创建交接约定（免费工具，无线上收款环节）=====
    case 'create': {
      if (!user) return err('请先登录');
      if (!user.profileComplete) return err('请先在「我的-学号认证」补全资料后再发起约定');
      if (!user.verified) return err('请先完成学号认证后再发起约定');

      const { bookId, deliveryType, deliveryInfo, message } = event;
      const bookRes = await db.collection('books').doc(bookId).get().catch(() => null);
      if (!bookRes || !bookRes.data) return err('书籍不存在');
      const book = bookRes.data;
      if (book.status !== 'onsale') return err('书籍已交接或已下架');
      // 测试模式：允许约定自己发布的书籍（方便单账号走通流程）；正式上线前请恢复下面这行
      // if (book.sellerId === user._id) return err('不能约定自己发布的书籍');

      const orderNo = 'CTBU' + Date.now() + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
      const pickupCode = deliveryType === 'pickup' ? String(Math.floor(100000 + Math.random() * 900000)) : '';
      const addRes = await db.collection('orders').add({
        data: {
          orderNo,
          bookId,
          bookTitle: book.title,
          bookImage: book.images[0],
          buyerId: user._id,
          sellerId: book.sellerId,
          price: book.price, // 参考价格仅为双方线下约定的参考价
          total: book.price,
          deliveryType, // pickup / errand / express
          deliveryInfo: deliveryInfo || {},
          message: message || '',
          status: 'confirmed', // confirmed / delivering / completed / cancelled
          pickupCode,
          reviewed: false,
          createdAt: Date.now(),
        },
      });

      // 锁定书籍（已约定，避免重复发起约定）
      await db.collection('books').doc(bookId).update({
        data: { status: 'sold', soldAt: Date.now() },
      }).catch(() => {});

      // 双方通知
      await notify(db, user._id, 'order', '✅ 交接约定已创建',
        deliveryType === 'pickup'
          ? `《${book.title}》约定达成，取书码 ${pickupCode}，请按时到${(deliveryInfo && deliveryInfo.spot) || '约定地点'}与对方当面交接，费用请当面结清`
          : `《${book.title}》约定达成，请与对方保持联系，费用请双方自行协商结清`,
        `/pages/order-detail/order-detail?id=${addRes._id}`);
      await notify(db, book.sellerId, 'order', '📕 你有新的交接约定',
        `《${book.title}》有同学向你发起约定${deliveryType === 'pickup' ? '，取书码 ' + pickupCode : ''}，请按约定交接，费用请双方当面结清`,
        `/pages/order-detail/order-detail?id=${addRes._id}`);
      return ok({ orderId: addRes._id, orderNo });
    }

    // ===== 提供方标记交接完成 =====
    case 'markDelivered': {
      if (!user) return err('请先登录');
      const order = await getOrder(event.orderId);
      if (!order) return err('约定不存在');
      if (order.sellerId !== user._id) return err('无权操作该约定');
      if (order.status !== 'confirmed' && order.status !== 'paid') return err('当前状态不允许此操作');

      const patch = { status: 'delivering', updatedAt: Date.now() };
      // 快递单号（快递模式下由提供方填写）
      if (order.deliveryType === 'express' && event.trackingNo) {
        patch['deliveryInfo.trackingNo'] = event.trackingNo;
      }
      await db.collection('orders').doc(order._id).update({ data: patch });

      await notify(db, order.buyerId, 'order', '📦 对方已标记发出',
        `《${order.bookTitle}》已${order.deliveryType === 'express' ? '快递发出' : '交接完成'}，请注意查收`,
        `/pages/order-detail/order-detail?id=${order._id}`);
      return ok({ success: true });
    }

    // ===== 需求方确认交接（约定完成）=====
    case 'confirm': {
      if (!user) return err('请先登录');
      const order = await getOrder(event.orderId);
      if (!order) return err('约定不存在');
      if (order.buyerId !== user._id) return err('无权操作该约定');
      if (order.status !== 'confirmed' && order.status !== 'paid' && order.status !== 'delivering') return err('当前状态不允许确认交接');

      await db.collection('orders').doc(order._id).update({
        data: { status: 'completed', completedAt: Date.now() },
      });

      // 双方积分 +20（互助激励）
      await db.collection('users').doc(order.sellerId).update({ data: { points: _.inc(20) } });
      await db.collection('users').doc(order.buyerId).update({ data: { points: _.inc(20) } });

      await notify(db, order.sellerId, 'order', '✅ 交接完成',
        `《${order.bookTitle}》对方已确认收到，约定顺利完成，记得互相评价哦`,
        `/pages/order-detail/order-detail?id=${order._id}`);
      return ok({ success: true });
    }

    // ===== 取消交接约定（交接完成前）=====
    case 'cancel': {
      if (!user) return err('请先登录');
      const order = await getOrder(event.orderId);
      if (!order) return err('约定不存在');
      if (order.buyerId !== user._id && order.sellerId !== user._id) return err('无权操作该约定');
      // 免费工具无资金往来：交接完成前（confirmed/paid）双方均可取消；旧数据 unpaid 也可取消
      if (order.status !== 'confirmed' && order.status !== 'paid' && order.status !== 'unpaid') {
        return err('该约定已进入交接/完成阶段，无法取消，请与对方协商');
      }

      await db.collection('orders').doc(order._id).update({
        data: { status: 'cancelled', updatedAt: Date.now() },
      });
      // 恢复书籍为在架状态
      await db.collection('books').doc(order.bookId).update({
        data: { status: 'onsale', soldAt: null },
      }).catch(() => {});
      // 通知对方
      const peerId = order.buyerId === user._id ? order.sellerId : order.buyerId;
      await notify(db, peerId, 'order', '❌ 交接约定已取消',
        `《${order.bookTitle}》的约定已被取消，书籍已重新发布`,
        `/pages/order-detail/order-detail?id=${order._id}`);
      return ok({ success: true });
    }

    // ===== 约定详情 =====
    case 'detail': {
      if (!user) return err('请先登录');
      const order = await getOrder(event.orderId);
      if (!order) return err('约定不存在');
      if (order.buyerId !== user._id && order.sellerId !== user._id) return err('无权查看该约定');

      const bookRes = await db.collection('books').doc(order.bookId).get().catch(() => ({ data: {} }));
      // 约定书籍封面图（cloud://）转 https 临时链接
      let bookImage = order.bookImage || '';
      if (bookImage && bookImage.startsWith('cloud://')) {
        try {
          const r = await cloud.getTempFileURL({ fileList: [bookImage] });
          if (r.fileList && r.fileList[0]) bookImage = r.fileList[0].tempFileURL || bookImage;
        } catch (e) {}
      }
      const peerId = order.buyerId === user._id ? order.sellerId : order.buyerId;
      const peerRes = await db.collection('users').doc(peerId).get().catch(() => ({ data: {} }));
      // 对方头像也转 https
      let peerAvatar = peerRes.data.avatarUrl || '';
      if (peerAvatar && peerAvatar.startsWith('cloud://')) {
        try {
          const r = await cloud.getTempFileURL({ fileList: [peerAvatar] });
          if (r.fileList && r.fileList[0]) peerAvatar = r.fileList[0].tempFileURL || peerAvatar;
        } catch (e) {}
      }

      return ok({
        order: { ...order, bookImage },
        book: bookRes.data,
        counterpart: {
          _id: peerId,
          nickname: peerRes.data.nickname,
          department: peerRes.data.department,
          avatarUrl: peerAvatar,
        },
        isBuyer: order.buyerId === user._id,
      });
    }

    // ===== 我的约定 =====
    case 'myOrders': {
      if (!user) return err('请先登录');
      const role = event.role === 'sell' ? 'sellerId' : 'buyerId';
      const res = await db.collection('orders')
        .where({ [role]: user._id, status: _.neq('cancelled') })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      const list = res.data;
      // 约定书籍封面图批量转 https
      const ids = list.map((o) => o.bookImage).filter((i) => i && i.startsWith && i.startsWith('cloud://'));
      if (ids.length) {
        try {
          const r = await cloud.getTempFileURL({ fileList: [...new Set(ids)] });
          const map = {};
          r.fileList.forEach((f) => { map[f.fileID] = f.tempFileURL || f.fileID; });
          list.forEach((o) => {
            if (o.bookImage && map[o.bookImage]) o.bookImage = map[o.bookImage];
          });
        } catch (e) {}
      }
      return ok({
        list: list.map((o) => ({ ...o, role: role === 'buyerId' ? 'buyer' : 'seller' })),
      });
    }

    // ===== 评价 =====
    case 'review': {
      if (!user) return err('请先登录');
      const order = await getOrder(event.orderId);
      if (!order) return err('约定不存在');
      if (order.buyerId !== user._id) return err('仅领取方可评价');
      if (order.status !== 'completed') return err('交接完成后才能评价');
      if (order.reviewed) return err('该约定已评价');

      const { rating, content } = event;
      if (!rating || rating < 1 || rating > 5) return err('评分有误');

      const toUserId = order.sellerId;
      await db.collection('reviews').add({
        data: {
          orderId: order._id,
          fromUserId: user._id,
          toUserId,
          bookTitle: order.bookTitle,
          rating: Number(rating),
          content: content || '',
          createdAt: Date.now(),
        },
      });
      await db.collection('orders').doc(order._id).update({ data: { reviewed: true } });

      // 更新对方信用分：5星+2 4星+1 3星0 2星-1 1星-2（基线100，范围[60,150]）
      const delta = ({ 5: 2, 4: 1, 3: 0, 2: -1, 1: -2 })[Number(rating)] || 0;
      if (delta !== 0) {
        await db.collection('users').doc(toUserId).update({
          data: { creditScore: _.inc(delta) },
        });
      }

      await notify(db, toUserId, 'order', '⭐ 收到新评价',
        `你收到了一条${rating}星评价：「${(content || '无文字评价').slice(0, 20)}」`,
        `/pages/order-detail/order-detail?id=${order._id}`);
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

async function getOrder(orderId) {
  const res = await db.collection('orders').doc(orderId).get().catch(() => null);
  return res ? res.data : null;
}

async function notify(db, userId, type, title, content, link) {
  await db.collection('notifications').add({
    data: { userId, type, title, content, link: link || '', read: false, createdAt: Date.now() },
  });
}

function ok(data) { return { code: 0, data }; }
function err(message) { return { code: 1, message }; }
