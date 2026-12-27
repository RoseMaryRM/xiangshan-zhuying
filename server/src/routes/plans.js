/**
 * routes/plans.js —— 拍摄计划与拍摄记录（核心业务）
 * 思路：
 *  - 计划状态机：draft 草稿 → planned 待拍摄 → completed 已完成 / canceled 已取消，非法流转返回 400；
 *  - 新建计划必须关联一个地点：可传 place_id，也可传 place 对象（按「名称 + 近似坐标」复用或自动新建）；
 *  - 添加拍摄记录后自动把所属计划置为 completed，形成「计划 → 拍摄 → 记录」业务闭环；
 *  - 所有查询都带 user_id 条件，保证跨用户数据隔离；
 *  - 数据库统一走异步适配器（await db.get/all/run），本地 SQLite 与云端 Turso 共用同一套代码。
 */
import express from 'express';
import { authRequired } from '../auth.js';
import {
  ApiError,
  requireString,
  optionalString,
  requireNumber,
  requireEnum,
  requireInt,
  requireDate,
  requireTime,
  parsePaging,
} from '../utils/validate.js';
import { SCENES, PLAN_STATUSES, PLAN_STATUS_LABELS, PLAN_TRANSITIONS } from '../utils/constants.js';
import { getWeather } from '../services/weather.js';

const router = express.Router();
router.use(authRequired);

// 作品图以 dataURL 存入 plan_records.media_url（与头像一致，上限放开到 8MB 字符）
const MAX_IMAGE_DATA_URL_LENGTH = 8 * 1024 * 1024;

const PLAN_SELECT = `
  SELECT sp.*, p.name AS place_name, p.latitude AS place_lat, p.longitude AS place_lon,
         p.city AS place_city, p.address AS place_address, p.scene AS place_scene,
         (SELECT COUNT(*) FROM plan_records r WHERE r.plan_id = sp.id) AS records_count
  FROM shoot_plans sp JOIN places p ON p.id = sp.place_id`;

function serializePlan(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    place_id: row.place_id,
    title: row.title,
    scene: row.scene,
    plan_date: row.plan_date,
    start_time: row.start_time,
    end_time: row.end_time,
    status: row.status,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
    records_count: row.records_count ?? 0,
    place: {
      id: row.place_id,
      name: row.place_name,
      latitude: row.place_lat,
      longitude: row.place_lon,
      city: row.place_city,
      address: row.place_address,
      scene: row.place_scene,
    },
  };
}

async function getOwnedPlan(db, userId, id) {
  const row = await db.get(`${PLAN_SELECT} WHERE sp.id = ? AND sp.user_id = ?`, id, userId);
  if (!row) throw new ApiError('拍摄计划不存在或无权访问', 404, 'NOT_FOUND');
  return row;
}

/** 解析并校验计划字段（partial 用于 PUT） */
function parsePlanFields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.title !== undefined) out.title = requireString(body.title, '计划标题', { max: 40 });
  if (!partial || body.scene !== undefined) out.scene = requireEnum(body.scene, '拍摄题材', SCENES, { def: 'general' });
  if (!partial || body.plan_date !== undefined) out.plan_date = requireDate(body.plan_date, '拍摄日期');
  if (!partial || body.start_time !== undefined) out.start_time = requireTime(body.start_time, '开始时间');
  if (!partial || body.end_time !== undefined) out.end_time = requireTime(body.end_time, '结束时间');
  if (body.notes !== undefined) out.notes = optionalString(body.notes, '备注', { max: 500 });
  if (!partial || body.status !== undefined) {
    if (body.status !== undefined) out.status = requireEnum(body.status, '状态', PLAN_STATUSES);
  }
  return out;
}

function assertTimeRange(start, end) {
  if (end <= start) throw new ApiError('结束时间必须晚于开始时间（不支持跨天，跨夜拍摄请拆分为两个计划或把结束时间设为 23:59）');
}

/**
 * 解析地点：优先 place_id；否则由 place 对象按“坐标 + 名称”复用或新建机位。
 * 这样 shoot_plans 只需保存 place_id，避免在计划表里冗余坐标（满足 3NF）。
 */
async function resolvePlaceId(db, userId, body) {
  if (body.place_id !== undefined && body.place_id !== null && body.place_id !== '') {
    const placeId = requireInt(body.place_id, '机位 ID');
    const row = await db.get('SELECT id FROM places WHERE id = ? AND user_id = ?', placeId, userId);
    if (!row) throw new ApiError('所选机位不存在', 404, 'PLACE_NOT_FOUND');
    return placeId;
  }
  const p = body.place;
  if (!p || typeof p !== 'object') throw new ApiError('请选择机位（place_id），或提供地点信息（place）');
  const name = requireString(p.name, '地点名称', { max: 40 });
  const latitude = requireNumber(p.latitude, '纬度', { min: -90, max: 90 });
  const longitude = requireNumber(p.longitude, '经度', { min: -180, max: 180 });
  const city = optionalString(p.city, '城市', { max: 40 });
  const address = optionalString(p.address, '地址', { max: 120 });
  const scene = requireEnum(p.scene, '题材', SCENES, { def: 'general' });

  const existing = await db.get(
    'SELECT id FROM places WHERE user_id = ? AND name = ? AND ABS(latitude - ?) < 0.001 AND ABS(longitude - ?) < 0.001',
    userId,
    name,
    latitude,
    longitude
  );
  if (existing) return existing.id;

  const hasAny = (await db.get('SELECT COUNT(*) AS n FROM places WHERE user_id = ?', userId)).n > 0;
  const info = await db.run(
    `INSERT INTO places (user_id, name, latitude, longitude, city, address, scene, notes, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)`,
    userId,
    name,
    latitude,
    longitude,
    city,
    address,
    scene,
    hasAny ? 0 : 1
  );
  return Number(info.lastInsertRowid);
}

function assertTransition(from, to) {
  if (from === to) return;
  if (!PLAN_STATUSES.includes(to)) throw new ApiError('状态不合法');
  const allowed = PLAN_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new ApiError(
      `计划当前为「${PLAN_STATUS_LABELS[from]}」，不能直接变为「${PLAN_STATUS_LABELS[to]}」`,
      400,
      'INVALID_TRANSITION'
    );
  }
}

// ------------------------------------------------------------------ 计划 CRUD

/** GET /api/plans?status=&scene=&from=&to=&q=&limit=&offset=  我的拍摄计划列表 */
router.get('/', async (req, res) => {
  const db = req.app.locals.db;
  const { limit, offset } = parsePaging(req.query, { defaultLimit: 50, maxLimit: 100 });
  const where = ['sp.user_id = ?'];
  const params = [req.user.id];
  if (req.query.status) {
    where.push('sp.status = ?');
    params.push(requireEnum(req.query.status, '状态', PLAN_STATUSES));
  }
  if (req.query.scene) {
    where.push('sp.scene = ?');
    params.push(requireEnum(req.query.scene, '题材', SCENES));
  }
  if (req.query.from) {
    where.push('sp.plan_date >= ?');
    params.push(requireDate(req.query.from, '起始日期'));
  }
  if (req.query.to) {
    where.push('sp.plan_date <= ?');
    params.push(requireDate(req.query.to, '结束日期'));
  }
  if (req.query.q) {
    where.push('(sp.title LIKE ? OR p.name LIKE ?)');
    const like = `%${String(req.query.q).slice(0, 30)}%`;
    params.push(like, like);
  }
  const whereSql = where.join(' AND ');
  const total = (
    await db.get(`SELECT COUNT(*) AS n FROM shoot_plans sp JOIN places p ON p.id = sp.place_id WHERE ${whereSql}`, ...params)
  ).n;
  const items = (
    await db.all(
      `${PLAN_SELECT} WHERE ${whereSql}
       ORDER BY CASE WHEN sp.status IN ('completed', 'canceled') THEN 1 ELSE 0 END,
                CASE WHEN sp.plan_date >= date('now', 'localtime') THEN 0 ELSE 1 END,
                sp.plan_date ASC, sp.start_time ASC, sp.id DESC LIMIT ? OFFSET ?`,
      ...params,
      limit,
      offset
    )
  ).map(serializePlan);

  const counts = { draft: 0, planned: 0, completed: 0, canceled: 0 };
  const countRows = await db.all('SELECT status, COUNT(*) AS n FROM shoot_plans WHERE user_id = ? GROUP BY status', req.user.id);
  countRows.forEach((r) => {
    counts[r.status] = r.n;
  });
  res.json({ items, total, limit, offset, counts });
});

/** POST /api/plans  新建拍摄计划 */
router.post('/', async (req, res) => {
  const db = req.app.locals.db;
  const body = req.body || {};
  const f = parsePlanFields(body);
  assertTimeRange(f.start_time, f.end_time);
  const placeId = await resolvePlaceId(db, req.user.id, body);
  const status = 'status' in f && f.status ? f.status : 'planned';

  const info = await db.run(
    `INSERT INTO shoot_plans (user_id, place_id, title, scene, plan_date, start_time, end_time, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    req.user.id,
    placeId,
    f.title,
    f.scene,
    f.plan_date,
    f.start_time,
    f.end_time,
    status,
    f.notes || ''
  );
  const row = await getOwnedPlan(db, req.user.id, Number(info.lastInsertRowid));
  res.status(201).json({ plan: serializePlan(row) });
});

/**
 * GET /api/plans/:id?with_weather=1
 * 详情：含地点、拍摄记录；带 with_weather=1 时附带拍摄日期当天的天气预报、月相与推荐窗口
 */
router.get('/:id', async (req, res) => {
  const db = req.app.locals.db;
  const row = await getOwnedPlan(db, req.user.id, requireInt(req.params.id, 'id'));
  const records = await db.all('SELECT * FROM plan_records WHERE plan_id = ? ORDER BY shot_at DESC, id DESC', row.id);
  const plan = serializePlan(row);
  const out = { plan, records };
  if (req.query.with_weather === '1' || req.query.with_weather === 'true') {
    out.plan_weather = await loadPlanWeather(plan);
  }
  res.json(out);
});

/** PUT /api/plans/:id  编辑拍摄计划（整体或部分更新） */
router.put('/:id', async (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const current = await getOwnedPlan(db, req.user.id, id);
  const body = req.body || {};
  const f = parsePlanFields(body, { partial: true });

  const start = f.start_time ?? current.start_time;
  const end = f.end_time ?? current.end_time;
  assertTimeRange(start, end);

  let placeId = current.place_id;
  if (body.place_id !== undefined || body.place !== undefined) {
    placeId = await resolvePlaceId(db, req.user.id, body);
  }
  let status = current.status;
  if (f.status !== undefined && f.status !== current.status) {
    assertTransition(current.status, f.status);
    status = f.status;
  }

  await db.run(
    `UPDATE shoot_plans SET place_id = ?, title = ?, scene = ?, plan_date = ?, start_time = ?, end_time = ?, status = ?, notes = ?,
       updated_at = datetime('now', 'localtime') WHERE id = ? AND user_id = ?`,
    placeId,
    f.title ?? current.title,
    f.scene ?? current.scene,
    f.plan_date ?? current.plan_date,
    start,
    end,
    status,
    f.notes ?? current.notes,
    id,
    req.user.id
  );
  const row = await getOwnedPlan(db, req.user.id, id);
  res.json({ plan: serializePlan(row) });
});

/** PATCH /api/plans/:id/status  状态流转（draft → planned → completed / canceled 等） */
router.patch('/:id/status', async (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const current = await getOwnedPlan(db, req.user.id, id);
  const status = requireEnum((req.body || {}).status, '状态', PLAN_STATUSES);
  assertTransition(current.status, status);
  await db.run(
    "UPDATE shoot_plans SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ? AND user_id = ?",
    status,
    id,
    req.user.id
  );
  const row = await getOwnedPlan(db, req.user.id, id);
  res.json({ plan: serializePlan(row) });
});

/** DELETE /api/plans/:id  删除计划（级联删除拍摄记录） */
router.delete('/:id', async (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  await getOwnedPlan(db, req.user.id, id);
  await db.run('DELETE FROM shoot_plans WHERE id = ? AND user_id = ?', id, req.user.id);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ 拍摄记录（计划的子资源）

const SHOT_AT_RE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/;

/** POST /api/plans/:id/records  为计划添加拍摄记录 / 作品（首次添加时自动把计划流转为“已完成”） */
router.post('/:id/records', async (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const plan = await getOwnedPlan(db, req.user.id, id);
  const body = req.body || {};
  const content = optionalString(body.content, '拍摄笔记', { max: 1000 });
  const mediaUrl = optionalString(body.media_url, '作品图片地址', { max: MAX_IMAGE_DATA_URL_LENGTH });
  if (!content && !mediaUrl) throw new ApiError('请至少填写拍摄笔记或上传一张作品图');
  let rating = 0;
  if (body.rating !== undefined && body.rating !== null) {
    rating = requireInt(body.rating, '评分', { min: 0, max: 5 });
  }
  let shotAt = null;
  if (body.shot_at) {
    if (typeof body.shot_at !== 'string' || !SHOT_AT_RE.test(body.shot_at)) throw new ApiError('拍摄时间格式应为 YYYY-MM-DD HH:mm');
    shotAt = body.shot_at.replace('T', ' ').slice(0, 19);
  }
  const info = await db.run(
    `INSERT INTO plan_records (plan_id, user_id, content, media_url, rating, shot_at)
     VALUES (?, ?, ?, ?, ?, COALESCE(?, datetime('now', 'localtime')))`,
    id,
    req.user.id,
    content,
    mediaUrl,
    rating,
    shotAt
  );

  let planStatus = plan.status;
  if (plan.status === 'draft' || plan.status === 'planned') {
    await db.run("UPDATE shoot_plans SET status = 'completed', updated_at = datetime('now', 'localtime') WHERE id = ?", id);
    planStatus = 'completed';
  }
  const record = await db.get('SELECT * FROM plan_records WHERE id = ?', info.lastInsertRowid);
  res.status(201).json({ record, plan_status: planStatus });
});

/** DELETE /api/plans/:id/records/:rid  删除拍摄记录 */
router.delete('/:id/records/:rid', async (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const rid = requireInt(req.params.rid, '记录 ID');
  await getOwnedPlan(db, req.user.id, id);
  const rec = await db.get('SELECT id FROM plan_records WHERE id = ? AND plan_id = ? AND user_id = ?', rid, id, req.user.id);
  if (!rec) throw new ApiError('拍摄记录不存在', 404, 'NOT_FOUND');
  await db.run('DELETE FROM plan_records WHERE id = ?', rid);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ 计划当日天气

/** 拉取计划地点在计划日期的天气 + 月相 + 推荐窗口；超出 7 天或上游失败则降级返回说明 */
async function loadPlanWeather(plan) {
  try {
    const w = await getWeather(plan.place.latitude, plan.place.longitude, {
      name: plan.place.city || plan.place.name,
      days: 7,
    });
    const day = w.daily.find((d) => d.date === plan.plan_date);
    if (!day) return { unavailable: true, reason: '该日期超出 7 天预报范围，临近日期再查看' };
    const hours = w.hourly.filter((h) => h.date === plan.plan_date);
    return {
      available: true,
      date: day.date,
      weatherText: day.weatherText,
      weatherIcon: day.weatherIcon,
      tempMax: day.tempMax,
      tempMin: day.tempMin,
      precipProbMax: day.precipProbMax,
      cloudAvg: day.cloudAvg,
      moon: day.moon,
      sun: day.sun,
      scores: day.scores,
      windows: day.windows,
      best: day.best,
      advice: day.advice,
      hours,
      updated_at: w.updated_at,
    };
  } catch {
    return { unavailable: true, reason: '天气服务暂不可用，稍后再试' };
  }
}

export default router;
