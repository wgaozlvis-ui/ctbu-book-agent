// pages/messages/messages.js - 消息中心
const { call } = require('../../utils/cloud');
const { timeAgo } = require('../../utils/util');

Page({
  data: {
    tab: 'chats', // chats | notices
    chats: [],
    notifications: [],
    chatUnread: 0,
    notiUnread: 0,
    loading: true,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
    this.fetchAll();
  },

  fetchAll() {
    Promise.all([
      call('chat', { action: 'getChats' }).catch(() => ({ list: [] })),
      call('user', { action: 'getNotifications' }).catch(() => ({ list: [] })),
    ]).then(([chatsRes, notiRes]) => {
      const chats = (chatsRes.list || []).map((c) => {
        c.timeText = timeAgo(c.lastTime);
        c.peerFirst = c.peerName ? c.peerName[0] : '书';
        return c;
      });
      const notifications = (notiRes.list || []).map((n) => {
        n.timeText = timeAgo(n.createdAt);
        return n;
      });
      this.setData({
        chats,
        notifications,
        chatUnread: chats.filter((c) => !c.lastRead).length,
        notiUnread: notifications.filter((n) => !n.read).length,
        loading: false,
      });
      // 更新tab角标
      const unread = chats.filter((c) => !c.lastRead).length;
      if (typeof this.getTabBar === 'function' && this.getTabBar()) {
        this.getTabBar().setData({ unread });
      }
    });
  },

  onTabTap(e) {
    this.setData({ tab: e.currentTarget.dataset.tab });
  },

  onChatTap(e) {
    const id = e.currentTarget.dataset.id;
    call('chat', { action: 'markRead', chatId: id }).then(() => {});
    wx.navigateTo({ url: `/pages/chat/chat?chatId=${id}` });
  },

  onNotiTap(e) {
    const n = e.currentTarget.dataset.noti;
    if (n.link) {
      wx.navigateTo({ url: n.link, fail: () => {} });
    }
    if (!n.read) {
      call('user', { action: 'readNotification', notificationId: n._id }).then(() => {
        this.fetchAll();
      });
    }
  },
});
