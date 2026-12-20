// pages/review/review.js - 交接评价
const { call } = require('../../utils/cloud');

Page({
  data: {
    orderId: '',
    rating: 5,
    stars: [1, 2, 3, 4, 5],
    content: '',
    submitting: false,
  },

  onLoad(options) {
    this.setData({ orderId: options.orderId });
  },

  onStarTap(e) {
    this.setData({ rating: Number(e.currentTarget.dataset.v) });
  },

  onQuickTap(e) {
    const text = e.currentTarget.dataset.text;
    this.setData({ content: this.data.content ? this.data.content + '；' + text : text });
  },

  onInput(e) {
    this.setData({ content: e.detail.value });
  },

  submit() {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    call('order', {
      action: 'review',
      orderId: this.data.orderId,
      rating: this.data.rating,
      content: this.data.content.trim(),
    })
      .then(() => {
        wx.showToast({ title: '评价成功', icon: 'success' });
        setTimeout(() => wx.navigateBack({ delta: 2 }), 1200);
      })
      .catch((e) => {
        wx.showToast({ title: e.message || '评价失败', icon: 'none' });
        this.setData({ submitting: false });
      });
  },
});
