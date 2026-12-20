const { call } = require('../../utils/cloud');
const { CATEGORIES, CAMPUSES, DEPARTMENTS } = require('../../utils/constants');
const { getCampus, setCampus } = require('../../utils/campus');
const { saveDraft } = require('../../utils/agent-draft');
Page({
  data: {
    keyword: '', categories: CATEGORIES, activeCategory: 'all', books: [], loading: true, error: '', noMore: false, page: 0, pageSize: 10,
    campuses: ['全部校区'].concat(CAMPUSES), campusIndex: 0, campus: '',
    departments: ['全部学院'].concat(DEPARTMENTS), filterDept: '', filterCondition: '', maxPrice: '', pickupOnly: false,
    showFilter: false, sort: 'latest', filterCount: 0,
    courses: ['高等数学', '线性代数', '大学英语', '管理学', '会计学', '经济学', '考研资料'],
  },
  onLoad(options = {}) {
    const campus = getCampus();
    this.setData({ campus, campusIndex: this.data.campuses.indexOf(campus) > 0 ? this.data.campuses.indexOf(campus) : 0,
      keyword: options.keyword || '', activeCategory: options.category || 'all' });
    this.fetchBooks(true);
  },
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 0 });
    const campus = getCampus();
    if (campus !== this.data.campus) {
      this.setData({ campus, campusIndex: Math.max(0, this.data.campuses.indexOf(campus)) });
      this.fetchBooks(true);
    } else if (this._hasShown && !this._loading) this.fetchBooks(true);
    this._hasShown = true;
  },
  async fetchBooks(reset = false) {
    if (!reset && this._loading) return;
    const requestId = (this._requestId || 0) + 1;
    this._requestId = requestId; this._loading = true;
    if (reset) this.setData({ page: 0, noMore: false, books: [] });
    const { keyword, activeCategory, page, pageSize, filterDept, filterCondition, campus, maxPrice, pickupOnly, sort } = this.data;
    this.setData({ loading: true, error: '', filterCount: [filterDept && filterDept !== '全部学院', filterCondition, maxPrice, pickupOnly].filter(Boolean).length });
    try {
      const result = await call('book', { action: 'search', keyword, category: activeCategory, department: filterDept === '全部学院' ? '' : filterDept,
        condition: filterCondition, campus, maxPrice: maxPrice ? Number(maxPrice) : null, pickupOnly, sort, page, pageSize });
      if (requestId !== this._requestId) return;
      const list = result.list || [];
      this.setData({ books: reset ? list : this.data.books.concat(list), noMore: list.length < pageSize, page: page + 1 });
    } catch (err) {
      if (requestId === this._requestId) this.setData({ error: '书架暂时没加载出来，点一下再试试' });
    } finally {
      if (requestId === this._requestId) { this._loading = false; this.setData({ loading: false }); }
    }
  },
  onPullDownRefresh() { return this.fetchBooks(true).finally(() => wx.stopPullDownRefresh()); },
  onReachBottom() { if (!this.data.noMore && !this.data.loading) this.fetchBooks(); },
  retry() { this.fetchBooks(this.data.books.length === 0); },
  onSearchInput(e) { this.setData({ keyword: e.detail.value }); },
  onSearch() { this.fetchBooks(true); },
  clearSearch() { this.setData({ keyword: '' }); this.fetchBooks(true); },
  onCampusChange(e) {
    const campusIndex = Number(e.detail.value);
    const campus = CAMPUSES.includes(this.data.campuses[campusIndex]) ? this.data.campuses[campusIndex] : '';
    setCampus(campus); this.setData({ campus, campusIndex }); this.fetchBooks(true);
  },
  openAgent(e) {
    const task = e && e.currentTarget && e.currentTarget.dataset.task || 'find-book';
    const query = this.data.keyword ? `&query=${encodeURIComponent(this.data.keyword)}` : '';
    wx.navigateTo({ url: `/pages/agent/agent?task=${task}${query}` });
  },
  goPublish() { wx.navigateTo({ url: '/pages/publish/publish' }); },
  goWanted() {
    saveDraft('wanted', { title: this.data.keyword, campus: this.data.campus });
    wx.navigateTo({ url: '/pages/publish-wanted/publish-wanted?fromAgent=1' });
  },
  onCategoryTap(e) { this.setData({ activeCategory: e.currentTarget.dataset.key }); this.fetchBooks(true); },
  onCourseTap(e) { this.setData({ keyword: e.currentTarget.dataset.course, activeCategory: 'all' }); this.fetchBooks(true); },
  onSort(e) { this.setData({ sort: e.currentTarget.dataset.sort }); this.fetchBooks(true); },
  togglePickup() { this.setData({ pickupOnly: !this.data.pickupOnly }); this.fetchBooks(true); },
  toggleFilter() { this.setData({ showFilter: !this.data.showFilter }); },
  onFilterDept(e) { this.setData({ filterDept: this.data.departments[Number(e.detail.value)] }); },
  onFilterCondition(e) { this.setData({ filterCondition: e.currentTarget.dataset.v }); },
  onBudgetInput(e) { this.setData({ maxPrice: e.detail.value }); },
  setBudget(e) { this.setData({ maxPrice: e.currentTarget.dataset.value }); },
  onFilterApply() {
    if (this.data.maxPrice && (!Number.isFinite(Number(this.data.maxPrice)) || Number(this.data.maxPrice) <= 0)) return wx.showToast({ title: '请填写有效预算', icon: 'none' });
    this.setData({ showFilter: false }); this.fetchBooks(true);
  },
  onFilterReset() { this.setData({ filterDept: '', filterCondition: '', maxPrice: '', pickupOnly: false, showFilter: false }); this.fetchBooks(true); },
  resetAll() { this.setData({ keyword: '', activeCategory: 'all' }); this.onFilterReset(); },
  onScan() {
    wx.scanCode({ scanType: ['barCode'], success: res => {
      const isbn = String(res.result || '').replace(/[-\s]/g, '');
      if (!/^(?:97[89]\d{10}|\d{9}[0-9Xx])$/.test(isbn)) return wx.showToast({ title: '请扫描书背ISBN条码', icon: 'none' });
      this.setData({ keyword: isbn, activeCategory: 'all' }); this.fetchBooks(true);
    }, fail: err => { if (!String(err.errMsg).includes('cancel')) wx.showToast({ title: '可手动输入ISBN找书', icon: 'none' }); } });
  },
  onShareAppMessage() { return { title: '工商书搭子｜让旧书，遇见下一位工商人', path: '/pages/market/market' }; },
});
