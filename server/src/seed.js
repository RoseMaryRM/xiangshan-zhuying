/**
 * seed.js —— 种子数据脚本
 *
 * 用途：首次运行或想重置演示数据时，初始化数据库并写入：
 *   - 管理员账号（admin / admin123，请上线前修改）
 *   - 演示用户（demo / demo123，含拍摄计划、拍摄记录及随计划写入的地点数据）
 *   - 示例资讯（天象预告 / 摄影技巧 / 公告 三类）
 *
 * 特性：
 *   - 幂等：重复执行不会产生重复数据（按 username / 标题 去重），云端容器每次启动执行也安全
 *   - 安全：密码用 scrypt 哈希存储，不落明文
 *   - 云端兼容：数据库走 db.js 的 createDatabase()，设置了 TURSO_DATABASE_URL 时写入 Turso 云库
 *
 * 用法：
 *   node src/seed.js                              # 写入默认库（data/xiangshan-zhuying.db）
 *   TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... node src/seed.js   # 写入云端 Turso
 *   DB_PATH=:memory: node src/seed.js             # 测试用内存库（进程结束即消失，仅用于验证脚本不报错）
 */
import { createDatabase } from './db.js';
import { hashPassword } from './auth.js';

const db = createDatabase();
await db.ready;

// ------------------------------------------------------------------ 工具函数

/** 已存在则跳过，返回 true 表示本次新建 */
async function ensureUser({ username, password, nickname, role, bio = '', homeCity = '', homeLat = null, homeLon = null }) {
  const exists = await db.get('SELECT id FROM users WHERE username = ?', username);
  if (exists) return false;
  await db.run(
    `INSERT INTO users (username, password_hash, nickname, role, bio, home_city, home_lat, home_lon)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    username,
    hashPassword(password),
    nickname,
    role,
    bio,
    homeCity,
    homeLat,
    homeLon
  );
  return true;
}

async function userIdBy(username) {
  const row = await db.get('SELECT id FROM users WHERE username = ?', username);
  return row ? row.id : null;
}

/** 已存在同名地点则跳过（同一用户 + 名称 + 近似坐标去重） */
async function ensurePlace(userId, { name, latitude, longitude, city = '', address = '', scene = 'general', notes = '', isDefault = 0 }) {
  const exists = await db.get(
    'SELECT id FROM places WHERE user_id = ? AND name = ? AND ABS(latitude - ?) < 0.0001 AND ABS(longitude - ?) < 0.0001',
    userId,
    name,
    latitude,
    longitude
  );
  if (exists) return exists.id;
  const info = await db.run(
    `INSERT INTO places (user_id, name, latitude, longitude, city, address, scene, notes, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    name,
    latitude,
    longitude,
    city,
    address,
    scene,
    notes,
    isDefault
  );
  return Number(info.lastInsertRowid);
}

/** 按标题去重的资讯 */
async function ensureArticle(authorId, { title, summary, coverUrl, content, category, status = 'published' }) {
  const exists = await db.get('SELECT id FROM articles WHERE title = ?', title);
  if (exists) return exists.id;
  const info = await db.run(
    `INSERT INTO articles (title, summary, cover_url, content, category, author_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    title,
    summary,
    coverUrl,
    content,
    category,
    authorId,
    status
  );
  return Number(info.lastInsertRowid);
}

async function ensurePlan(userId, placeId, { title, scene, date, start, end, status, notes }) {
  const exists = await db.get('SELECT id FROM shoot_plans WHERE user_id = ? AND title = ? AND plan_date = ?', userId, title, date);
  if (exists) return exists.id;
  const info = await db.run(
    `INSERT INTO shoot_plans (user_id, place_id, title, scene, plan_date, start_time, end_time, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    placeId,
    title,
    scene,
    date,
    start,
    end,
    status,
    notes
  );
  return Number(info.lastInsertRowid);
}

async function ensureRecord(planId, userId, { content, rating, shotAt }) {
  const exists = await db.get('SELECT id FROM plan_records WHERE plan_id = ?', planId);
  if (exists) return exists.id;
  const info = await db.run(
    `INSERT INTO plan_records (plan_id, user_id, content, media_url, rating, shot_at)
     VALUES (?, ?, ?, '', ?, ?)`,
    planId,
    userId,
    content,
    rating,
    shotAt
  );
  return Number(info.lastInsertRowid);
}

// ------------------------------------------------------------------ 写入种子

// 1) 管理员 + 演示用户
const adminCreated = await ensureUser({
  username: 'admin',
  password: 'admin123',
  nickname: '管理员',
  role: 'admin',
  bio: '向山逐影系统管理员',
});
const demoCreated = await ensureUser({
  username: 'demo',
  password: 'demo123',
  nickname: '追光者',
  role: 'user',
  bio: '摄影爱好者，喜欢星空与日出',
  homeCity: '北京',
  homeLat: 39.9075,
  homeLon: 116.3972,
});

const adminId = await userIdBy('admin');
const demoId = await userIdBy('demo');

// 2) 演示用户的机位 + 计划 + 记录（用相对日期，保证任何时候演示都有“未来”计划）
const today = new Date(Date.now() + 8 * 3600000);
const iso = (offsetDays) => {
  const d = new Date(today.getTime() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const place1 = await ensurePlace(demoId, {
  name: '鬼笑石（香山）',
  latitude: 39.994,
  longitude: 116.176,
  city: '北京',
  address: '香山公园后山',
  scene: 'starry',
  notes: '西侧视野开阔，适合拍银河与城市星轨，需徒步约 40 分钟。',
  isDefault: 1,
});
const place2 = await ensurePlace(demoId, {
  name: '景山公园万春亭',
  latitude: 39.9256,
  longitude: 116.3967,
  city: '北京',
  address: '故宫北侧',
  scene: 'sunset',
  notes: '可俯瞰故宫与城市天际线，日落前 1 小时机位紧张。',
});
const place3 = await ensurePlace(demoId, {
  name: '金山岭长城',
  latitude: 40.677,
  longitude: 117.243,
  city: '承德',
  address: '滦平县',
  scene: 'cloudsea',
  notes: '雨后初晴易出云海，秋冬季最佳。',
});

await ensurePlan(demoId, place1, {
  title: '香山星空银河试拍',
  scene: 'starry',
  date: iso(3),
  start: '21:00',
  end: '23:30',
  status: 'planned',
  notes: '新月前后，避开月光干扰；带广角镜头与三脚架。',
});
await ensurePlan(demoId, place2, {
  title: '景山日落晚霞',
  scene: 'sunset',
  date: iso(1),
  start: '16:00',
  end: '18:30',
  status: 'planned',
  notes: '提前踩点，注意日落方位随季节变化。',
});
const plan3 = await ensurePlan(demoId, place3, {
  title: '金山岭云海（已出片）',
  scene: 'cloudsea',
  date: iso(-7),
  start: '05:00',
  end: '09:00',
  status: 'completed',
  notes: '雨后转晴，云海如期出现。',
});

await ensureRecord(plan3, demoId, {
  content: '清晨云海从长城脚下翻涌上来，日出方向正好，用 70-200 长焦拍到了层次。',
  rating: 5,
  shotAt: `${iso(-7)} 06:30`,
});

// 3) 示例资讯（覆盖三类，供“发现”页演示）
await ensureArticle(adminId, {
  title: '12 月双子座流星雨观测指南',
  summary: '双子座流星雨极大值临近，附拍摄参数与观测建议。',
  coverUrl: '',
  content:
    '双子座流星雨是每年最稳定的流星雨之一。观测建议：选择远离城市光害的暗夜环境，提前 30 分钟适应暗适应；拍摄时用广角大光圈镜头、ISO 3200~6400、单张曝光 10~20 秒，开启间隔拍摄。天气与月相条件可在「天时」页查看星空指数。',
  category: 'celestial',
});
await ensureArticle(adminId, {
  title: '风光摄影黄金时刻与蓝调时刻怎么算',
  summary: '学会看日出日落与晨昏蒙影时间，不再错过最佳光线。',
  coverUrl: '',
  content:
    '黄金时刻指日出后、日落前太阳高度较低、光线柔和偏暖的时段；蓝调时刻是日落后、日出前天空呈深蓝色的短暂窗口。本应用会在每个拍摄地点按当地经纬度计算日出日落、民用/航海/天文晨昏时刻，并结合云量与能见度给出朝霞、晚霞指数，帮助判断当天是否值得出门。',
  category: 'tips',
});
await ensureArticle(adminId, {
  title: '超级月亮观赏与拍摄提醒',
  summary: '本轮满月接近近地点，视直径更大、更亮。',
  coverUrl: '',
  content:
    '满月与近地点接近时会出现“超级月亮”，比普通满月更亮。拍月亮建议使用长焦镜头、手动对焦、低 ISO，避免过曝；配合地景可用二次曝光或前景剪影。请在「月相」页查看月出月落时刻，提前规划机位。',
  category: 'celestial',
});
await ensureArticle(adminId, {
  title: '关于第三方数据源的说明（公告）',
  summary: '天气、天文与云图数据的来源与使用须知。',
  coverUrl: '',
  content:
    '本应用天气数据来自 Open-Meteo，天文历算基于 astronomy-engine，云图来自 NASA GIBS 与中央气象台公开产品，均用于学习与摄影辅助。指数与推荐窗口为参考信息，不构成出行承诺，请以实际天气为准。',
  category: 'notice',
});

// ------------------------------------------------------------------ 汇总输出

const count = async (sql) => (await db.get(sql)).n;
const counts = {
  users: await count('SELECT COUNT(*) AS n FROM users'),
  places: await count('SELECT COUNT(*) AS n FROM places'),
  plans: await count('SELECT COUNT(*) AS n FROM shoot_plans'),
  records: await count('SELECT COUNT(*) AS n FROM plan_records'),
  articles: await count('SELECT COUNT(*) AS n FROM articles'),
};

console.log('种子数据写入完成：');
console.log(`  用户 ${counts.users}（管理员${adminCreated ? '已创建' : '已存在'}，演示用户${demoCreated ? '已创建' : '已存在'}）`);
console.log(`  计划地点 ${counts.places} · 拍摄计划 ${counts.plans} · 拍摄记录 ${counts.records}`);
console.log(`  资讯 ${counts.articles} 篇`);
console.log('');
console.log('  默认账号（请上线前修改密码）：');
console.log('    管理员  admin / admin123');
console.log('    演示    demo / demo123');

await db.close();
