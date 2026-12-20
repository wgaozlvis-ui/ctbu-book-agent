const { call } = require('../../utils/cloud');
const { timeAgo } = require('../../utils/util');
const { CAMPUSES } = require('../../utils/constants');
const { getCampus, setCampus } = require('../../utils/campus');
const { saveDraft } = require('../../utils/agent-draft');
Page({
  data: { wanteds: [], loading: true, error: '', page: 0, pageSize: 10, noMore: false, mine: false,
    campuses: ['全部校区'].concat(CAMPUSES), campusIndex: 0, campus: '' },
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 1 });
    const campus = getCampus();
    const mine = wx.getStorageSync('wanted_show_mine') === true;
    if (mine) wx.removeStorageSync('wanted_show_mine');
    this.setData({ campus, campusIndex: Math.max(0, this.data.campuses.indexOf(campus)), mine: mine || this.data.mine });
    this.fetchWanteds(true);
  },
  async fetchWanteds(reset = false) {
    if (!reset && this._loading) return;
    const id = (this._requestId || 0) + 1;
    this._requestId = id; this._loading = true;
    if (reset) this.setData({ page: 0, noMore: false, wanteds: [] });
    const { page, pageSize, campus, mine } = this.data;
    this.setData({ loading: true, error: '' });
    try {
      const res = await call('wanted', { action: 'list', page, pageSize, campus, mine });
      if (id !== this._requestId) return;
      const list = (res.list || []).map(w => ({ ...w, timeText: timeAgo(w.createdAt), deptFirst: w.userNickname ? w.userNickname[0] : '同' }));
      this.setData({ wanteds: reset ? list : this.data.wanteds.concat(list), noMore: list.length < pageSize, page: page + 1 });
    } catch (err) {
      if (id === this._requestId) this.setData({ error: err.message || '求书墙暂时没加载出来' });
    } finally {
      if (id === this._requestId) { this._loading = false; this.setData({ loading: false }); }
    }
  },
  onPullDownRefresh() { return this.fetchWanteds(true).finally(() => wx.stopPullDownRefresh()); },
  onReachBottom() { if (!this.data.noMore && !this.data.loading) this.fetchWanteds(); },
  retry() { this.fetchWanteds(!this.data.wanteds.length); },
  changeTab(e) { this.setData({ mine: e.currentTarget.dataset.mine === 'true' }); this.fetchWanteds(true); },
  onCampusChange(e) {
    const campusIndex = Number(e.detail.value), campus = campusIndex ? this.data.campuses[campusIndex] : '';
    setCampus(campus); this.setData({ campus, campusIndex }); this.fetchWanteds(true);
  },
  goPublish() { wx.navigateTo({ url: '/pages/publish-wanted/publish-wanted' }); },
  onSearchFor(e) {
    const wanted = this.data.wanteds.find(w => w._id === e.currentTarget.dataset.id);
    if (!wanted) return;
    setCampus(wanted.campus || '');
    wx.switchTab({ url: '/pages/market/market', success: () => {
      const page = getCurrentPages().pop();
      if (page) {
        page.setData({ keyword: wanted.isbn || wanted.title, activeCategory: 'all', filterDept: '', filterCondition: '', maxPrice: wanted.expectPrice || '', pickupOnly: false });
        page.fetchBooks(true);
      }
    } });
  },
  offerBook(e) {
    const w = this.data.wanteds.find(w => w._id === e.currentTarget.dataset.id);
    if (!w) return;
    saveDraft('publish', { title: w.title, isbn: w.isbn, edition: w.edition, campus: w.campus });
    wx.navigateTo({ url: '/pages/publish/publish?fromAgent=1' });
  },
  closeWanted(e) {
    const w = this.data.wanteds.find(w => w._id === e.currentTarget.dataset.id);
    if (!w || !w.isMine || this._closing) return;
    wx.showModal({ title: '已经找到书了吗？', content: '关闭后这条求购将从求书墙移除。', confirmText: '关闭求购', success: async r => {
      if (!r.confirm || this._closing) return;
      this._closing = true;
      try { await call('wanted', { action: 'close', wantedId: w._id }); wx.showToast({ title: '求购已关闭' }); await this.fetchWanteds(true); }
      catch (err) { wx.showToast({ title: err.message || '关闭失败', icon: 'none' }); }
      finally { this._closing = false; }
    } });
  },
});
