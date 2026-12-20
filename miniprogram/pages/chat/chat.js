// pages/chat/chat.js - IM聊天（同学间沟通）
const { call } = require('../../utils/cloud');
const { uploadImage } = require('../../utils/util');
const { SUBSCRIBE_TEMPLATE_ID } = require('../../utils/constants');

const MSG_PAGE_SIZE = 20;

Page({
  data: {
    chatId: '',
    peerName: '',
    peerFirstName: '同',
    bookTitle: '',
    bookId: '',
    messages: [],
    input: '',
    scrollToView: '',
    sending: false,
    loading: true,
  },

  onLoad(options) {
    this.setData({ chatId: options.chatId });
    this.fetchChatInfo();
    this.fetchMessages();
    // 轮询新消息（简化实时方案；生产可改用云开发实时数据推送 watch）
    this.pollTimer = setInterval(() => this.fetchNewMessages(), 5000);
  },

  onUnload() {
    if (this.pollTimer) clearInterval(this.pollTimer);
  },

  fetchChatInfo() {
    call('chat', { action: 'getChatInfo', chatId: this.data.chatId })
      .then((res) => {
        const peerName = res.peerName || '';
        this.setData({
          peerName,
          peerFirstName: peerName ? peerName[0] : '同',
          bookTitle: res.bookTitle,
          bookId: res.bookId,
        });
        wx.setNavigationBarTitle({ title: peerName || '聊天' });
      })
      .catch(() => {});
  },

  fetchMessages() {
    call('chat', { action: 'getMessages', chatId: this.data.chatId, limit: MSG_PAGE_SIZE })
      .then((res) => {
        const messages = (res.list || []).reverse();
        this.setData({
          messages,
          loading: false,
          scrollToView: messages.length ? `msg-${messages.length - 1}` : '',
        });
        this.lastMsgId = messages.length ? messages[messages.length - 1]._id : '';
        call('chat', { action: 'markRead', chatId: this.data.chatId }).catch(() => {});
      })
      .catch(() => this.setData({ loading: false }));
  },

  fetchNewMessages() {
    if (this.data.sending) return;
    call('chat', {
      action: 'getMessages',
      chatId: this.data.chatId,
      limit: MSG_PAGE_SIZE,
      after: this.lastMsgId,
    })
      .then((res) => {
        const news = res.list || [];
        if (news.length) {
          const messages = this.data.messages.concat(news);
          this.setData({
            messages,
            scrollToView: `msg-${messages.length - 1}`,
          });
          this.lastMsgId = news[news.length - 1]._id;
          call('chat', { action: 'markRead', chatId: this.data.chatId }).catch(() => {});
        }
      })
      .catch(() => {});
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  // 发送前请求订阅消息授权（一次性）：授权后，对方回复时你会在微信「服务通知」收到提醒
  requestSubscribe() {
    if (!SUBSCRIBE_TEMPLATE_ID) return Promise.resolve();
    return new Promise((resolve) => {
      wx.requestSubscribeMessage({
        tmplIds: [SUBSCRIBE_TEMPLATE_ID],
        success: () => resolve(),
        fail: () => resolve(), // 拒绝/不支持（开发者工具模拟器）不影响发消息
      });
    });
  },

  sendText() {
    const text = this.data.input.trim();
    if (!text || this.data.sending) return;
    this.requestSubscribe().then(() => this.sendMessage({ type: 'text', content: text }));
  },

  sendImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this.setData({ sending: true });
        uploadImage(path, 'chat')
          .then((fileID) => this.requestSubscribe().then(() => this.sendMessage({ type: 'image', content: fileID })))
          .catch(() => {
            this.setData({ sending: false });
            wx.showToast({ title: '图片发送失败', icon: 'none' });
          });
      },
    });
  },

  sendMessage(msg) {
    this.setData({ sending: true });
    call('chat', {
      action: 'sendMessage',
      chatId: this.data.chatId,
      templateId: SUBSCRIBE_TEMPLATE_ID, // 传给云函数用于推送订阅消息
      ...msg,
    })
      .then((m) => {
        const messages = this.data.messages.concat([m]);
        this.setData({
          messages,
          input: '',
          sending: false,
          scrollToView: `msg-${messages.length - 1}`,
        });
        this.lastMsgId = m._id;
      })
      .catch((e) => {
        this.setData({ sending: false });
        wx.showToast({ title: e.message || '发送失败', icon: 'none' });
      });
  },

  onPreviewImage(e) {
    wx.previewImage({ current: e.currentTarget.dataset.url, urls: [e.currentTarget.dataset.url] });
  },

  onBookTap() {
    if (this.data.bookId) {
      wx.navigateTo({ url: `/pages/book-detail/book-detail?id=${this.data.bookId}` });
    }
  },
});
