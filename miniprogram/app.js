// app.js - 教材信息记录工具
const { call } = require('./utils/cloud');

// 本地登录态标记：true 表示用户已主动退出
const LOGOUT_KEY = 'logout_flag_v1';

App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('基础库版本过低，请升级至 2.2.3 以上以使用云能力');
    } else {
      // 初始化云开发环境（部署后请将环境ID填入，或在CloudBase控制台查看）
      wx.cloud.init({
        env: this.globalData.cloudEnv || undefined,
        traceUser: true,
      });

      // 启动时自动运行 init-db 初始化数据库（幂等，重复运行安全）
      this.initDatabase();

      // 检查用户资料完整性，未完整则引导补全
      this.checkProfileComplete();
    }
    this.globalData.sysInfo = wx.getSystemInfoSync();
  },

  // 自动初始化数据库集合：成功一次后记录在本地，不再重复执行
  initDatabase() {
    const DONE_KEY = 'db_inited_v1';
    if (wx.getStorageSync(DONE_KEY)) {
      console.log('[init-db] 此前已初始化过，跳过');
      return;
    }
    wx.cloud.callFunction({
      name: 'init-db',
      data: {},
    })
      .then((res) => {
        const r = res.result || {};
        if (r.code === 0) {
          wx.setStorageSync(DONE_KEY, true);
          console.log('[init-db] 初始化成功：', r.data);
          wx.showToast({ title: '数据库初始化成功', icon: 'success', duration: 2000 });
        } else {
          console.error('[init-db] 返回异常：', r);
        }
      })
      .catch((err) => {
        console.error('[init-db] 调用失败：', err);
      });
  },

  // 检查用户资料完整性：未完整则首次启动时弹窗引导去 verify 补全
  checkProfileComplete() {
    const PROMPTED_KEY = 'profile_prompted_v1';
    if (wx.getStorageSync(PROMPTED_KEY)) return; // 已经引导过就不重复
    if (this.isLoggedOut()) return; // 已退出登录，不打扰用户

    setTimeout(() => {
      call('login', { action: 'profile' })
        .then((res) => {
          const u = res.user || {};
          this.globalData.userInfo = u;
          if (u && u.profileComplete === false) {
            wx.setStorageSync(PROMPTED_KEY, true);
            wx.showModal({
              title: '完善资料开启体验',
              content: '为了校园互助信息安全，需要先填写昵称、学号、学院、专业，才能录入教材、发布需求和联系同学',
              confirmText: '去填写',
              cancelText: '稍后',
              success: (r) => {
                if (r.confirm) {
                  wx.navigateTo({ url: '/pages/verify/verify' });
                }
              },
            });
          }
        })
        .catch(() => {});
    }, 1500);
  },

  // ===== 登录态管理 =====
  // 说明：本小程序基于微信 openid 静默识别身份，"退出登录"指清除本地登录态，
  // 让用户可重新选择登录方式（含切换到其他账号），云端记录保持不变。
  setLogout() {
    wx.setStorageSync(LOGOUT_KEY, true);
    this.globalData.loggedOut = true;
    this.globalData.userInfo = null;
  },

  clearLogout() {
    wx.removeStorageSync(LOGOUT_KEY);
    this.globalData.loggedOut = false;
  },

  isLoggedOut() {
    if (this.globalData.loggedOut === undefined) {
      this.globalData.loggedOut = !!wx.getStorageSync(LOGOUT_KEY);
    }
    return this.globalData.loggedOut;
  },

  globalData: {
    // 云开发环境 ID
    cloudEnv: '',
    sysInfo: null,
    userInfo: null,
    loggedOut: undefined, // 是否已退出登录（由 storage 懒加载）
  },
});