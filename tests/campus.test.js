const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const { normalize, planRules, filterBooks, priceAdvice } = require('../cloudfunctions/agent/engine');
const { createAgent } = require('../cloudfunctions/agent/service');
const { searchOptions, matchesWanted } = require('../cloudfunctions/book/search');
const drafts = require('../miniprogram/utils/agent-draft');

function page(relative, call = async () => ({}), wxExtra = {}, campus = '') {
  let p;
  const storage = { book_campus_v1: campus };
  const wx = { getStorageSync: k => storage[k], setStorageSync: (k, v) => { storage[k] = v; }, removeStorageSync: k => { delete storage[k]; },
    showToast: () => {}, ...wxExtra };
  const sandbox = { Page: value => { p = value; }, wx, console, setTimeout,
    require: name => name.endsWith('/cloud') ? { call } : name.endsWith('/campus') ? { getCampus: () => storage.book_campus_v1, setCampus: v => { storage.book_campus_v1 = v; }, PICKUP_SPOTS: ['图书馆入口'] }
      : name.endsWith('/agent-draft') ? drafts : name.endsWith('/constants') ? require('../miniprogram/utils/constants') : { timeAgo: () => '刚刚' } };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'miniprogram/pages', relative), 'utf8'), sandbox);
  p.data = JSON.parse(JSON.stringify(p.data));
  p.setData = patch => Object.assign(p.data, patch);
  return p;
}

test('市场筛选参数去除无效输入，限制分页与预算，保留校区自取价格排序', () => {
  const opts = searchOptions({ campus: '茶园校区', maxPrice: '30', pickupOnly: true, sort: 'price', page: -1, pageSize: 1000 });
  assert.equal(opts.campus, '茶园校区'); assert.equal(opts.maxPrice, 30); assert.equal(opts.page, 0); assert.equal(opts.pageSize, 30);
  assert.equal(opts.pickupOnly, true); assert.equal(opts.sort, 'price');
  assert.equal(searchOptions({ campus: '伪造校区', maxPrice: 'NaN', sort: 'userId', pickupOnly: 'true' }).maxPrice, null);
  assert.equal(searchOptions({ campus: '伪造校区' }).campus, '');
});

test('求购匹配：ISBN、版次、校区、预算和最低品相不能被课程关键词绕过', () => {
  const wanted = { title: '高等数学', campus: '茶园校区', isbn: '9787040396638', edition: '第七版', expectPrice: 30, condition: 'B', course: '高等数学' };
  const book = { title: '高等数学（上册）', campus: '茶园校区', isbn: wanted.isbn, edition: '第七版', price: 20, condition: 'A', courses: [{ courseName: wanted.course }] };
  assert.equal(matchesWanted(wanted, book), true);
  for (const change of [{ campus: '南岸校区' }, { isbn: '9787040000000' }, { edition: '第八版' }, { price: 31 }, { condition: 'C' }]) {
    assert.equal(matchesWanted(wanted, { ...book, ...change }), false);
  }
});

test('自然语言先剥离版次和自取，连续补充条件保留书名，明确不限可清除', () => {
  const plan = planRules('30元以内的高数，第七版，茶园校区自取');
  assert.equal(plan.keyword, '高数'); assert.equal(plan.edition, '第七版'); assert.equal(plan.pickupOnly, true);
  const next = planRules('只要自取，预算20元', plan);
  assert.equal(next.keyword, '高数'); assert.equal(next.maxPrice, 20); assert.equal(next.campus, '茶园校区');
  const clear = planRules('不限校区，不限预算，不限版本，不限配送', next);
  assert.equal(clear.keyword, '高数'); assert.equal(clear.campus, ''); assert.equal(clear.maxPrice, null); assert.equal(clear.edition, ''); assert.equal(clear.pickupOnly, false);
});

test('Agent结果不会包含错误版次或不支持自取的书；估价样本也区分版次', () => {
  const base = { title: '高等数学', status: 'onsale', price: 20, condition: 'B', edition: '第七版', campus: '南岸校区', delivery: { pickup: true } };
  const books = [{ ...base, _id: 'right' }, { ...base, _id: 'edition', edition: '第八版' }, { ...base, _id: 'delivery', delivery: { express: true } }];
  assert.deepEqual(filterBooks(books, normalize({ keyword: '高等数学', edition: '第七版', pickupOnly: true })).map(b => b._id), ['right']);
  const advice = priceAdvice(books, normalize({ title: '高等数学', edition: '第七版', originalPrice: 60, condition: 'B' }));
  assert.equal(advice.count, 2); assert.match(advice.basis, /样本不足/);
});

test('选择的校区作为默认，显式校区与不限校区优先，缺书草稿保留版本校区', async () => {
  const agent = createAgent({ modelPlan: async () => null, searchBooks: async () => [] });
  const result = await agent({ action: 'chat', message: '找《高等数学》第七版预算30元', preferences: { campus: '茶园校区' } });
  assert.equal(result.context.campus, '茶园校区');
  assert.equal(result.actions[0].draft.edition, '第七版'); assert.equal(result.actions[0].draft.campus, '茶园校区');
  const all = await agent({ action: 'chat', message: '找《高数》不限校区', preferences: { campus: '茶园校区' } });
  assert.equal(all.context.campus, '');
  const explicit = await agent({ action: 'chat', message: '找《高数》南岸校区', preferences: { campus: '茶园校区' } });
  assert.equal(explicit.context.campus, '南岸校区');
});

test('首页较慢的旧请求不能覆盖新筛选结果，同时翻页不会重复发起', async () => {
  const pending = [];
  const p = page('market/market.js', (_, args) => new Promise(resolve => pending.push({ args, resolve })));
  const first = p.fetchBooks(true);
  p.setData({ campus: '茶园校区', maxPrice: '30', pickupOnly: true, sort: 'price' });
  const second = p.fetchBooks(true);
  assert.equal(pending[1].args.campus, '茶园校区'); assert.equal(pending[1].args.maxPrice, 30); assert.equal(pending[1].args.pickupOnly, true);
  await p.fetchBooks(false); assert.equal(pending.length, 2);
  pending[1].resolve({ list: [{ _id: 'new' }] }); await second;
  pending[0].resolve({ list: [{ _id: 'old' }] }); await first;
  assert.equal(p.data.books[0]._id, 'new'); assert.equal(p.data.loading, false); assert.equal(p.data.page, 1);
});

test('首页请求失败显示可重试状态，重试成功清除错误', async () => {
  let fail = true;
  const p = page('market/market.js', async () => { if (fail) throw new Error('offline'); return { list: [] }; });
  await p.fetchBooks(true); assert.ok(p.data.error); assert.equal(p.data.loading, false);
  fail = false; await p.fetchBooks(true); assert.equal(p.data.error, ''); assert.equal(p.data.noMore, true);
});

test('首页估价和交接入口进入正确任务，搜索书名传给助手', () => {
  let url;
  const p = page('market/market.js', undefined, { navigateTo: args => { url = args.url; } });
  p.setData({ keyword: '管理学' }); p.openAgent({ currentTarget: { dataset: { task: 'price-book' } } });
  assert.ok(url.includes('task=price-book')); assert.ok(url.includes(encodeURIComponent('管理学')));
  const a = page('agent/agent.js', undefined, {}, '茶园校区');
  a.onLoad({ task: 'find-book', query: '管理学' }); assert.equal(a.data.campus, '茶园校区'); assert.ok(a.data.input.includes('管理学'));
});

test('求购草稿带入校区ISBN版次；无效预算和ISBN不会写入，重复点击不重复提交', async () => {
  let count = 0, resolve;
  const p = page('publish-wanted/publish-wanted.js', () => { count++; return new Promise(r => { resolve = r; }); });
  drafts.saveDraft('wanted', { title: '高等数学', isbn: '9787040396638', edition: '第七版', campus: '茶园校区', expectPrice: 30 });
  p.onLoad({ fromAgent: '1' }); assert.equal(p.data.campusIndex, 3); assert.equal(p.data.edition, '第七版');
  p.setData({ expectPrice: 'NaN' }); p.submit(); assert.equal(count, 0);
  p.setData({ expectPrice: '30', isbn: '123' }); p.submit(); assert.equal(count, 0);
  p.setData({ isbn: '9787040396638' }); p.submit(); p.submit(); assert.equal(count, 1);
  // Leave this mocked request pending: no navigation or database writes occur.
  assert.equal(typeof resolve, 'function');
});

test('求书墙的我有这本只带书目信息，不冒用求购者品相价格或自动发布', () => {
  let url;
  const p = page('wanted/wanted.js', undefined, { navigateTo: args => { url = args.url; } });
  p.data.wanteds = [{ _id: 'w', title: '管理学', campus: '南岸校区', isbn: '9787040396638', edition: '第七版', expectPrice: 20, condition: 'A' }];
  p.offerBook({ currentTarget: { dataset: { id: 'w' } } });
  const draft = drafts.takeDraft('publish');
  assert.equal(draft.title, '管理学'); assert.equal(draft.edition, '第七版'); assert.equal(draft.condition, undefined); assert.equal(draft.price, undefined);
  assert.equal(url, '/pages/publish/publish?fromAgent=1');
});

test('交接预约必须为未来日期时间并选择对方支持的方式', () => {
  const p = page('order-confirm/order-confirm.js');
  p.setData({ book: { status: 'onsale', delivery: { pickup: true } }, spotNote: '图书馆入口', pickupTime: '12:00' });
  assert.match(p.validate(), /日期/);
  p.setData({ pickupDate: '2020-01-01' }); assert.match(p.validate(), /未来/);
  p.setData({ pickupDate: '2099-01-01' }); assert.equal(p.validate(), null);
  p.setData({ deliveryKey: 'express' }); assert.match(p.validate(), /支持/);
  p.setData({ book: { status: 'sold', delivery: { pickup: true } } }); assert.match(p.validate(), /下架/);
});

test('交接表单沿用书籍校区，提交时保存具体日期、时间与公共取书点', async () => {
  let created, redirected;
  const p = page('order-confirm/order-confirm.js', async (name, args) => {
    if (name === 'book') return { book: { _id: 'test-only', status: 'onsale', campus: '茶园校区', price: 20, images: [], delivery: { pickup: true } } };
    created = args; return { orderId: 'mock-order' };
  }, { redirectTo: args => { redirected = args.url; } });
  p.onLoad({ bookId: 'test-only' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.data.campuses[p.data.campusIndex], '茶园校区');
  p.setData({ pickupDate: '2099-01-01', pickupTime: '12:00', spotNote: '图书馆入口' });
  await p.submitOrder();
  assert.equal(created.deliveryInfo.date, '2099-01-01'); assert.equal(created.deliveryInfo.time, '12:00');
  assert.equal(created.deliveryInfo.spot, '茶园校区·图书馆入口'); assert.ok(redirected.includes('mock-order'));
});

function cloudFunction(name, db) {
  const exported = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'cloudfunctions', name, 'index.js'), 'utf8'), {
    exports: exported, console, require: module => module === 'wx-server-sdk' ? { init: () => {}, database: () => db, getWXContext: () => ({ OPENID: 'real-user' }) }
      : require(path.join(root, 'cloudfunctions', name, module)),
  });
  return exported.main;
}

test('书架云查询将预算校区自取推至数据库，价格排序具备稳定分页次序', async () => {
  const seen = { orders: [] };
  const query = { where: c => { seen.conditions = c; return query; }, orderBy: (k, v) => { seen.orders.push([k, v]); return query; },
    skip: v => { seen.skip = v; return query; }, limit: v => { seen.limit = v; return query; }, get: async () => ({ data: [] }) };
  const db = { collection: () => query, command: { and: v => ({ and: v }), lte: v => ({ lte: v }) } };
  const result = await cloudFunction('book', db)({ action: 'search', campus: '茶园校区', maxPrice: 30, pickupOnly: true, sort: 'price', page: 2, pageSize: 10 });
  assert.equal(result.code, 0); assert.ok(JSON.stringify(seen.conditions).includes('delivery.pickup'));
  assert.ok(JSON.stringify(seen.conditions).includes('茶园校区')); assert.ok(JSON.stringify(seen.conditions).includes('lte'));
  assert.deepEqual(seen.orders, [['price', 'asc'], ['createdAt', 'desc'], ['_id', 'asc']]); assert.equal(seen.skip, 20);
});

test('求购云函数拒绝NaN预算；我的求购身份取微信上下文；公开列表不泄漏用户ID', async () => {
  const seen = {}; let writes = 0;
  const db = { command: { lt: v => ({ lt: v }), gt: v => ({ gt: v }), inc: v => ({ inc: v }) },
    collection: name => {
      if (name === 'users') return { where: condition => { seen.user = condition; return { get: async () => ({ data: [{ _id: 'actual', verified: true }] }) }; } };
      const q = { where: c => { seen.where = c; return q; }, update: async () => ({}), orderBy: () => q, skip: () => q, limit: () => q,
        get: async () => ({ data: [{ _id: 'w', title: '高数', userId: 'actual', _openid: 'secret', phone: 'secret', deadline: Date.now() + 3600000 }] }),
        add: async () => { writes++; return { _id: 'new' }; } }; return q;
    } };
  const main = cloudFunction('wanted', db);
  const invalid = await main({ action: 'create', title: '高数', expectPrice: 'NaN' }); assert.equal(invalid.code, 1); assert.equal(writes, 0);
  const result = await main({ action: 'list', mine: true, userId: 'forged', campus: '南岸校区' });
  assert.equal(result.code, 0); assert.equal(seen.where.userId, 'actual'); assert.equal(seen.user._openid, 'real-user');
  assert.equal(result.data.list[0].isMine, true); assert.ok(!JSON.stringify(result.data.list).includes('secret')); assert.equal(result.data.list[0].userId, undefined);
});
