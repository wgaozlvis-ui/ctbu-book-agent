// pages/login/login.js - 登录页（含 CTBU 学号 + 专业认证）
const { call } = require('../../utils/cloud');
const { uploadImage } = require('../../utils/util');
const {
  DEPARTMENT_OPTIONS, DEPARTMENT_OTHER, MAJORS, MAJOR_OTHER,
} = require('../../utils/constants');
const SID = require('../../utils/student-id');

// 协议摘要（正式版建议替换为独立协议页 / 备案用隐私政策链接）
const DOC = {
  service: {
    title: '用户协议',
    content:
      '一、服务说明\n本小程序为个人开发的免费信息记录工具，提供教材信息录入、整理、检索及用户间沟通功能，不涉及任何经营性服务与资金往来。\n\n二、账号规则\n用户通过微信授权登录后使用本服务，同一微信账号对应一个用户身份，请勿将账号交由他人使用。\n\n三、用户义务\n发布的信息应真实、合法，不得发布违法违规或侵犯他人权益的内容。\n\n四、免责说明\n用户之间自行协商的事项由双方自行承担，本小程序不参与、不担保。\n\n五、协议变更\n开发者可能适时调整本条款，更新后继续使用即视为接受。',
  },
  privacy: {
    title: '隐私政策',
    content:
      '一、收集的信息\n为提供服务，我们会收集你的微信 openid、自选头像与昵称；在你主动填写时收集学号、学院、年级等资料。\n\n二、使用目的\n仅用于身份识别、信息展示与消息通知，不会用于任何其他目的。\n\n三、存储与安全\n数据存储于腾讯云开发（CloudBase）环境，通过云函数访问，前端不直连数据库。\n\n四、不共享原则\n我们不会向任何第三方出售或共享你的个人信息，学号、真实姓名、手机号等敏感字段不下发至前端。\n\n五、你的权利\n你可在「个人中心 - 退出登录」随时退出；如需删除全部数据，可通过「帮助与反馈」联系我们处理。',
  },
};

Page({
  data: {
    from: '',
    avatarUrl: '',
    nickname: '',
    agreed: false, // 默认不勾选，需用户主动同意
    logging: false,
    currentUser: null,

    // ===== CTBU 学号认证 =====
    sidLength: SID.ID_LENGTH,
    studentId: '',
    sidInfo: null,
    deptOptions: DEPARTMENT_OPTIONS,
    deptIndex: -1,
    deptOther: false, // 是否手动填写学院（列表中没有时）
    deptCustom: '',
    majorList: [], // 当前学院下的专业（含兜底项）
    majorIndex: -1,
    majorOther: false, // 是否手动填写专业
    majorCustom: '',
    realName: '',
    alreadyVerified: false, // 已认证账号无需重复填写
  },

  onLoad(options) {
    const from = options.from || '';
    this.setData({ from });
    if (from === 'switch') this.loadCurrentUser();
  },

  // 切换账号场景：展示当前账号
  loadCurrentUser() {
    call('login', { action: 'profile' })
      .then((res) => {
        const u = res.user;
        if (!u) return;
        const deptIndex = u.department ? DEPARTMENT_OPTIONS.indexOf(u.department) : -1;
        const verified = u.verified === true || u.profileComplete === true;
        this.setData({
          currentUser: u,
          avatarUrl: u.avatarUrl || '',
          nickname: u.nickname || '',
          deptIndex,
          deptOther: deptIndex < 0 && !!u.department,
          deptCustom: deptIndex < 0 ? (u.department || '') : '',
          majorList: deptIndex >= 0 ? this.buildMajorList(DEPARTMENT_OPTIONS[deptIndex]) : [],
          // 已认证账号不重复要求学号与专业（学号不下发前端，无法预填）
          alreadyVerified: verified,
        });
      })
      .catch(() => {});
  },

  // ===== 学号 =====
  onSidInput(e) {
    const studentId = String(e.detail.value || '').replace(/\D/g, '').slice(0, SID.ID_LENGTH);
    this.setData({ studentId, sidInfo: studentId ? SID.check(studentId) : null });
  },

  // ===== 学院 / 专业联动 =====
  buildMajorList(dept) {
    return [...(MAJORS[dept] || []), MAJOR_OTHER];
  },

  onDeptChange(e) {
    const deptIndex = Number(e.detail.value);
    const name = this.data.deptOptions[deptIndex] || '';
    const deptOther = name === DEPARTMENT_OTHER;
    this.setData({
      deptIndex,
      deptOther,
      deptCustom: deptOther ? this.data.deptCustom : '',
      // 学院手填时没有预置专业列表，专业直接转为手填
      majorList: deptOther ? [MAJOR_OTHER] : this.buildMajorList(name),
      majorIndex: deptOther ? 0 : -1,
      majorOther: deptOther,
      majorCustom: '',
    });
  },

  onDeptCustom(e) {
    this.setData({ deptCustom: e.detail.value });
  },

  // 取得最终学院名（选择或手填）
  getDepartment() {
    const { deptOther, deptCustom, deptOptions, deptIndex } = this.data;
    return deptOther ? (deptCustom || '').trim() : (deptOptions[deptIndex] || '').trim();
  },

  onMajorChange(e) {
    const majorIndex = Number(e.detail.value);
    const name = this.data.majorList[majorIndex] || '';
    this.setData({
      majorIndex,
      majorOther: name === MAJOR_OTHER,
      majorCustom: name === MAJOR_OTHER ? this.data.majorCustom : '',
    });
  },

  onMajorCustom(e) {
    this.setData({ majorCustom: e.detail.value });
  },

  onRealNameInput(e) {
    this.setData({ realName: e.detail.value });
  },

  // 取得最终专业名（选择或手填）
  getMajor() {
    const { majorOther, majorCustom, majorList, majorIndex } = this.data;
    return majorOther ? (majorCustom || '').trim() : (majorList[majorIndex] || '').trim();
  },

  // ===== 认证字段校验 =====
  validateCert() {
    const { studentId, deptIndex, majorIndex, deptOther } = this.data;
    const sidCheck = SID.check(studentId);
    if (!sidCheck.valid) return sidCheck.message;
    if (deptIndex < 0) return '请选择学院';
    if (deptOther && !this.getDepartment()) return '请填写学院名称';
    if (!deptOther && majorIndex < 0) return '请选择专业';
    const major = this.getMajor();
    if (!major) return '请填写专业名称';
    if (!this.data.realName.trim()) return '请填写真实姓名';
    return '';
  },

  // ===== 头像 =====
  onChooseAvatar(e) {
    const tmp = (e.detail && e.detail.avatarUrl) || '';
    if (!tmp) return;
    this.setData({ avatarUrl: tmp });
    // 立即上传，失败也不阻塞（登录时会再试一次）
    uploadImage(tmp, 'avatars')
      .then((fileID) => this.setData({ avatarUrl: fileID }))
      .catch(() => {});
  },

  // ===== 昵称 =====
  onNickInput(e) {
    this.setData({ nickname: (e.detail.value || '').trim() });
  },
  onNickBlur(e) {
    const v = (e.detail.value || '').trim();
    if (v) this.setData({ nickname: v });
  },

  // ===== 协议 =====
  toggleAgree() {
    this.setData({ agreed: !this.data.agreed });
  },
  openDoc(e) {
    const doc = DOC[e.currentTarget.dataset.type];
    if (!doc) return;
    wx.showModal({
      title: doc.title,
      content: doc.content,
      showCancel: false,
      confirmText: '我已阅读',
      confirmColor: '#3E62F6',
    });
  },

  // ===== 微信一键登录 =====
  async doLogin() {
    if (this.data.logging) return;
    if (!this.data.agreed) {
      wx.showToast({ title: '请先阅读并勾选同意用户协议与隐私政策', icon: 'none' });
      return;
    }
    const nickname = (this.data.nickname || '').trim();
    if (!nickname) {
      wx.showToast({ title: '请填写昵称（最多16字）', icon: 'none' });
      return;
    }

    // 未认证账号：登录时必须完成 CTBU 学号 + 专业认证
    if (!this.data.alreadyVerified) {
      const certMsg = this.validateCert();
      if (certMsg) {
        wx.showToast({ title: certMsg, icon: 'none' });
        return;
      }
    }

    this.setData({ logging: true });
    wx.showLoading({ title: '登录中', mask: true });

    try {
      // 头像若还是本地临时路径，登录前补传一次
      let avatarUrl = this.data.avatarUrl;
      if (avatarUrl && /^(wxfile|http:\/\/tmp)/.test(avatarUrl)) {
        try {
          avatarUrl = await uploadImage(avatarUrl, 'avatars');
        } catch (e) {
          avatarUrl = '';
        }
      }

      // 先确保用户记录存在（profile 会自动创建），再写入头像昵称
      await call('login', { action: 'profile' });
      await call('login', { action: 'updateProfile', nickname, avatarUrl });

      // 提交学号 + 专业认证（已认证账号跳过）
      if (!this.data.alreadyVerified) {
        await call('login', {
          action: 'completeProfile',
          nickname,
          studentId: this.data.studentId,
          realName: this.data.realName.trim(),
          department: this.getDepartment(),
          grade: `${this.data.sidInfo.entranceYear}级`,
          major: this.getMajor(),
          className: '', // 班级位已包含在学号中，不再单独收集
        });
      }

      getApp().clearLogout();
      wx.hideLoading();
      wx.showToast({
        title: this.data.alreadyVerified ? '登录成功' : '认证通过，登录成功',
        icon: 'success',
      });

      setTimeout(() => this.afterLogin(), 700);
    } catch (e) {
      wx.hideLoading();
      this.setData({ logging: false });
      wx.showToast({ title: (e && e.message) || '登录失败，请重试', icon: 'none' });
    }
  },

  // ===== 手机号快捷登录 =====
  async onGetPhone(e) {
    if (!this.data.agreed) {
      wx.showToast({ title: '请先阅读并勾选同意用户协议与隐私政策', icon: 'none' });
      return;
    }
    const code = e.detail && e.detail.code;
    // 用户拒绝授权 / 组件未开通：降级为引导使用微信一键登录
    if (!code) {
      wx.showToast({ title: '未获取手机号授权，可使用上方微信一键登录', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '验证中', mask: true });
    try {
      const res = await call('login', { action: 'bindPhone', code });
      wx.hideLoading();
      const masked = res.phoneMask || '已绑定';
      wx.showToast({ title: `手机号 ${masked} 验证成功`, icon: 'none', duration: 1800 });
      // 手机号验证通过后，仍走统一的登录写入流程
      this.doLogin();
    } catch (err) {
      wx.hideLoading();
      wx.showModal({
        title: '手机号登录暂不可用',
        content: '该功能需要在小程序后台开通「手机号快速验证」组件权限。你可直接使用「微信一键登录」，功能完全一致。',
        showCancel: false,
        confirmText: '好的',
      });
    }
  },

  // ===== 退出当前账号 =====
  confirmLogout() {
    wx.showModal({
      title: '退出当前账号',
      content: '退出后可以切换到其他账号登录，你的记录会保留在本机服务器上。',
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
        const app = getApp();
        app.setLogout();
        wx.hideLoading();
        wx.showToast({ title: '已退出登录', icon: 'success' });
        setTimeout(() => wx.reLaunch({ url: '/pages/profile/profile' }), 600);
      });
  },

  // ===== 暂不登录 =====
  skipLogin() {
    const pages = getCurrentPages();
    if (this.data.from === 'switch') {
      wx.reLaunch({ url: '/pages/profile/profile' });
    } else if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/market/market' });
    }
  },

  async afterLogin() {
    // 登录成功后必须先完成 CTBU 学号与班级认证（未认证直接进入认证页）
    const done = await this.isProfileComplete();
    if (!done) {
      wx.redirectTo({ url: '/pages/verify/verify' });
      return;
    }
    // 切换账号：整栈重建回个人中心
    if (this.data.from === 'switch') {
      wx.reLaunch({ url: '/pages/profile/profile' });
      return;
    }
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/profile/profile' });
    }
  },

  // 是否已完成 CTBU 学号与班级认证
  async isProfileComplete() {
    try {
      const res = await call('login', { action: 'profile' });
      const u = res.user || {};
      getApp().globalData.userInfo = u;
      return u.profileComplete === true;
    } catch (e) {
      return true; // 查询失败不阻断登录流程
    }
  },
});
