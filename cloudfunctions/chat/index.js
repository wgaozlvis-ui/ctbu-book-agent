// cloudfunctions/chat/index.js - IM聊天
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const user = await getUser(OPENID);
  if (!user) return err('请先登录');

  switch (event.action) {
    // ===== 创建/获取会话 =====
    case 'createChat': {
      const { bookId, toUserId } = event;
      if (toUserId === user._id) return err('不能和自己聊天');
      // 资料未完整：先引导用户补全资料（昵称/学号/院系/年级）再发起联系
      if (!user.profileComplete) return err('请先在「我的-学号认证」补全资料后再联系对方');

      // 查找已有会话
      const exist = await db.collection('chats').where({
        bookId,
        participants: _.all([user._id, toUserId]),
      }).get();

      if (exist.data.length) return ok({ chatId: exist.data[0]._id });

      const bookRes = await db.collection('books').doc(bookId).get().catch(() => null);
      const peerRes = await db.collection('users').doc(toUserId).get().catch(() => null);

      const addRes = await db.collection('chats').add({
        data: {
          bookId,
          bookTitle: bookRes ? bookRes.data.title : '',
          participants: [user._id, toUserId],
          lastMessage: '',
          lastFromMe: false,
          lastTime: Date.now(),
          lastRead: true,
          createdAt: Date.now(),
        },
      });
      return ok({ chatId: addRes._id });
    }

    // ===== 会话列表 =====
    case 'getChats': {
      const res = await db.collection('chats')
        .where({ participants: user._id })
        .orderBy('lastTime', 'desc')
        .limit(50)
        .get();

      const chats = [];
      // 批量获取 peer 头像临时链接
      const peerIds = [];
      for (const c of res.data) {
        const peerId = c.participants.find((p) => p !== user._id);
        peerIds.push(peerId);
      }
      const peerMap = {};
      if (peerIds.length) {
        const userDocs = await db.collection('users').where({ _id: _.in(peerIds) }).get().catch(() => ({ data: [] }));
        (userDocs.data || []).forEach((u) => { peerMap[u._id] = u; });
        const avatarIds = Object.values(peerMap).map((u) => u.avatarUrl).filter((a) => a && a.startsWith && a.startsWith('cloud://'));
        if (avatarIds.length) {
          try {
            const r = await cloud.getTempFileURL({ fileList: [...new Set(avatarIds)] });
            const m = {};
            r.fileList.forEach((f) => { m[f.fileID] = f.tempFileURL || ''; });
            Object.values(peerMap).forEach((u) => { if (u.avatarUrl && m[u.avatarUrl]) u.avatarUrl = m[u.avatarUrl]; });
          } catch (e) {}
        }
      }
      for (const c of res.data) {
        const peerId = c.participants.find((p) => p !== user._id);
        const peer = peerMap[peerId] || {};
        chats.push({
          _id: c._id,
          bookTitle: c.bookTitle,
          bookId: c.bookId,
          peerId,
          peerName: peer.nickname || 'CTBU同学',
          peerAvatar: peer.avatarUrl || '',
          lastMessage: c.lastMessage,
          lastFromMe: c.lastFromMe,
          lastTime: c.lastTime,
          lastRead: c.lastRead,
        });
      }
      return ok({ list: chats });
    }

    // ===== 会话信息 =====
    case 'getChatInfo': {
      const res = await db.collection('chats').doc(event.chatId).get().catch(() => null);
      if (!res || !res.data) return err('会话不存在');
      const c = res.data;
      if (!c.participants.includes(user._id)) return err('无权访问该会话');
      const peerId = c.participants.find((p) => p !== user._id);
      const peerRes = await db.collection('users').doc(peerId).get().catch(() => ({ data: {} }));
      return ok({
        bookId: c.bookId,
        bookTitle: c.bookTitle,
        peerId,
        peerName: peerRes.data.nickname || 'CTBU同学',
      });
    }

    // ===== 发送消息 =====
    case 'sendMessage': {
      const { chatId, type, content } = event;
      if (!content) return err('消息不能为空');
      if (!['text', 'image'].includes(type)) return err('消息类型有误');

      const chatRes = await db.collection('chats').doc(chatId).get().catch(() => null);
      if (!chatRes || !chatRes.data) return err('会话不存在');
      const chat = chatRes.data;
      if (!chat.participants.includes(user._id)) return err('无权访问该会话');

      const msgData = {
        chatId,
        fromUserId: user._id,
        fromNickname: user.nickname || 'CTBU同学',
        type,
        content,
        createdAt: Date.now(),
      };
      const addRes = await db.collection('messages').add({ data: msgData });

      // 更新会话
      await db.collection('chats').doc(chatId).update({
        data: {
          lastMessage: type === 'image' ? '[图片]' : String(content).slice(0, 50),
          lastFromMe: true, // 相对发送者；接收方未读
          lastTime: msgData.createdAt,
          lastRead: false,
        },
      });

      // 通知对方（轻提醒，不推送重复消息内容）
      const peerId = chat.participants.find((p) => p !== user._id);
      await notify(db, peerId, 'chat', '💬 新消息',
        `${user.nickname || 'CTBU同学'}：${type === 'image' ? '[图片]' : String(content).slice(0, 30)}`,
        `/pages/chat/chat?chatId=${chatId}`);

      // 微信订阅消息推送：对方会在微信「服务通知」收到提醒，点击直达聊天页
      // 前提：1) 小程序后台已申请订阅消息模板 2) 对方曾在聊天页授权订阅（一次性授权=一次推送额度）
      const tmplId = event.templateId || '';
      if (tmplId) {
        const peerRes = await db.collection('users').doc(peerId).get().catch(() => null);
        const peerOpenid = peerRes && peerRes.data ? peerRes.data._openid : '';
        if (peerOpenid) {
          const sender = (user.nickname || 'CTBU同学').slice(0, 20);
          const preview = (type === 'image' ? '[图片]' : String(content)).slice(0, 20);
          const d = new Date(msgData.createdAt);
          const pad = (n) => String(n).padStart(2, '0');
          const timeStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
          // ★ 字段名(thing1/thing2/time3)需与你在小程序后台申请的模板字段一致，申请后按实际字段调整
          await cloud.openapi.subscribeMessage.send({
            touser: peerOpenid,
            templateId: tmplId,
            page: `pages/chat/chat?chatId=${chatId}`,
            miniprogramState: 'trial', // 跳转体验版（开发者工具/体验版可直达）；正式上线改为 'formal'
            data: {
              thing1: { value: sender },   // 发送人
              thing2: { value: preview },  // 消息内容
              time3: { value: timeStr },   // 时间
            },
          }).catch((e) => {
            // 43101=对方订阅额度用尽/未授权，属正常情况，静默降级为站内通知
            console.log('订阅消息未送达（可能未授权或额度用尽）', e.errCode || e);
          });
        }
      }

      return ok({ _id: addRes._id, ...msgData, mine: true });
    }

    // ===== 拉取消息 =====
    case 'getMessages': {
      const { chatId, limit = 20, after } = event;
      const chatRes = await db.collection('chats').doc(chatId).get().catch(() => null);
      if (!chatRes || !chatRes.data) return err('会话不存在');
      if (!chatRes.data.participants.includes(user._id)) return err('无权访问该会话');

      let query = db.collection('messages').where({ chatId });
      if (after) {
        // 增量拉取
        const last = await db.collection('messages').doc(after).get().catch(() => null);
        if (last && last.data) {
          query = db.collection('messages').where({
            chatId,
            createdAt: _.gt(last.data.createdAt),
          });
        }
      }
      const res = await query.orderBy('createdAt', 'desc').limit(limit).get();
      const list = res.data.reverse().map((m) => ({ ...m, mine: m.fromUserId === user._id }));
      return ok({ list });
    }

    // ===== 标记已读 =====
    case 'markRead': {
      await db.collection('chats').doc(event.chatId).update({
        data: { lastRead: true },
      }).catch(() => {});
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

async function notify(db, userId, type, title, content, link) {
  await db.collection('notifications').add({
    data: { userId, type, title, content, link: link || '', read: false, createdAt: Date.now() },
  });
}

function ok(data) { return { code: 0, data }; }
function err(message) { return { code: 1, message }; }
