// pages/book-detail/book-detail.js
const { call } = require('../../utils/cloud');
const { CONDITION, DELIVERY_TYPES } = require('../../utils/constants');
const { timeAgo } = require('../../utils/util');

Page({
  data: {
    book: null,
    seller: null,
    loading: true,
    conditionInfo: null,
    deliveryList: [],
    current: 0,
    relatedBooks: [],
  },

  onLoad(options) {
    this.bookId = options.id;
    this.fetchDetail();
  },

  fetchDetail() {
    call('book', { action: 'detail', bookId: this.bookId })
      .then((res) => {
        const { book, seller } = res;
        book.timeText = timeAgo(book.createdAt);
        const notes = book.conditionNotes || {};
        book.checks = [
          { label: '笔记', value: typeof notes.notes === 'boolean' ? notes.notes ? '有标注' : '无明显标注' : '待确认', bad: notes.notes === true },
          { label: '水渍', value: typeof notes.water === 'boolean' ? notes.water ? '有水渍' : '无水渍' : '待确认', bad: notes.water === true },
          { label: '缺页', value: typeof notes.missing === 'boolean' ? notes.missing ? '有缺页' : '无缺页' : '待确认', bad: notes.missing === true },
          { label: '附件', value: typeof notes.accessories === 'boolean' ? notes.accessories ? '齐全' : '不齐全' : '待确认', bad: notes.accessories === false },
        ];
        const deliveries = Object.keys(DELIVERY_TYPES)
          .filter((k) => book.delivery && book.delivery[k])
          .map((k) => ({ key: k, ...DELIVERY_TYPES[k] }));
        this.setData({
          book,
          seller,
          loading: false,
          conditionInfo: CONDITION[book.condition] || {},
          deliveryList: deliveries,
        });
        // 相关课程书籍推荐
        const course = (book.courses && book.courses[0] && book.courses[0].courseName) || '';
        if (course) {
          call('book', { action: 'search', keyword: course, pageSize: 6 }).then((r) => {
          const relatedBooks = (r.list || []).filter((b) => b._id !== book._id).slice(0, 3).map((b) => {
            b.cover = b.images && b.images.length ? b.images[0] : '';
            return b;
          });
          this.setData({ relatedBooks });
          }).catch(() => {});
        }
      })
      .catch(() => {
        wx.showToast({ title: '加载失败', icon: 'none' });
        this.setData({ loading: false });
      });
  },

  onSwiperChange(e) {
    this.setData({ current: e.detail.current });
  },

  onPreviewImage(e) {
    const { url } = e.currentTarget.dataset;
    wx.previewImage({ current: url, urls: this.data.book.images });
  },

  onCourseTap(e) {
    const course = e.currentTarget.dataset.course;
    wx.switchTab({ url: '/pages/market/market', success: () => {
      const page = getCurrentPages().pop();
      if (page) { page.setData({ keyword: course, activeCategory: 'all' }); page.fetchBooks(true); }
    } });
  },
  openRelated(e) { wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${encodeURIComponent(e.currentTarget.dataset.id)}` }); },
  askBuddy() { wx.navigateTo({ url: '/pages/agent/agent?task=trade-guide' }); },
  copyChecklist() {
    const b = this.data.book;
    if (!b) return;
    wx.setClipboardData({ data: `你好，《${b.title}》还在吗？我想核对${b.isbn ? 'ISBN ' + b.isbn : 'ISBN'}、${b.edition || '版次及上下册'}，请问笔记、水渍、缺页和附件情况怎样？学习码还能用吗？价格可以商量吗？我方便在${b.campus || '校内'}公共地点验书交接。` });
  },

  onSellerTap() {
    const { seller } = this.data;
    if (!seller || !seller._id) return;
    wx.navigateTo({ url: `/pages/user-home/user-home?id=${seller._id}` });
  },

  onChat() {
    const { book } = this.data;
    if (!book) return;
    call('chat', { action: 'createChat', bookId: book._id, toUserId: book.sellerId })
      .then((res) => {
        wx.navigateTo({ url: `/pages/chat/chat?chatId=${res.chatId}` });
      })
      .catch((err) => {
        const msg = err.message || '';
        if (msg.includes('资料')) {
          wx.showModal({
            title: '请先完善资料',
            content: '联系对方前需要先填写昵称、学号、学院、年级',
            confirmText: '去完善',
            success: (r) => { if (r.confirm) wx.navigateTo({ url: '/pages/verify/verify' }); },
          });
          return;
        }
        wx.showToast({ title: msg || '请先登录', icon: 'none' });
      });
  },

  onBuy() {
    const { book } = this.data;
    if (!book) return;
    if (book.status !== 'onsale') return wx.showToast({ title: '这本书已约定或下架', icon: 'none' });
    wx.navigateTo({ url: `/pages/order-confirm/order-confirm?bookId=${book._id}` });
  },

  onShareAppMessage() {
    const { book } = this.data;
    return {
      title: `【教材信息】${book.title}`,
      path: `/pages/book-detail/book-detail?id=${book._id}`,
      imageUrl: book.images && book.images[0],
    };
  },

  onShareTimeline() {
    const { book } = this.data;
    return {
      title: `【教材信息】${book.title}`,
      query: `id=${book._id}`,
      imageUrl: book.images && book.images[0],
    };
  },
});
