// pages/orders/orders.js - 我的记录（约定/提供）
const { call } = require('../../utils/cloud');
const { formatTime } = require('../../utils/util');

const STATUS_TEXT = {
  unpaid: '待交接',
  paid: '待交接',
  confirmed: '待交接',
  delivering: '交接中',
  completed: '已完成',
  cancelled: '已取消',
};

Page({
  data: {
    tab: 'buy', // buy | sell
    orders: [],
    loading: true,
  },

  onLoad(options) {
    if (options.tab) this.setData({ tab: options.tab });
  },

  onShow() {
    this.fetchOrders();
  },

  onTabTap(e) {
    this.setData({ tab: e.currentTarget.dataset.tab, loading: true });
    this.fetchOrders();
  },

  fetchOrders() {
    call('order', { action: 'myOrders', role: this.data.tab })
      .then((res) => {
        const orders = (res.list || []).map((o) => {
          o.timeText = formatTime(o.createdAt);
          o.statusText = STATUS_TEXT[o.status] || o.status;
          o.bookCover = o.book && o.book.images && o.book.images.length ? o.book.images[0] : '';
          return o;
        });
        this.setData({ orders, loading: false });
      })
      .catch(() => this.setData({ loading: false }));
  },

  onOrderTap(e) {
    wx.navigateTo({ url: `/pages/order-detail/order-detail?id=${e.currentTarget.dataset.id}` });
  },

  onPullDownRefresh() {
    this.fetchOrders();
    wx.stopPullDownRefresh();
  },
});
