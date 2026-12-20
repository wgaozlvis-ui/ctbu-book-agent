const { CAMPUSES } = require('./constants');
const CAMPUS_KEY = 'book_campus_v1';
function getCampus() {
  const value = wx.getStorageSync(CAMPUS_KEY);
  return CAMPUSES.includes(value) ? value : '';
}
function setCampus(value) {
  wx.setStorageSync(CAMPUS_KEY, CAMPUSES.includes(value) ? value : '');
}
// Public location types only. A specific campus building is agreed in chat.
const PICKUP_SPOTS = ['图书馆入口', '教学楼公共大厅', '食堂外公共区域', '校门内公共区域'];
module.exports = { getCampus, setCampus, PICKUP_SPOTS };
