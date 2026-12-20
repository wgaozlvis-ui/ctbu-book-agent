const { call } = require('../../utils/cloud');
const { saveDraft } = require('../../utils/agent-draft');
const { CAMPUSES } = require('../../utils/constants');
const { getCampus, setCampus } = require('../../utils/campus');
const SKILLS = [
  { id: 'find-book', label: '帮我找书', example: '帮我找高数，预算30元以内，南岸校区' },
  { id: 'price-book', label: '卖书估价', example: '《高等数学》原价60元，B品，帮我估价' },
  { id: 'publish-book', label: '整理卖书', example: '我想卖《线性代数》，作者：同济大学数学系，原价40元，A品，售价15元' },
  { id: 'wanted-book', label: '生成求购', example: '求购《大学英语》，预算25元，B品及以上' },
  { id: 'trade-guide', label: '交易助手', example: '第一次买二手书，怎么交接？' },
];
Page({
  data: { input: '', messages: [], busy: false, context: {}, skills: SKILLS, selectedSkill: '', scrollTarget: '', notice: '基础助手 · 真实书架查询 · 草稿由你确认发布', lastRequest: null,
    campuses: ['全部校区'].concat(CAMPUSES), campusIndex: 0, campus: '',
    starters: ['帮我找高数，预算30元，B品及以上，自取', '《管理学》原价58元，A品，帮我估价', '交接前怎样核对版本和品相？'] },
  onLoad(options = {}) {
    const campus = getCampus();
    this.setData({ campus, campusIndex: Math.max(0, this.data.campuses.indexOf(campus)) });
    const skill = SKILLS.find(s => s.id === options.task);
    if (skill) {
      let input = skill.example;
      if (options.query) {
        if (skill.id === 'find-book') input = `帮我找《${options.query}》，预算30元以内`;
        else if (['price-book', 'publish-book', 'wanted-book'].includes(skill.id)) input = input.replace(/《[^》]+》/, `《${options.query}》`);
      }
      if (campus) input = input.replace('南岸校区', campus);
      this.setData({ selectedSkill: skill.id, input });
    }
  },
  onCampusChange(e) {
    if (this.data.busy) return;
    const campusIndex = Number(e.detail.value), campus = CAMPUSES.includes(this.data.campuses[campusIndex]) ? this.data.campuses[campusIndex] : '';
    setCampus(campus); this.setData({ campus, campusIndex, context: { ...this.data.context, campus }, lastRequest: null });
  },
  useStarter(e) { if (!this.data.busy) this.setData({ input: this.data.starters[Number(e.currentTarget.dataset.index)], selectedSkill: '', context: {} }); },
  onInput(e) { this.setData({ input: e.detail.value }); },
  chooseSkill(e) {
    if (this.data.busy) return;
    const skill = SKILLS.find(s => s.id === e.currentTarget.dataset.id);
    if (skill) this.setData({ selectedSkill: skill.id, input: this.data.campus ? skill.example.replace('南岸校区', this.data.campus) : skill.example, context: {} });
  },
  clearChat() {
    if (this.data.busy) return;
    this.setData({ messages: [], context: {}, input: '', selectedSkill: '', lastRequest: null });
  },
  async send() {
    if (this.data.busy || !this.data.input.trim()) return;
    const request = { action: 'chat', message: this.data.input.trim(), context: this.data.context, skill: this.data.selectedSkill, preferences: { campus: this.data.campus } };
    if (request.message.length > 800) return wx.showToast({ title: '请输入800字以内', icon: 'none' });
    // Bound UI history; context carries only structured book requirements.
    const messages = this.data.messages.slice(-18).concat({ id: `u${Date.now()}`, role: 'user', text: request.message, books: [], actions: [] });
    this.setData({ messages, input: '', busy: true, lastRequest: request, scrollTarget: 'chat-bottom' });
    await this.requestAgent(request);
  },
  async retry() {
    if (this.data.busy || !this.data.lastRequest) return;
    this.setData({ busy: true });
    await this.requestAgent(this.data.lastRequest);
  },
  async requestAgent(request) {
    try {
      const result = await call('agent', request);
      const message = { id: `a${Date.now()}`, role: 'assistant', text: result.reply, books: result.books || [], actions: result.actions || [], mode: result.mode === 'model' ? 'AI 理解' : '基础助手' };
      this.setData({ messages: this.data.messages.concat(message), context: result.context || {}, selectedSkill: '', lastRequest: null,
        notice: result.fallback ? 'AI 暂时不可用，本次由基础助手处理' : result.mode === 'model' ? 'AI 已连接 · 书目来自实际书架，估价会说明依据' : '基础助手 · 支持常见找书、估价和草稿整理' });
    } catch (err) {
      wx.showToast({ title: err.message || '助手暂不可用', icon: 'none' });
    } finally {
      this.setData({ busy: false, scrollTarget: '' });
      this.setData({ scrollTarget: 'chat-bottom' });
    }
  },
  openBook(e) {
    wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${encodeURIComponent(e.currentTarget.dataset.id)}` });
  },
  onAction(e) {
    const message = this.data.messages.find(m => m.id === e.currentTarget.dataset.message);
    const action = message && message.actions[Number(e.currentTarget.dataset.index)];
    if (!action) return;
    if (action.type === 'copy') return wx.setClipboardData({ data: action.text });
    if (!['publish', 'wanted'].includes(action.type)) return;
    saveDraft(action.type, action.draft);
    const page = action.type === 'publish' ? 'publish' : 'publish-wanted';
    wx.navigateTo({ url: `/pages/${page}/${page}?fromAgent=1` });
  },
});
