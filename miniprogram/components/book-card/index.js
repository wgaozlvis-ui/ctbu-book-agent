// components/book-card/index.js
const { CONDITION } = require('../../utils/constants');

Component({
  properties: {
    book: { type: Object, value: {} },
  },

  data: { conditionLabel: '', cover: '' },

  observers: {
    book(b) {
      const data = { conditionLabel: '' };
      if (b && b.condition) {
        data.conditionLabel = (CONDITION[b.condition] || {}).label || b.condition;
      }
      if (b && b.images && b.images.length) {
        data.cover = b.images[0];
      } else {
        data.cover = '';
      }
      this.setData(data);
    },
  },

  methods: {
    onCoverError() { this.setData({ cover: '' }); },
    onTap() {
      this.triggerEvent('tap', { id: this.data.book._id });
      wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${this.data.book._id}` });
    },
  },
});
