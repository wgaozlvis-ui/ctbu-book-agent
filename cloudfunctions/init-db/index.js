// cloudfunctions/init-db/index.js - 数据库初始化
// 部署后在小程序端或云开发控制台运行一次
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

// 需要的集合（已存在则跳过）
const COLLECTIONS = ['users', 'books', 'orders', 'chats', 'messages', 'wanteds', 'reviews', 'notifications', 'ledger'];

exports.main = async () => {
  const results = { created: [], existed: [], indexes: [] };

  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name);
      results.created.push(name);
    } catch (e) {
      // -501001: 集合已存在
      results.existed.push(name);
    }
  }

  // 创建索引（容错执行；部分索引需在控制台手动创建）
  const indexTasks = [
    { coll: 'books', name: 'status_created', keys: { status: 1, createdAt: -1 } },
    { coll: 'books', name: 'seller', keys: { sellerId: 1, status: 1 } },
    { coll: 'orders', name: 'buyer', keys: { buyerId: 1, createdAt: -1 } },
    { coll: 'orders', name: 'seller', keys: { sellerId: 1, createdAt: -1 } },
    { coll: 'messages', name: 'chat_time', keys: { chatId: 1, createdAt: 1 } },
    { coll: 'chats', name: 'participants', keys: { participants: 1, lastTime: -1 } },
    { coll: 'wanteds', name: 'status_created', keys: { status: 1, createdAt: -1 } },
    { coll: 'notifications', name: 'user_read', keys: { userId: 1, createdAt: -1 } },
  ];

  for (const t of indexTasks) {
    try {
      const idx = db.collection(t.coll);
      if (idx.createIndex) {
        await idx.createIndex({ name: t.name, unique: false, keys: t.keys });
        results.indexes.push(`${t.coll}.${t.name} ✓`);
      }
    } catch (e) {
      results.indexes.push(`${t.coll}.${t.name} 需在控制台手动创建`);
    }
  }

  return { code: 0, data: results };
};
