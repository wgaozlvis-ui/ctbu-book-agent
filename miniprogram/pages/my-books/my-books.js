// pages/my-books/my-books.js - 我的书架
const { call } = require('../../utils/cloud');
const { CONDITION } = require('../../utils/constants');

Page({
  data: {
    books: [],
    loading: true,
    conditionMap: CONDITION,
  },

  onShow() {
    this.fetchBooks();
  },

  fetchBooks() {
    call('book', { action: 'myBooks' })
      .then((res) => {
        const books = (res.list || []).map((b) => {
          b.cover = b.images && b.images.length ? b.images[0] : '';
          return b;
        });
        this.setData({ books, loading: false });
      })
      .catch(() => this.setData({ loading: false }));
  },

  onBookTap(e) {
    wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${e.currentTarget.dataset.id}` });
  },

  onOffShelf(e) {
    const id = e.currentTarget.dataset.id;
    wx.showActionSheet({
      itemList: ['下架（暂停展示）', '重新发布', '删除'],
      success: (res) => {
        if (res.tapIndex === 0) this.toggleStatus(id, 'off');
        else if (res.tapIndex === 1) this.toggleStatus(id, 'onsale');
        else this.deleteBook(id);
      },
    });
  },

  toggleStatus(id, status) {
    call('book', { action: 'updateStatus', bookId: id, status })
      .then(() => {
        wx.showToast({ title: '操作成功', icon: 'success' });
        this.fetchBooks();
      })
      .catch((e) => wx.showToast({ title: e.message || '操作失败', icon: 'none' }));
  },

  deleteBook(id) {
    wx.showModal({
      title: '删除书籍',
      content: '删除后不可恢复，确定删除？',
      success: (res) => {
        if (res.confirm) this.toggleStatus(id, 'deleted');
      },
    });
  },
});
