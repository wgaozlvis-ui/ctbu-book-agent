// utils/util.js - 工具函数
const formatTime = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => (n < 10 ? '0' + n : n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 相对时间
const timeAgo = (ts) => {
  const diff = Date.now() - new Date(ts).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m}分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}小时前`;
  const day = Math.floor(h / 24);
  if (day < 30) return `${day}天前`;
  return formatTime(ts).slice(0, 10);
};

// 生成取书码（6位数字）
const genPickupCode = () => {
  return String(Math.floor(100000 + Math.random() * 900000));
};

// 参考价计算：定价 × 品相系数，向上取整到元，限制在 [1, 30]
const calcRefPrice = (originalPrice, condition) => {
  const { CONDITION_RATE } = require('./constants');
  const rate = CONDITION_RATE[condition] || 0.3;
  let p = Math.ceil((originalPrice || 30) * rate);
  p = Math.max(1, Math.min(30, p));
  return p;
};

// 上传图片到云存储，返回 fileID
const uploadImage = (filePath, folder = 'books') => {
  const ext = filePath.split('.').pop() || 'jpg';
  const cloudPath = `${folder}/${Date.now()}-${Math.floor(Math.random() * 10000)}.${ext}`;
  return wx.cloud.uploadFile({ cloudPath, filePath }).then((r) => r.fileID);
};

const uploadImages = (paths, folder) =>
  Promise.all(paths.map((p) => uploadImage(p, folder)));

module.exports = { formatTime, timeAgo, genPickupCode, calcRefPrice, uploadImage, uploadImages };
