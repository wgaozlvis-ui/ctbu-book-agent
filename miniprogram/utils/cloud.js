// utils/cloud.js - 云函数调用封装
const call = (name, data = {}) => {
  return wx.cloud
    .callFunction({ name, data })
    .then((res) => {
      const r = res.result;
      if (r && r.code === 0) return r.data;
      throw new Error((r && r.message) || '请求失败');
    })
    .catch((err) => {
      console.error(`[cloud:${name}]`, err);
      throw err;
    });
};

module.exports = { call };
