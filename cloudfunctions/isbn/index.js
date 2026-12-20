// cloudfunctions/isbn/index.js - ISBN查询书籍信息
// 数据源：国家新闻出版署/豆瓣读书/开放数据源（依次尝试），查不到返回空
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const https = require('https');

exports.main = async (event) => {
  const { isbn } = event;
  if (!isbn || !/^[\dXx]{10,13}$/.test(isbn)) {
    return { code: 1, message: 'ISBN格式有误' };
  }

  // 依次尝试多个开放数据源
  const sources = [
    queryOpenLibrary,   // Open Library（国际）
    queryIsbnDB,        // isbn.wiki 等开放API
  ];

  for (const src of sources) {
    try {
      const info = await src(isbn);
      if (info && info.title) return { code: 0, data: info };
    } catch (e) {
      console.error('数据源查询失败', e.message);
    }
  }

  // 所有源都未命中：返回空（前端提示手动填写）
  return { code: 0, data: { title: '' } };
};

function httpGet(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { timeout: 5000, headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ statusCode: res.statusCode, body: data }));
      })
      .on('error', reject);
  });
}

// Open Library API
async function queryOpenLibrary(isbn) {
  const res = await httpGet(`https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`);
  if (res.statusCode !== 200) return null;
  const j = JSON.parse(res.body);
  return {
    title: j.title || '',
    author: (j.authors || []).map((a) => a.name).join(', ') || '',
    publisher: (j.publishers || []).map((p) => p.name || p).join(', ') || '',
    edition: j.edition_name || '',
    price: null,
    source: 'openlibrary',
  };
}

// isbn.wiki / api.isbn.cn（国内开源聚合）
async function queryIsbnDB(isbn) {
  const res = await httpGet(`https://api.isbn.wiki/api?isbn=${encodeURIComponent(isbn)}`);
  if (res.statusCode !== 200) return null;
  const j = JSON.parse(res.body);
  const d = j.data || j;
  if (!d.title) return null;
  return {
    title: d.title || '',
    author: d.author || (d.authors || []).join(', ') || '',
    publisher: d.publisher || '',
    edition: d.edition || '',
    price: d.price ? parseFloat(String(d.price).replace(/[^\d.]/g, '')) : null,
    source: 'isbn.wiki',
  };
}
