const { normalize, planRules, termsFor, filterBooks, priceAdvice, listingDraft } = require('./engine');

// Dependencies are injected so acceptance tests use the same orchestration as CloudBase.
function createAgent({ searchBooks, modelPlan }) {
  return async function chat(event) {
    if (!event || event.action !== 'chat') throw new Error('不支持的助手操作');
    if (typeof event.message !== 'string' || !event.message.trim() || event.message.length > 800) {
      throw new Error('请输入1—800字的找书或卖书需求');
    }
    const message = event.message.trim();
    const previous = normalize(event.context);
    let plan = planRules(message, previous, event.skill);
    let mode = 'rules';
    let fallback = false;
    try {
      const model = await modelPlan(message, previous, event.skill);
      if (model) { plan = normalize(model); mode = 'model'; }
    } catch (_) { fallback = true; }
    // A campus chosen by the student is a default, while explicit text takes priority.
    if (!plan.campus && !/全部校区|不限校区/.test(message)) plan.campus = normalize(event.preferences).campus;
    const result = { skill: plan.skill, mode, fallback, context: plan, books: [], actions: [] };
    switch (plan.skill) {
      case 'find-book': {
        if (!termsFor(plan).length) { result.reply = '想找哪本书？告诉我书名、课程名或ISBN，也可以加上预算和校区。'; break; }
        const candidates = await searchBooks(plan);
        result.books = filterBooks(candidates, plan).slice(0, 6).map(publicBook);
        const constraints = [plan.maxPrice ? `预算≤¥${plan.maxPrice}` : '', plan.campus, plan.edition, plan.pickupOnly ? '支持当面自取' : '', plan.condition ? `${plan.condition}品及以上` : ''].filter(Boolean).join('，');
        result.reply = result.books.length
          ? `找到${result.books.length}本符合条件的在架书${constraints ? `（${constraints}）` : ''}，按价格排序。点开后请核对版本、ISBN和实物品相。每次最多展示6本，检索范围为匹配条件下最近100条。`
          : `暂未检索到符合条件的《${plan.keyword || plan.isbn}》${constraints ? `（${constraints}）` : ''}。可以调整预算/校区，或生成求购草稿。`;
        if (!result.books.length) result.actions.push({ type: 'wanted', label: '填写求购需求', draft: wantedDraft(plan) });
        break;
      }
      case 'price-book': {
        const candidates = termsFor(plan).length ? await searchBooks({ ...plan, maxPrice: null, condition: '', campus: '' }) : [];
        const advice = priceAdvice(candidates, plan);
        result.reply = advice ? `参考范围：¥${advice.low}—${advice.high}。\n${advice.basis}\n样本量：${advice.count}本在架书（各校区检索）；价格由买卖双方自主决定。` : '请补充书名或ISBN、原价和品相，例如：“《高等数学》原价60元，B品，帮我估价”。品相可选S/A/B/C。';
        result.priceAdvice = advice;
        break;
      }
      case 'publish-book': {
        const listing = listingDraft(plan);
        const labels = { title: '书名', author: '作者', originalPrice: '原价', condition: '品相', price: '售价' };
        result.reply = `已整理卖书草稿${plan.title ? `《${plan.title}》` : ''}。${listing.missing.length ? `还需补充：${listing.missing.map(k => labels[k]).join('、')}。` : ''}\n进入发布页核对版本、瑕疵和价格，并上传至少3张实物照片后提交。`;
        result.actions.push({ type: 'publish', label: '检查并填写发布表单', draft: listing.draft });
        break;
      }
      case 'wanted-book': {
        result.reply = `已整理求购草稿${plan.title ? `《${plan.title}》` : ''}。进入需求表单确认后发布，有效期30天。`;
        result.actions.push({ type: 'wanted', label: '检查并填写求购表单', draft: wantedDraft(plan) });
        break;
      }
      case 'trade-guide': {
        result.reply = /议价|砍价|沟通/.test(message)
          ? '可以复制这段话，在书籍详情中联系卖家：\n“你好，这本书还在吗？请问ISBN、版本和笔记情况如何？如果品相合适，价格能再商量一下吗？我可以在校内公共地点当面验书交接。”\n请按实际情况修改，具体价格需双方同意。'
          : `工商同学交接清单：\n1. 对照老师的教材要求核对书名、ISBN、版次与上下册；同课程名不代表同版本。\n2. 问清笔记、水渍、缺页、答案与学习码是否可用，实物照片至少看封面、版权页和内页。\n3. 在站内聊好价格，再约${plan.campus || '双方方便的校区'}图书馆入口、教学楼公共大厅等公共区域；具体开放地点以双方确认为准。\n4. 填写日期、时间和取书点，当面验书、双方自行结清后确认交接。\n工具免费，不收取交易佣金。勿提供验证码、校园账号或密码。`;
        if (/议价|砍价|沟通/.test(message)) result.actions.push({ type: 'copy', label: '复制沟通话术', text: '你好，这本书还在吗？请问ISBN、版本和笔记情况如何？如果品相合适，价格能再商量一下吗？我可以在校内公共地点当面验书交接。' });
        break;
      }
    }
    return result;
  };
}

function wantedDraft(plan) {
  return { title: plan.title || plan.keyword || '', isbn: plan.isbn, edition: plan.edition, campus: plan.campus,
    expectPrice: plan.maxPrice && plan.maxPrice <= 200 ? plan.maxPrice : '', condition: plan.condition };
}
function publicBook(b) {
  return { _id: b._id, title: b.title, author: b.author || '', price: Number(b.price), condition: b.condition,
    campus: b.campus || '', edition: b.edition || '', isbn: b.isbn || '' };
}
module.exports = { createAgent, publicBook };
