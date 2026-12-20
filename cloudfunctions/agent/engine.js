// Pure business rules shared by the cloud function and local acceptance tests.
const SKILLS = ['find-book', 'price-book', 'publish-book', 'wanted-book', 'trade-guide'];
const CAMPUSES = ['南岸校区', '兰花湖片区', '茶园校区'];
const RATES = { S: 0.45, A: 0.35, B: 0.25, C: 0.15 };
const text = (v, n = 100) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const amount = (v) => v !== '' && v !== null && Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 10000 ? Math.round(Number(v) * 100) / 100 : null;
const escapeReg = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function normalize(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
  return {
    skill: SKILLS.includes(raw.skill) ? raw.skill : 'find-book',
    keyword: text(raw.keyword, 60),
    isbn: text(raw.isbn, 20).replace(/[^0-9Xx]/g, ''),
    maxPrice: amount(raw.maxPrice),
    originalPrice: amount(raw.originalPrice),
    price: amount(raw.price),
    condition: 'SABC'.includes(raw.condition) && text(raw.condition).length === 1 ? raw.condition : '',
    campus: CAMPUSES.includes(raw.campus) ? raw.campus : '',
    pickupOnly: raw.pickupOnly === true,
    title: text(raw.title, 60), author: text(raw.author, 60), edition: text(raw.edition, 40),
  };
}

function planRules(message, context = {}, hint = '') {
  let skill = 'find-book';
  if (/怎么交易|交接|议价|砍价|沟通|防骗|交易流程|核对版本/.test(message)) skill = 'trade-guide';
  else if (/估价|定价|值多少钱|卖多少钱|参考价/.test(message)) skill = 'price-book';
  else if (/求购|求书|发布需求/.test(message)) skill = 'wanted-book';
  else if (/卖书|卖一本|想卖|出售|发布|帮我卖/.test(message)) skill = 'publish-book';
  else if (SKILLS.includes(hint)) skill = hint;
  const prior = normalize(context);
  const quoted = message.match(/《([^》]+)》|「([^」]+)」/);
  const named = message.match(/(?:书名|教材名称)[:：\s]+([^，,。；;\n]+)/);
  let keyword = quoted ? (quoted[1] || quoted[2]) : named ? named[1] : '';
  const isRefinement = /^(那|再|只要|换成|预算|不超过|最多|原价|定价|作者|品相|便宜|同校|全部校区|不限|支持自取|自取|南岸|茶园|兰花湖|[SABC]品|[一二三四五六七八九十\d]成新)/i.test(message);
  if (isRefinement && skill === 'find-book' && !hint && prior.skill !== 'find-book') skill = prior.skill;
  if (!keyword && isRefinement && prior.keyword) keyword = prior.keyword;
  if (!keyword) {
    keyword = message
      .replace(/(?:预算|不超过|最多|原价|定价|售价|卖价|价格)\s*[:：]?\s*[¥￥]?\s*\d+(?:\.\d+)?\s*(?:元|块)?\s*(?:以内|以下|内)?/g, '')
      .replace(/\d+(?:\.\d+)?\s*(?:元|块)?\s*(?:以内|以下|内)/g, '')
      .replace(/(?:全部校区|不限校区|不限预算|预算不限|不限品相|品相不限|不限版本|版本不限|(?:只要|支持|仅)?(?:当面)?自取|第[一二三四五六七八九十\d]+版|南岸校区|南岸|茶园校区|茶园|兰花湖片区|兰花湖|[SABC]品(?:及以上)?|[七八九十789]成新)/gi, '')
      .replace(/^(?:你好[，,！!]?|请|帮我|我想|我要|我|想|找一下|找一本|找|买一本|买|求购|求书|卖一本|卖书|卖|出售|发布需求|发布|给我|看看|有没有|需要)+/, '')
      .replace(/(?:的二手书|二手教材|二手书|多少钱|估价|定价|参考价|怎么卖|估个价|谢谢|[，,。！？!?])/g, ' ')
      .trim().replace(/^的/, '').trim();
  }
  const isbnMatch = message.replace(/-/g, '').match(/\b(?:97[89]\d{10}|\d{9}[0-9Xx])\b/);
  if (isbnMatch) keyword = '';
  const max = message.match(/(?:预算|不超过|最多)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/) || message.match(/(\d+(?:\.\d+)?)\s*(?:元|块)?\s*(?:以内|以下|内)/);
  const original = message.match(/(?:原价|定价)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/);
  const price = message.match(/(?:售价|卖价)\s*[:：]?\s*[¥￥]?\s*(\d+(?:\.\d+)?)/);
  const cond = message.match(/([SABC])\s*品/i);
  const chineseCond = message.match(/([七八九十789])成新/);
  const condition = cond ? cond[1].toUpperCase() : chineseCond ? ({ 七: 'C', 八: 'B', 九: 'A', 十: 'S', '7': 'C', '8': 'B', '9': 'A' })[chineseCond[1]] : '';
  const campus = CAMPUSES.find(c => message.includes(c.slice(0, -2))) || (message.includes('兰花湖') ? '兰花湖片区' : '');
  const author = message.match(/作者\s*[:：]\s*([^，,。；;\n]+)/);
  const edition = message.match(/第[一二三四五六七八九十\d]+版/);
  const carry = isRefinement ? prior : {};
  return normalize({ ...carry, skill, keyword, title: quoted ? quoted[1] || quoted[2] : named ? named[1] : keyword,
    isbn: isbnMatch ? isbnMatch[0] : carry.isbn,
    maxPrice: /不限预算|预算不限/.test(message) ? null : max ? max[1] : carry.maxPrice, originalPrice: original ? original[1] : carry.originalPrice,
    price: price ? price[1] : carry.price, condition: /不限品相|品相不限/.test(message) ? '' : condition || carry.condition,
    campus: /全部校区|不限校区/.test(message) ? '' : campus || carry.campus, author: author ? author[1] : carry.author,
    edition: /不限版本|版本不限/.test(message) ? '' : edition ? edition[0] : carry.edition,
    pickupOnly: /不限交接|不限配送/.test(message) ? false : /自取/.test(message) ? true : carry.pickupOnly,
  });
}

function termsFor(plan) {
  const s = plan.isbn || plan.keyword || plan.title;
  if (!s) return [];
  const aliases = { '高数': '高等数学', '线代': '线性代数', '大英': '大学英语', '概率论': '概率论与数理统计' };
  return [...new Set([s, aliases[s]].filter(Boolean))];
}

function filterBooks(books, plan) {
  const terms = termsFor(plan);
  return books.filter(b => b.status === 'onsale' && Number.isFinite(Number(b.price)) && Number(b.price) > 0)
    .filter(b => !plan.isbn || b.isbn === plan.isbn)
    .filter(b => !terms.length || terms.some(t => [b.title, b.author, b.isbn, ...(b.courses || []).map(c => c.courseName)].some(v => String(v || '').toLowerCase().includes(t.toLowerCase()))))
    .filter(b => !plan.maxPrice || Number(b.price) <= plan.maxPrice)
    .filter(b => !plan.condition || (typeof b.condition === 'string' && b.condition.length === 1 && 'SABC'.includes(b.condition) && 'SABC'.indexOf(b.condition) <= 'SABC'.indexOf(plan.condition)))
    .filter(b => !plan.campus || b.campus === plan.campus)
    .filter(b => !plan.edition || b.edition === plan.edition)
    .filter(b => !plan.pickupOnly || !!(b.delivery && b.delivery.pickup))
    .sort((a, b) => Number(a.price) - Number(b.price));
}

function priceAdvice(books, plan) {
  // Only exact ISBN or exact title and condition count as comparables.
  const comparable = books.filter(b => b.status === 'onsale' && amount(b.price) &&
    (plan.isbn ? b.isbn === plan.isbn : plan.title && b.title === plan.title) &&
    (!plan.condition || b.condition === plan.condition) && (!plan.edition || b.edition === plan.edition));
  const prices = comparable.map(b => Number(b.price)).sort((a, b) => a - b);
  if (prices.length >= 3) {
    const mid = Math.floor(prices.length / 2);
    const median = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
    return { low: Math.max(1, Math.min(200, Math.round(median * 0.85))), high: Math.max(1, Math.min(200, Math.ceil(median * 1.1))), count: prices.length,
      basis: `同ISBN/同书名${plan.condition ? '同品相' : ''}的在架标价中位数 ¥${median.toFixed(2)}；不是成交价，版本仍需核对。` };
  }
  if (plan.originalPrice && plan.condition) {
    const base = plan.originalPrice * RATES[plan.condition];
    return { low: Math.max(1, Math.min(200, Math.round(base * 0.85))), high: Math.max(1, Math.min(200, Math.ceil(base * 1.15))), count: prices.length,
      basis: `同类样本不足3本，按原价 × ${RATES[plan.condition]} 的项目品相系数估算；未包含缺页、水渍和配件折损。` };
  }
  return null;
}

function listingDraft(plan) {
  const draft = {};
  for (const key of ['title', 'author', 'edition', 'isbn', 'condition', 'originalPrice', 'price', 'campus']) {
    if (plan[key]) draft[key] = plan[key];
  }
  const required = ['title', 'author', 'originalPrice', 'condition', 'price'];
  return { draft, missing: required.filter(k => !draft[k]), needsPhotos: true };
}

module.exports = { SKILLS, CAMPUSES, normalize, planRules, termsFor, filterBooks, priceAdvice, listingDraft, escapeReg };
