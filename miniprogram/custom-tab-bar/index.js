// custom-tab-bar/index.js
Component({
  data: {
    selected: 0,
    list: [
      { path: '/pages/market/market', text: '逛书市', icon: 'book' },
      { path: '/pages/wanted/wanted', text: '求书墙', icon: 'wanted' },
      { path: '/pages/publish/publish', text: '卖书', icon: '＋', center: true },
      { path: '/pages/messages/messages', text: '消息', icon: 'chat', badge: true },
      { path: '/pages/profile/profile', text: '我的', icon: 'user' },
    ],
    unread: 0,
  },

  methods: {
    switchTab(e) {
      const { index, path } = e.currentTarget.dataset;
      if (path === '/pages/publish/publish') {
        // 发布是普通页面，发布完成后回到来源页
        const from = ['pages/market/market', 'pages/wanted/wanted', 'pages/messages/messages', 'pages/profile/profile'];
        const cur = getCurrentPages().pop();
        let src = 'market';
        if (cur) {
          const m = cur.route.match(/pages\/(\w+)\//);
          if (m && from.includes(cur.route)) src = m[1];
        }
        wx.setStorageSync('publish_from', src);
        wx.navigateTo({ url: '/pages/publish/publish' });
        return;
      }
      this.setData({ selected: index });
      wx.switchTab({ url: path });
    },
  },
});
