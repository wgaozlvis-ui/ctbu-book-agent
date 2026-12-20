// pages/user-home/user-home.js - 用户公开主页
const { call } = require('../../utils/cloud');
const { timeAgo } = require('../../utils/util');

Page({
  data: {
    userId: '',
    loading: true,
    user: null,
    stats: { onSale: 0, sold: 0, goodReviews: 0 },
    reviews: [],
    books: [],
    isSelf: false,
  },

  onLoad(options) {
    this.setData({ userId: options.id });
    this.fetch();
  },

  onShow() {
    if (this.data.userId) this.fetch();
  },

  fetch() {
    call('user', { action: 'getUserHome', userId: this.data.userId })
      .then((res) => {
        const u = res.user || {};
        u.avatarText = u.nickname ? u.nickname[0] : '同';
        u.timeText = u.createdAt ? timeAgo(u.createdAt) : '';
        const reviews = (res.reviews || []).map((r) => ({
          ...r,
          timeText: timeAgo(r.createdAt),
        }));
        this.setData({
          user: u,
          stats: res.stats || this.data.stats,
          reviews,
          books: res.books || [],
          isSelf: !!res.isSelf,
          loading: false,
        });
      })
      .catch((e) => {
        wx.showToast({ title: e.message || '加载失败', icon: 'none' });
        this.setData({ loading: false });
      });
  },

  // 跳转到自己的主页 = profile 页
  goSelf() {
    wx.switchTab({ url: '/pages/profile/profile' });
  },

  onBookTap(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${id}` });
  },

  onChat() {
    const { userId } = this.data;
    if (!userId) return;
    call('chat', { action: 'createChat', bookId: '', toUserId: userId })
      .then((res) => {
        wx.navigateTo({ url: `/pages/chat/chat?chatId=${res.chatId}` });
      })
      .catch((e) => {
        if ((e.message || '').includes('资料')) {
          wx.showModal({
            title: '请先完善资料',
            content: '发起聊天前需要先填写昵称、学号、学院、年级等信息',
            confirmText: '去完善',
            success: (r) => { if (r.confirm) wx.navigateTo({ url: '/pages/verify/verify' }); },
          });
          return;
        }
        wx.showToast({ title: e.message || '请先登录', icon: 'none' });
      });
  },
});