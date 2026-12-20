// pages/verify/verify.js - 必填资料 + CTBU 学号与班级认证
const { call } = require('../../utils/cloud');
const {
  DEPARTMENT_OPTIONS, DEPARTMENT_OTHER, MAJORS, MAJOR_OTHER, GRADES,
} = require('../../utils/constants');
const SID = require('../../utils/student-id');

Page({
  data: {
    deptOptions: DEPARTMENT_OPTIONS,
    grades: GRADES,
    deptIndex: -1,
    deptOther: false,
    deptCustom: '',
    gradeIndex: -1,
    majorList: [],
    majorIndex: -1,
    majorOther: false,
    majorCustom: '',
    nickname: '',
    studentId: '',
    realName: '',
    className: '',
    phone: '',
    sidInfo: null, // 学号解析结果（valid / entranceYear / collegeCode / classNo / seqNo）
    submitting: false,
    status: '', // '' | pending | approved | rejected
    rejectReason: '',
  },

  onLoad() {
    this.prefill();
  },

  onShow() {
    this.prefill();
  },

  // 加载已有资料（如果有），并预填表单
  prefill() {
    call('login', { action: 'profile' })
      .then((res) => {
        const u = res.user || {};
        const deptIndex = u.department ? DEPARTMENT_OPTIONS.indexOf(u.department) : -1;
        const gradeIndex = u.grade ? GRADES.indexOf(u.grade) : -1;
        const studentId = u.studentId || '';
        const major = u.major || '';
        const deptOther = deptIndex < 0 && !!u.department;
        const majorList = deptIndex >= 0 ? [...(MAJORS[DEPARTMENT_OPTIONS[deptIndex]] || []), MAJOR_OTHER] : [];
        // 已存专业若在列表内则选中，否则走手填兜底
        const majorIndex = majorList.indexOf(major);
        this.setData({
          nickname: u.nickname || '',
          studentId,
          realName: u.realName || '',
          className: u.className || '',
          phone: u.phone || '',
          deptIndex,
          deptOther,
          deptCustom: deptOther ? (u.department || '') : '',
          gradeIndex,
          majorList,
          majorIndex: majorIndex >= 0 ? majorIndex : -1,
          majorOther: majorIndex < 0 && !!major,
          majorCustom: majorIndex < 0 ? major : '',
          sidInfo: studentId ? SID.check(studentId) : null,
          status: u.verifyStatus || (u.verified ? 'approved' : ''),
          rejectReason: u.rejectReason || '',
        });
      })
      .catch(() => {});
  },

  onPickerChange(e) {
    this.setData({ gradeIndex: Number(e.detail.value) });
  },

  // ===== 学院 / 专业联动 =====
  onDeptChange(e) {
    const deptIndex = Number(e.detail.value);
    const name = this.data.deptOptions[deptIndex] || '';
    const deptOther = name === DEPARTMENT_OTHER;
    this.setData({
      deptIndex,
      deptOther,
      deptCustom: deptOther ? this.data.deptCustom : '',
      // 学院手填时没有预置专业列表，专业直接转为手填
      majorList: deptOther ? [MAJOR_OTHER] : [...(MAJORS[name] || []), MAJOR_OTHER],
      majorIndex: deptOther ? 0 : -1,
      majorOther: deptOther,
      majorCustom: '',
    });
  },

  onDeptCustom(e) {
    this.setData({ deptCustom: e.detail.value });
  },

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

  getMajor() {
    const { majorOther, majorCustom, majorList, majorIndex } = this.data;
    return majorOther ? (majorCustom || '').trim() : (majorList[majorIndex] || '').trim();
  },

  onFieldInput(e) {
    const { field } = e.currentTarget.dataset;
    this.setData({ [field]: e.detail.value });
  },

  // 学号输入：只保留数字，实时解析并自动带出年级
  onSidInput(e) {
    const studentId = String(e.detail.value || '').replace(/\D/g, '').slice(0, SID.ID_LENGTH);
    const sidInfo = SID.check(studentId);
    const patch = { studentId, sidInfo };
    if (sidInfo.valid) {
      const gi = GRADES.indexOf(`${sidInfo.entranceYear}级`);
      if (gi >= 0) patch.gradeIndex = gi;
    }
    this.setData(patch);
  },

  submit() {
    const {
      nickname, studentId, realName, className, phone,
      deptIndex, deptOther, gradeIndex, grades,
    } = this.data;

    if (!nickname.trim()) return wx.showToast({ title: '请填写昵称', icon: 'none' });
    if (nickname.trim().length > 16) return wx.showToast({ title: '昵称请控制在16字内', icon: 'none' });

    const sidCheck = SID.check(studentId);
    if (!sidCheck.valid) return wx.showToast({ title: sidCheck.message, icon: 'none' });

    if (!realName.trim()) return wx.showToast({ title: '请填写真实姓名', icon: 'none' });
    // 班级改为选填，填写时才校验与学号一致
    if (className.trim() && !SID.classMatches(className, studentId)) {
      return wx.showToast({ title: `班级与学号不符，学号显示为 ${sidCheck.classNo} 班`, icon: 'none' });
    }
    if (deptIndex < 0) return wx.showToast({ title: '请选择学院', icon: 'none' });
    const department = this.getDepartment();
    if (!department) return wx.showToast({ title: deptOther ? '请填写学院名称' : '请选择学院', icon: 'none' });
    const major = this.getMajor();
    if (!major) return wx.showToast({ title: '请选择或填写专业', icon: 'none' });
    if (gradeIndex < 0) return wx.showToast({ title: '请选择年级', icon: 'none' });
    const gradeYear = Number(String(grades[gradeIndex]).slice(0, 4));
    if (gradeYear !== sidCheck.entranceYear) {
      return wx.showToast({ title: '年级与学号入学年份不一致', icon: 'none' });
    }
    if (phone && !/^1\d{10}$/.test(phone)) return wx.showToast({ title: '手机号格式有误', icon: 'none' });

    this.setData({ submitting: true });

    call('login', {
      action: 'completeProfile',
      nickname: nickname.trim(),
      studentId,
      realName: realName.trim(),
      className: className.trim(),
      department,
      grade: grades[gradeIndex],
      major,
      phone,
    })
      .then(() => {
        wx.showToast({ title: '提交成功，待复核 ✅', icon: 'success', duration: 1800 });
        setTimeout(() => {
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/profile/profile' }),
          });
        }, 1500);
      })
      .catch((e) => {
        wx.showToast({ title: e.message || '提交失败', icon: 'none' });
      })
      .then(() => this.setData({ submitting: false }));
  },
});
