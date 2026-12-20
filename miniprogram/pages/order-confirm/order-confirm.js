// pages/order-confirm/order-confirm.js - 约定页
const { call } = require('../../utils/cloud');
const { DELIVERY_TYPES, CAMPUSES } = require('../../utils/constants');
const { PICKUP_SPOTS } = require('../../utils/campus');
function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

Page({
  data: {
    book: null,
    seller: null,
    loading: true,
    deliveryKey: 'pickup',
    deliveryList: [],
    // 自取
    campusIndex: 0,
    campuses: CAMPUSES,
    spotNote: '',
    pickupTime: '',
    pickupDate: '', today: '', spots: PICKUP_SPOTS,
    // 代送
    dormBuilding: '',
    dormRoom: '',
    // 快递
    address: '',
    name: '',
    phone: '',
    // 留言
    message: '',
    fee: 0,
    total: 0,
    submitting: false,
  },

  onLoad(options) {
    this.setData({ today: localDate() });
    this.bookId = options.bookId;
    call('book', { action: 'detail', bookId: this.bookId })
      .then((res) => {
        const { book, seller } = res;
        const keys = Object.keys(DELIVERY_TYPES).filter((k) => book.delivery && book.delivery[k]);
        const startKey = keys[0] || 'pickup';
        book.cover = book.images && book.images.length ? book.images[0] : '';
        this.setData({
          book,
          seller,
          loading: false,
          deliveryList: keys.map((k) => ({ key: k, ...DELIVERY_TYPES[k] })),
          deliveryKey: startKey,
          campusIndex: Math.max(0, CAMPUSES.indexOf(book.campus)),
          fee: DELIVERY_TYPES[startKey].fee,
          total: book.price + DELIVERY_TYPES[startKey].fee,
        });
      })
      .catch(() => {
        wx.showToast({ title: '加载失败', icon: 'none' });
        this.setData({ loading: false });
      });
  },

  onDeliveryTap(e) {
    const key = e.currentTarget.dataset.key;
    const d = DELIVERY_TYPES[key];
    this.setData({
      deliveryKey: key,
      fee: d.fee,
      total: this.data.book.price + d.fee,
    });
  },

  onCampusChange(e) {
    this.setData({ campusIndex: Number(e.detail.value) });
  },

  onTimeChange(e) {
    this.setData({ pickupTime: e.detail.value });
  },
  onDateChange(e) { this.setData({ pickupDate: e.detail.value }); },
  chooseSpot(e) { this.setData({ spotNote: e.currentTarget.dataset.spot }); },

  onFieldInput(e) {
    const { field } = e.currentTarget.dataset;
    this.setData({ [field]: e.detail.value });
  },

  validate() {
    const { book, deliveryKey, pickupDate, pickupTime, spotNote, dormBuilding, dormRoom, address, name, phone } = this.data;
    if (!book || book.status !== 'onsale') return '书籍已约定或下架，请返回刷新';
    if (!book.delivery || !book.delivery[deliveryKey]) return '请选择对方支持的交接方式';
    if (deliveryKey === 'pickup') {
      if (!pickupDate) return '请选择取书日期';
      if (!pickupTime) return '请选择约定取书时间';
      const when = new Date(`${pickupDate.replace(/-/g, '/')} ${pickupTime}:00`).getTime();
      if (!Number.isFinite(when) || when <= Date.now()) return '请选择未来的日期和时间';
      if (!spotNote.trim()) return '请填写具体取书点';
    } else if (deliveryKey === 'errand') {
      if (!dormBuilding.trim()) return '请填写宿舍楼号';
      if (!dormRoom.trim()) return '请填写房号';
    } else {
      if (!name.trim()) return '请填写收件人姓名';
      if (!/^1\d{10}$/.test(phone)) return '请填写正确的手机号';
      if (!address.trim()) return '请填写收件地址';
    }
    return null;
  },

  async submitOrder() {
    if (this.data.submitting) return;
    const err = this.validate();
    if (err) return wx.showToast({ title: err, icon: 'none' });

    const { book, deliveryKey, campusIndex, campuses, spotNote, pickupDate, pickupTime, dormBuilding, dormRoom, address, name, phone, message } = this.data;
    const deliveryInfo = {};
    if (deliveryKey === 'pickup') {
      deliveryInfo.campus = campuses[campusIndex];
      deliveryInfo.spotNote = spotNote.trim();
      deliveryInfo.spot = `${campuses[campusIndex]}·${spotNote.trim()}`;
      deliveryInfo.time = pickupTime;
      deliveryInfo.date = pickupDate;
    } else if (deliveryKey === 'errand') {
      deliveryInfo.dorm = `${dormBuilding}栋 ${dormRoom}`;
    } else {
      deliveryInfo.address = `${name} ${phone} ${address}`;
    }

    this.setData({ submitting: true });
    try {
      const res = await call('order', {
        action: 'create',
        bookId: book._id,
        deliveryType: deliveryKey,
        deliveryInfo,
        message,
      });
      this.setData({ submitting: false });
      // 免费工具：无线上收款环节，直接生成交接约定（费用由双方线下当面自行结清）
      wx.redirectTo({ url: `/pages/order-detail/order-detail?id=${res.orderId}&created=1` });
    } catch (e) {
      this.setData({ submitting: false });
      const msg = e.message || '';
      if (msg.includes('资料')) {
        wx.showModal({
          title: '请先完善资料',
          content: '发起约定前需要先填写昵称、学号、学院、年级',
          confirmText: '去完善',
          success: (r) => { if (r.confirm) wx.navigateTo({ url: '/pages/verify/verify' }); },
        });
        return;
      }
      wx.showToast({ title: msg || '提交失败', icon: 'none' });
    }
  },
});
