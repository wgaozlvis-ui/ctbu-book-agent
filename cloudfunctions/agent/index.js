const cloud = require('wx-server-sdk');
const { termsFor, escapeReg } = require('./engine');
const { planModel } = require('./model');
const { createAgent } = require('./service');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const command = db.command;
const recent = new Map();

async function searchBooks(plan) {
  const conditions = [{ status: 'onsale' }];
  if (plan.isbn) conditions.push({ isbn: plan.isbn });
  else {
    const tokens = termsFor(plan);
    if (!tokens.length) return [];
    const reg = db.RegExp({ regexp: tokens.map(escapeReg).join('|'), options: 'i' });
    conditions.push(command.or([{ title: reg }, { author: reg }, { isbn: reg }, { 'courses.courseName': reg }]));
  }
  if (plan.maxPrice) conditions.push({ price: command.lte(plan.maxPrice) });
  if (plan.campus) conditions.push({ campus: plan.campus });
  if (plan.edition) conditions.push({ edition: plan.edition });
  if (plan.pickupOnly) conditions.push({ 'delivery.pickup': true });
  if (plan.condition) conditions.push({ condition: command.in('SABC'.slice(0, 'SABC'.indexOf(plan.condition) + 1).split('')) });
  const res = await db.collection('books').where(command.and(conditions))
    .field({ _id: true, title: true, author: true, price: true, condition: true, campus: true, edition: true,
      isbn: true, courses: true, status: true, createdAt: true, delivery: true })
    .orderBy('createdAt', 'desc').limit(100).get();
  return res.data;
}
const chat = createAgent({ searchBooks, modelPlan: planModel });

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { code: 1, message: '无法识别当前微信身份，请重新打开小程序' };
  const now = Date.now();
  // Per-instance burst protection; set a provider quota for a global spending limit.
  for (const [id, value] of recent) if (now - value.start >= 60000) recent.delete(id);
  const current = recent.get(OPENID) || { start: now, count: 0 };
  if (current.count >= 20) return { code: 1, message: '操作较频繁，请稍后再试' };
  current.count += 1;
  recent.set(OPENID, current);
  try { return { code: 0, data: await chat(event) }; }
  catch (error) {
    // Do not log input, credentials, or provider payloads.
    console.error('[agent] request failed');
    const inputError = /请输入|不支持/.test(error.message || '');
    return { code: 1, message: inputError ? error.message : '助手暂时无法查询书架，请稍后重试' };
  }
};
