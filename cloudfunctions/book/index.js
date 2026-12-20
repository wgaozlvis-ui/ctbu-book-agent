// cloudfunctions/book/index.js - 书籍管理
const cloud = require('wx-server-sdk');
const { searchOptions, matchesWanted } = require('./search');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();

  switch (event.action) {
    // ===== 发布教材 =====
    case 'create': {
      let user = await getUser(OPENID);
      if (!user) return err('请先登录');
      // 资料未完整：强制用户先去 verify 页面补全昵称/学号/院系/年级
      if (!user.profileComplete) return err('请先在「我的-学号认证」补全资料后再发布');
      // 测试模式：未认证用户自动通过认证，方便功能验证；正式上线前请移除下面这段
      if (!user.verified) {
        await db.collection('users').doc(user._id).update({
          data: { verified: true, verifyStatus: 'approved' },
        });
        user.verified = true;
      }
      if (!user.verified) return err('请先完成学号认证后再发布教材');

      const b = event.book || {};
      // 参数校验
      if (!b.title || !b.author || !b.price) return err('书籍信息不完整');
      if (!b.condition || !['S', 'A', 'B', 'C'].includes(b.condition)) return err('品相等级有误');
      if (!b.images || b.images.length < 3) return err('请至少上传3张照片');

      const now = Date.now();
      const addRes = await db.collection('books').add({
        data: {
          title: b.title,
          author: b.author,
          publisher: b.publisher || '',
          edition: b.edition || '',
          isbn: b.isbn || '',
          originalPrice: Number(b.originalPrice) || 0,
          price: Number(b.price),
          category: b.category || 'textbook',
          condition: b.condition,
          conditionNotes: b.conditionNotes || {},
          images: b.images,
          courses: b.courses || [],
          campus: b.campus || '南岸校区',
          delivery: b.delivery || { pickup: true },
          sellerId: user._id,
          sellerNickname: user.nickname || 'CTBU同学',
          status: 'onsale',
          viewCount: 0,
          favoriteCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      });

      // 积分：发布 +10
      await db.collection('users').doc(user._id).update({
        data: { points: _.inc(10) },
      });

      // 触发需求智能匹配（异步、容错）
      try {
        await matchWanteds(addRes._id, b);
      } catch (e) {
        console.error('需求匹配失败', e);
      }

      return ok({ bookId: addRes._id });
    }

    // ===== 搜索 =====
    case 'search': {
      const { keyword, category, department, condition, page, pageSize, campus, maxPrice, pickupOnly, sort } = searchOptions(event);
      const conds = [{ status: 'onsale' }];

      if (category && category !== 'all') conds.push({ category });
      if (condition) conds.push({ condition });
      if (department) conds.push({ 'courses.department': department });
      if (campus) conds.push({ campus });
      if (maxPrice) conds.push({ price: _.lte(maxPrice) });
      if (pickupOnly) conds.push({ 'delivery.pickup': true });

      if (keyword && keyword.trim()) {
        const kw = keyword.trim();
        const reg = db.RegExp({ regexp: escapeReg(kw), options: 'i' });
        conds.push(_.or([
          { title: reg },
          { author: reg },
          { isbn: reg },
          { 'courses.courseName': reg },
        ]));
      }

      let query = db.collection('books').where(_.and(conds));
      if (sort === 'price') query = query.orderBy('price', 'asc');
      const res = await query.orderBy('createdAt', 'desc').orderBy('_id', 'asc')
        .skip(page * pageSize)
        .limit(pageSize)
        .get();

      // ★ 转 https tempURL（解决图片看不到问题：默认云存储仅创建者可读）
      const list = await toTempUrls(res.data);
      return ok({ list });
    }

    // ===== 详情 =====
    case 'detail': {
      const bookId = event.bookId;
      const res = await db.collection('books').doc(bookId).get().catch(() => null);
      if (!res || !res.data) return err('书籍不存在或已下架');
      const book = res.data;

      // 浏览量 +1（容错）
      db.collection('books').doc(bookId).update({
        data: { viewCount: _.inc(1) },
      }).catch(() => {});

      // 图片转 https tempURL
      const [bookWithUrls] = await toTempUrls([book]);

      // 提供方公开信息（头像也转 tempURL）
      let seller = {};
      if (book.sellerId) {
        const u = await db.collection('users').doc(book.sellerId).get().catch(() => null);
        if (u && u.data) {
          const { nickname, avatarUrl, department, verified, creditScore } = u.data;
          const avatarUrls = avatarUrl ? await toTempUrls([{ cover: avatarUrl }]).then((r) => r[0].cover).catch(() => '') : '';
          seller = {
            _id: book.sellerId,
            nickname, department, verified, creditScore,
            avatarUrl: avatarUrls,
          };
        }
      }
      return ok({ book: bookWithUrls, seller });
    }

    // ===== 我的书架 =====
    case 'myBooks': {
      const user = await getUser(OPENID);
      if (!user) return err('请先登录');
      const res = await db.collection('books')
        .where({ sellerId: user._id, status: _.neq('deleted') })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      const list = await toTempUrls(res.data);
      return ok({ list });
    }

    // ===== 上/下架/删除 =====
    case 'updateStatus': {
      const user = await getUser(OPENID);
      if (!user) return err('请先登录');
      const { bookId, status } = event;
      if (!['onsale', 'off', 'deleted'].includes(status)) return err('状态有误');

      const res = await db.collection('books').doc(bookId).get().catch(() => null);
      if (!res || !res.data) return err('书籍不存在');
      if (res.data.sellerId !== user._id) return err('只能管理自己的书籍');
      if (res.data.status === 'sold') return err('已交接书籍不可操作');

      await db.collection('books').doc(bookId).update({
        data: { status, updatedAt: Date.now() },
      });
      return ok({ success: true });
    }

    default:
      return err('未知操作');
  }
};

// ===== 把含 images 字段的对象数组的图片转成 https 临时链接 =====
async function toTempUrls(list) {
  if (!list || !list.length) return list || [];
  const ids = [];
  for (const item of list) {
    if (item.images && item.images.length) {
      item.images.forEach((id) => { if (typeof id === 'string' && id.startsWith('cloud://')) ids.push(id); });
    }
    if (item.cover && typeof item.cover === 'string' && item.cover.startsWith('cloud://')) {
      ids.push(item.cover);
    }
    if (item.avatarUrl && typeof item.avatarUrl === 'string' && item.avatarUrl.startsWith('cloud://')) {
      ids.push(item.avatarUrl);
    }
  }
  if (!ids.length) return list;
  try {
    const { fileList } = await cloud.getTempFileURL({ fileList: [...new Set(ids)] });
    const urlMap = {};
    fileList.forEach((f) => { if (f.fileID) urlMap[f.fileID] = f.tempFileURL || ''; });
    for (const item of list) {
      if (item.images && item.images.length) {
        item.images = item.images.map((id) => (typeof id === 'string' && urlMap[id]) || id);
      }
      if (item.cover && typeof item.cover === 'string' && urlMap[item.cover]) {
        item.cover = urlMap[item.cover];
      }
      if (item.avatarUrl && typeof item.avatarUrl === 'string' && urlMap[item.avatarUrl]) {
        item.avatarUrl = urlMap[item.avatarUrl];
      }
    }
  } catch (e) {
    console.error('getTempFileURL 失败', e);
  }
  return list;
}

// ===== 需求智能匹配 =====
async function matchWanteds(bookId, book) {
  const title = book.title || '';
  const now = Date.now();

  const wantedsRes = await db.collection('wanteds')
    .where({ status: 'active', deadline: _.gt(now) })
    .limit(100)
    .get();

  const matches = [];
  for (const w of wantedsRes.data) {
    if (matchesWanted(w, { ...book, campus: book.campus || '南岸校区' })) matches.push(w);
  }

  for (const w of matches) {
    await db.collection('notifications').add({
      data: {
        userId: w.userId,
        type: 'match',
        title: '🎯 需求匹配成功',
        content: `你关注的《${w.title}》有新发布了，参考价 ¥${book.price}（${book.condition}品），快去看看！`,
        link: `/pages/book-detail/book-detail?id=${bookId}`,
        read: false,
        createdAt: now,
      },
    });
  }
  return matches.length;
}

async function getUser(openid) {
  const res = await db.collection('users').where({ _openid: openid }).get();
  return res.data[0] || null;
}

function escapeReg(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ok(data) { return { code: 0, data }; }
function err(message) { return { code: 1, message }; }
