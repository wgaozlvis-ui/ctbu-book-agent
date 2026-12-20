// pages/publish-wanted/publish-wanted.js - 发布需求
const { call } = require('../../utils/cloud');
const { CAMPUSES } = require('../../utils/constants');
const { getCampus } = require('../../utils/campus');

Page({
  data: {
    title: '',
    course: '',
    expectPrice: '',
    condition: '',
    campuses: ['不限校区'].concat(CAMPUSES), campusIndex: 0, isbn: '', edition: '',
    conditionOptions: [
      { v: '', label: '不限' },
      { v: 'C', label: 'C及以上' },
      { v: 'B', label: 'B及以上' },
      { v: 'A', label: 'A及以上' },
      { v: 'S', label: '仅S' },
    ],
    submitting: false,
  },

  onLoad(options) {
    this.setData({ campusIndex: Math.max(0, this.data.campuses.indexOf(getCampus())) });
    if (!options || options.fromAgent !== '1') return;
    const { takeDraft } = require('../../utils/agent-draft');
    const draft = takeDraft('wanted');
    if (!draft) return;
    this.setData({ title: String(draft.title || ''), expectPrice: draft.expectPrice ? String(draft.expectPrice) : '', condition: draft.condition || '',
      isbn: draft.isbn || '', edition: draft.edition || '', campusIndex: Math.max(0, this.data.campuses.indexOf(draft.campus !== undefined ? draft.campus : getCampus())) });
    wx.showToast({ title: '已带入草稿，请核对后发布', icon: 'none' });
  },

  onFieldInput(e) {
    const { field } = e.currentTarget.dataset;
    this.setData({ [field]: e.detail.value });
  },

  onConditionTap(e) {
    this.setData({ condition: e.currentTarget.dataset.v });
  },
  onCampusChange(e) { this.setData({ campusIndex: Number(e.detail.value) }); },

  submit() {
    if (this.data.submitting) return;
    const { title, course, expectPrice, condition, campusIndex, campuses, edition } = this.data;
    const isbn = this.data.isbn.replace(/[-\s]/g, '');
    if (!title.trim()) return wx.showToast({ title: '请填写书名', icon: 'none' });
    if (expectPrice && (!Number.isFinite(Number(expectPrice)) || Number(expectPrice) <= 0 || Number(expectPrice) > 200)) {
      return wx.showToast({ title: '期望价格需在0-200元', icon: 'none' });
    }
    if (isbn && !/^(?:97[89]\d{10}|\d{9}[0-9Xx])$/.test(isbn)) return wx.showToast({ title: '请核对10位或13位ISBN', icon: 'none' });
    this.setData({ submitting: true });
    call('wanted', {
      action: 'create',
      title: title.trim(),
      course: course.trim(),
      expectPrice: expectPrice ? Number(expectPrice) : null,
      condition,
      campus: campusIndex ? campuses[campusIndex] : '', isbn, edition: edition.trim(),
    })
      .then(() => {
        wx.showToast({ title: '发布成功', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 1200);
      })
      .catch((e) => {
        wx.showToast({ title: e.message || '发布失败', icon: 'none' });
        this.setData({ submitting: false });
      });
  },
});
