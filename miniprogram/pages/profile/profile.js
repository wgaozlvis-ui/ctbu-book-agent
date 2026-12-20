// pages/profile/profile.js - 个人中心
const { call } = require('../../utils/cloud');

Page({
  data: {
    user: null,
    hasLogin: false,
    avatarText: '👋',
    stats: { onSale: 0, sold: 0, wanted: 0, points: 0 },
    loading: true,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 4 });
    }
    this.fetchUser();
  },

  fetchUser() {
    const app = getApp();
    // 已主动退出登录：不拉取资料，展示未登录态
    if (app.isLoggedOut()) {
      this.setData({ user: null, hasLogin: false, avatarText: '👋', loading: false });
      app.globalData.userInfo = null;
      return;
    }

    call('login', { action: 'profile' })
      .then((res) => {
        const user = res.user;
        const avatarText = user ? (user.nickname ? user.nickname[0] : 'C') : '👋';
        this.setData({
          user,
          hasLogin: !!user,
          avatarText,
          stats: res.stats || this.data.stats,
          loading: false,
        });
        app.globalData.userInfo = user;
      })
      .catch(() => this.setData({ loading: false }));
  },

  onPullDownRefresh() {
    this.fetchUser();
    wx.stopPullDownRefresh();
  },

  onShareAppMessage() { return { title: '工商书搭子｜让旧书，遇见下一位工商人', path: '/pages/market/market' }; },

  // ===== 登录 / 账号 =====
  onUserCardTap() {
    if (!this.data.hasLogin) this.goLogin();
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login?from=profile' });
  },

  goSwitchAccount() {
    wx.navigateTo({ url: '/pages/login/login?from=switch' });
  },

  confirmLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后可以切换到其他账号登录，你的记录和资料都会保留。',
      confirmText: '退出登录',
      confirmColor: '#EF4444',
      cancelText: '取消',
      success: (r) => {
        if (r.confirm) this.performLogout();
      },
    });
  },

  performLogout() {
    wx.showLoading({ title: '退出中', mask: true });
    call('login', { action: 'logout' })
      .catch(() => {})
      .then(() => {
        getApp().setLogout();
        this.setData({ user: null, hasLogin: false, avatarText: '👋' });
        wx.hideLoading();
        wx.showToast({ title: '已退出登录', icon: 'success' });
      });
  },

  // 未登录时的统一守卫
  ensureLogin() {
    if (this.data.hasLogin) return true;
    wx.showModal({
      title: '需要登录',
      content: '登录后才能使用该功能',
      confirmText: '去登录',
      cancelText: '取消',
      success: (r) => {
        if (r.confirm) this.goLogin();
      },
    });
    return false;
  },

  goVerify() {
    if (!this.ensureLogin()) return;
    wx.navigateTo({ url: '/pages/verify/verify' });
  },

  goMyBooks() {
    if (!this.ensureLogin()) return;
    wx.navigateTo({ url: '/pages/my-books/my-books' });
  },

  goOrders(e) {
    if (!this.ensureLogin()) return;
    const tab = e.currentTarget.dataset.tab || 'buy';
    wx.navigateTo({ url: `/pages/orders/orders?tab=${tab}` });
  },

  goMyWanteds() {
    if (!this.ensureLogin()) return;
    wx.setStorageSync('wanted_show_mine', true);
    wx.switchTab({ url: '/pages/wanted/wanted' });
  },

  goInvite() {
    wx.showShareMenu({ menus: ['shareAppMessage'] });
    wx.showToast({ title: '点击右上角菜单分享给同学', icon: 'none' });
  },

  goHelp() {
    wx.showModal({
      title: '帮助与反馈',
      content: '买书：选择校区和预算，核对ISBN与版次后联系同学。\n卖书：上传封面、版权页与内页实拍，说明瑕疵，自主定价。\n求购：填写教材版本和预算，在消息页查看匹配提醒。\n交接：先沟通好价格与日期，再到校内公共区域当面验书。',
      showCancel: false,
    });
  },

  goAbout() {
    wx.showModal({
      title: '关于我们',
      content: '工商书搭子\n面向重庆工商大学同学的二手书信息交流工具。\n学生互助，非校方官方平台。自由议价，不收取交易佣金，费用由双方自行结清。',
      showCancel: false,
    });
  },
});
