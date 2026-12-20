const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { planRules, normalize, filterBooks, priceAdvice, escapeReg } = require('../cloudfunctions/agent/engine');
const { createAgent } = require('../cloudfunctions/agent/service');
const { planModel } = require('../cloudfunctions/agent/model');
const root = path.join(__dirname, '..');
const book = (id, price, extra = {}) => ({ _id: id, title: '高等数学', author: '同济大学数学系', isbn: '9787040396638', condition: 'B', price, campus: '南岸校区', status: 'onsale', ...extra });
const books = [book('a', 20), book('b', 30, { condition: 'A' }), book('c', 15, { campus: '茶园校区' }), book('d', 5, { condition: 'C' }), book('e', 8, { status: 'sold' }), book('f', 35), book('g', 12, { title: '大学英语', isbn: 'other' })];
const agent = createAgent({ searchBooks: async () => books, modelPlan: async () => null });

test('自然语言：高数别名、预算、校区和最低品相全部生效', async () => {
  const message = '帮我找高数，预算30元以内，南岸校区，B品及以上';
  const p = planRules(message);
  assert.equal(p.keyword, '高数');
  assert.equal(p.maxPrice, 30);
  assert.equal(p.campus, '南岸校区');
  assert.equal(p.condition, 'B');
  const result = await agent({ action: 'chat', message });
  assert.deepEqual(result.books.map(b => b._id), ['a', 'b']);
});

test('连续修改预算沿用书目，换一本书时清除旧预算和校区', async () => {
  const first = await agent({ action: 'chat', message: '找《高等数学》，预算30元，南岸校区' });
  const second = await agent({ action: 'chat', message: '那预算20元，B品及以上', context: first.context });
  assert.deepEqual(second.books.map(b => b._id), ['a']);
  const changed = planRules('帮我找《大学英语》', second.context);
  assert.equal(changed.maxPrice, null);
  assert.equal(changed.campus, '');
});

test('售出、非数值价格、低品相和不同ISBN不会冒充有效结果', () => {
  const results = filterBooks([...books, book('bad', 'NaN')], normalize({ isbn: '9787040396638', condition: 'A' }));
  assert.deepEqual(results.map(b => b._id), ['b']);
  assert.equal(escapeReg('.*(a)'), '\\.\\*\\(a\\)');
});

test('没有库存时只生成草稿，输出不包含数据库私密字段', async () => {
  const service = createAgent({ searchBooks: async () => [book('a', 20, { sellerId: 'private', _openid: 'private', phone: 'private', pickupCode: 'private' })], modelPlan: async () => null });
  const result = await service({ action: 'chat', message: '找《高等数学》' });
  assert.ok(!JSON.stringify(result.books).includes('private'));
  const empty = await service({ action: 'chat', message: '找《不存在的书》预算25元' });
  assert.equal(empty.books.length, 0);
  assert.equal(empty.actions[0].type, 'wanted');
  assert.equal(empty.actions[0].draft.expectPrice, 25);
});

test('估价优先真实同书样本中位数，样本不足走品相系数且承认限制', () => {
  const p = normalize({ title: '高等数学', condition: 'B', originalPrice: 60 });
  const same = [book('1', 10), book('2', 20), book('3', 90), book('4', 200, { title: '别的书' })];
  const advice = priceAdvice(same, p);
  assert.equal(advice.count, 3);
  assert.match(advice.basis, /20.00/);
  const fallback = priceAdvice([same[0]], p);
  assert.equal(fallback.count, 1);
  assert.match(fallback.basis, /样本不足/);
  assert.equal(priceAdvice([], normalize({ title: '书名' })), null);
});

test('估价补充原价时保留任务；草稿不虚构作者、品相或照片', async () => {
  const first = planRules('《高等数学》帮我估价');
  const followup = planRules('原价60元，B品', first);
  assert.equal(followup.skill, 'price-book');
  assert.equal(followup.originalPrice, 60);
  assert.equal(followup.title, '高等数学');
  const result = await agent({ action: 'chat', message: '我想卖《线性代数》' });
  assert.equal(result.actions[0].type, 'publish');
  assert.deepEqual(result.actions[0].draft, { title: '线性代数' });
  assert.match(result.reply, /作者/);
});

test('AI失败自动降级，交易指导不调用数据库或写工具', async () => {
  let searches = 0;
  const service = createAgent({ searchBooks: async () => { searches++; return []; }, modelPlan: async () => { throw new Error('provider'); } });
  const result = await service({ action: 'chat', message: '怎么议价？帮我发给卖家' });
  assert.equal(result.mode, 'rules');
  assert.equal(result.fallback, true);
  assert.equal(searches, 0);
  assert.equal(result.actions[0].type, 'copy');
});

test('模型的计划仅能选择允许的Skill，输入只发书目白名单字段', async () => {
  const keyBefore = process.env.AGENT_API_KEY;
  const modelBefore = process.env.AGENT_MODEL;
  process.env.AGENT_API_KEY = 'test-key'; process.env.AGENT_MODEL = 'test-model';
  try {
    const result = await planModel('找《高等数学》', { _openid: 'private', phone: 'private', keyword: '高等数学' }, '', async (url, key, payload) => {
      assert.ok(!JSON.stringify(payload).includes('private'));
      return { choices: [{ message: { content: JSON.stringify({ skill: 'find-book', keyword: '高等数学', campus: '伪造校区', execute: 'sendMoney' }) } }] };
    });
    assert.equal(result.skill, 'find-book');
    assert.equal(result.campus, '');
    assert.equal(result.execute, undefined);
    await assert.rejects(planModel('转账', {}, '', async () => ({ choices: [{ message: { content: '{"skill":"transfer"}' } }] })), /unknown skill/);
  } finally {
    if (keyBefore === undefined) delete process.env.AGENT_API_KEY; else process.env.AGENT_API_KEY = keyBefore;
    if (modelBefore === undefined) delete process.env.AGENT_MODEL; else process.env.AGENT_MODEL = modelBefore;
  }
});

test('拒绝空输入、超长消息和非聊天操作', async () => {
  for (const event of [{ action: 'publish', message: '卖书' }, { action: 'chat', message: '' }, { action: 'chat', message: '书'.repeat(801) }]) await assert.rejects(agent(event));
});

function loadPage(relative, wx, modules = {}) {
  let definition;
  vm.runInNewContext(fs.readFileSync(path.join(root, relative), 'utf8'), {
    Page: p => { definition = p; }, wx, require: name => {
      if (modules[name]) return modules[name];
      if (name.endsWith('/constants')) return require('../miniprogram/utils/constants');
      if (name.endsWith('/util')) return {};
      if (name.endsWith('/campus')) return { getCampus: () => '', setCampus: () => {}, PICKUP_SPOTS: ['图书馆入口'] };
      if (name.endsWith('/cloud')) return { call: async () => ({}) };
      throw new Error(name);
    }, console, setTimeout,
  });
  definition.data = JSON.parse(JSON.stringify(definition.data));
  definition.setData = patch => Object.assign(definition.data, patch);
  return definition;
}

test('小程序端：点击草稿跳转现有表单，完整带入但不自动发布', () => {
  const drafts = require('../miniprogram/utils/agent-draft');
  let navigation = '';
  const wx = { navigateTo: ({ url }) => { navigation = url; } };
  const page = loadPage('miniprogram/pages/agent/agent.js', wx, { '../../utils/agent-draft': drafts });
  page.data.messages = [{ id: 'a1', actions: [{ type: 'publish', draft: { title: '线性代数', price: 15, author: '同济大学数学系', campus: '茶园校区' } }] }];
  page.onAction({ currentTarget: { dataset: { message: 'a1', index: 0 } } });
  assert.equal(navigation, '/pages/publish/publish?fromAgent=1');
  const publish = loadPage('miniprogram/pages/publish/publish.js', wx, { '../../utils/agent-draft': drafts });
  publish.onLoad({ fromAgent: '1' });
  assert.equal(publish.data.title, '线性代数');
  assert.equal(publish.data.price, '15');
  assert.equal(publish.data.campusIndex, 2);
  assert.equal(publish.data.step, 1);
  assert.equal(publish.data.coverPath, '');
  assert.equal(drafts.takeDraft('publish'), null);
});

test('小程序端：求购草稿进入需求表单，预算品相不丢失', () => {
  const drafts = require('../miniprogram/utils/agent-draft');
  drafts.saveDraft('wanted', { title: '大学英语', expectPrice: 25, condition: 'B' });
  const wanted = loadPage('miniprogram/pages/publish-wanted/publish-wanted.js', { showToast: () => {} }, { '../../utils/agent-draft': drafts });
  wanted.onLoad({ fromAgent: '1' });
  assert.equal(wanted.data.title, '大学英语');
  assert.equal(wanted.data.expectPrice, '25');
  assert.equal(wanted.data.condition, 'B');
  assert.equal(wanted.data.submitting, false);
});

test('云函数入口：微信身份、查询条件和投影生效，客户端身份不被信任', async () => {
  let openid = 'wx-user';
  const seen = {};
  const query = {
    where: condition => { seen.condition = condition; return query; },
    field: fields => { seen.fields = fields; return query; },
    orderBy: (key, direction) => { seen.order = [key, direction]; return query; },
    limit: limit => { seen.limit = limit; return query; },
    get: async () => ({ data: books }),
  };
  const db = {
    collection: name => { assert.equal(name, 'books'); return query; },
    RegExp: ({ regexp }) => ({ regexp }),
    command: { and: list => ({ and: list }), or: list => ({ or: list }), lte: value => ({ lte: value }), in: list => ({ in: list }) },
  };
  const cloud = { init: () => {}, database: () => db, getWXContext: () => ({ OPENID: openid }) };
  const exported = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'cloudfunctions/agent/index.js'), 'utf8'), {
    exports: exported, require: name => name === 'wx-server-sdk' ? cloud : name === './model' ? { planModel: async () => null } : require(path.join(root, 'cloudfunctions/agent', name)),
    console,
  });
  const response = await exported.main({ action: 'chat', message: '找《高等数学》预算30元，南岸校区，B品', OPENID: 'forged' });
  assert.equal(response.code, 0);
  assert.equal(seen.limit, 100);
  const conditions = JSON.stringify(seen.condition);
  assert.ok(conditions.includes('onsale'));
  assert.ok(conditions.includes('lte'));
  assert.ok(conditions.includes('南岸校区'));
  assert.ok(conditions.includes('"S","A","B"'));
  for (const field of ['_openid', 'sellerId', 'phone', 'studentId', 'pickupCode']) assert.equal(seen.fields[field], undefined);
  assert.equal(response.data.books.length, 2);
  for (let i = 1; i < 20; i++) await exported.main({ action: 'chat', message: '怎么交接？' });
  const limited = await exported.main({ action: 'chat', message: '怎么交接？' });
  assert.equal(limited.code, 1);
  assert.match(limited.message, /频繁/);
  openid = '';
  const anonymous = await exported.main({ action: 'chat', message: '怎么交接？', OPENID: 'forged' });
  assert.equal(anonymous.code, 1);
});
