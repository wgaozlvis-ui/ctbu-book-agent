// pages/order-detail/order-detail.js - 交接约定详情（含取书码、确认交接、评价）
const { call } = require('../../utils/cloud');
const { DELIVERY_TYPES } = require('../../utils/constants');
const { formatTime } = require('../../utils/util');

const STATUS_TEXT = {
  unpaid: '待约定',
  paid: '已约定 · 待交接',
  confirmed: '已约定 · 待交接',
  delivering: '交接/配送中',
  completed: '已完成',
  cancelled: '已取消',
};

Page({
  data: {
    order: null,
    book: null,
    counterpart: null,
    statusText: '',
    deliveryLabel: '',
    isBuyer: false,
    loading: true,
    reviewed: false,
  },

  onLoad(options) {
    this.orderId = options.id;
    this.createdFlag = options.created === '1';
  },

  onShow() {
    this.fetchOrder();
  },

  fetchOrder() {
    call('order', { action: 'detail', orderId: this.orderId })
      .then((res) => {
        const { order, book, counterpart } = res;
        order.timeText = formatTime(order.createdAt);
        if (book) {
          book.cover = book.images && book.images.length ? book.images[0] : '';
        }
        this.setData({
          order,
          book,
          counterpart,
          statusText: STATUS_TEXT[order.status] || order.status,
          deliveryLabel: (DELIVERY_TYPES[order.deliveryType] || {}).label || order.deliveryType,
          isBuyer: res.isBuyer,
          reviewed: !!order.reviewed,
          loading: false,
        });
        if (this.createdFlag) {
          this.createdFlag = false;
          wx.showToast({ title: '约定已创建', icon: 'success' });
        }
      })
      .catch(() => {
        wx.showToast({ title: '加载失败', icon: 'none' });
        this.setData({ loading: false });
      });
  },

  onCopyCode() {
    wx.setClipboardData({ data: this.data.order.pickupCode });
  },

  // 需求方确认交接
  onConfirmReceive() {
    wx.showModal({
      title: '确认交接',
      content: '确认已收到书籍且与描述相符？费用请确保已与对方当面结清',
      success: (res) => {
        if (res.confirm) {
          call('order', { action: 'confirm', orderId: this.orderId })
            .then(() => {
              wx.showToast({ title: '约定完成！', icon: 'success' });
              this.fetchOrder();
            })
            .catch((e) => wx.showToast({ title: e.message || '操作失败', icon: 'none' }));
        }
      },
    });
  },

  // 提供方标记送达/发货
  onDelivered() {
    call('order', { action: 'markDelivered', orderId: this.orderId })
      .then(() => {
        wx.showToast({ title: '已标记送达', icon: 'success' });
        this.fetchOrder();
      })
      .catch((e) => wx.showToast({ title: e.message || '操作失败', icon: 'none' }));
  },

  onCancel() {
    wx.showModal({
      title: '取消交接约定',
      content: '交接完成前可取消，取消后书籍将重新发布，确定取消？',
      success: (res) => {
        if (res.confirm) {
          call('order', { action: 'cancel', orderId: this.orderId }).then(() => {
            wx.showToast({ title: '已取消', icon: 'none' });
            this.fetchOrder();
          }).catch((e) => wx.showToast({ title: e.message || '操作失败', icon: 'none' }));
        }
      },
    });
  },

  goReview() {
    wx.navigateTo({ url: `/pages/review/review?orderId=${this.orderId}` });
  },

  onChat() {
    call('chat', { action: 'createChat', bookId: this.data.book._id, toUserId: this.data.order.sellerId })
      .then((res) => wx.navigateTo({ url: `/pages/chat/chat?chatId=${res.chatId}` }))
      .catch(() => wx.showToast({ title: '请先登录', icon: 'none' }));
  },

  onBookTap() {
    wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${this.data.book._id}` });
  },
});
