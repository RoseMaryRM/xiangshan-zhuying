/**
 * routes/admin.js —— 管理后台接口（全部要求 admin 角色）
 * 思路：统计总览（用户 / 计划 / 记录 / 资讯）、用户管理（搜索、改角色、删除）、
 * 资讯管理（发布 / 编辑 / 下线）都集中在这里，路由级 adminRequired 中间件统一鉴权。
 */
import express from 'express';
import { adminRequired } from '../auth.js';
import {
  ApiError,
  requireString,
  optionalString,
  requireEnum,
  requireInt,
  parsePaging,
} from '../utils/validate.js';
import { ARTICLE_CATEGORIES, PLAN_STATUSES, PLAN_STATUS_LABELS, SCENES, SCENE_LABELS } from '../utils/constants.js';

const router = express.Router();
router.use(adminRequired);

// ------------------------------------------------------------------ 数据概览

/** GET /api/admin/overview  运营数据概览 */
router.get('/overview', (req, res) => {
  const db = req.app.locals.db;
  const count = (sql) => db.prepare(sql).get().n;

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  const regRows = db
    .prepare("SELECT date(created_at) AS d, COUNT(*) AS n FROM users WHERE created_at >= datetime('now', 'localtime', '-7 days') GROUP BY date(created_at)")
    .all();
  const regMap = new Map(regRows.map((r) => [r.d, r.n]));

  const statusRows = db.prepare('SELECT status, COUNT(*) AS n FROM shoot_plans GROUP BY status').all();
  const sceneRows = db.prepare('SELECT scene, COUNT(*) AS n FROM shoot_plans GROUP BY scene').all();
  const statusMap = new Map(statusRows.map((r) => [r.status, r.n]));
  const sceneMap = new Map(sceneRows.map((r) => [r.scene, r.n]));

  res.json({
    totals: {
      users: count('SELECT COUNT(*) AS n FROM users'),
      plans: count('SELECT COUNT(*) AS n FROM shoot_plans'),
      records: count('SELECT COUNT(*) AS n FROM plan_records'),
      articles: count('SELECT COUNT(*) AS n FROM articles'),
      published_articles: count("SELECT COUNT(*) AS n FROM articles WHERE status = 'published'"),
      article_views: db.prepare('SELECT COALESCE(SUM(views), 0) AS n FROM articles').get().n,
    },
    plans_by_status: PLAN_STATUSES.map((s) => ({ status: s, label: PLAN_STATUS_LABELS[s], count: statusMap.get(s) || 0 })),
    plans_by_scene: SCENES.map((s) => ({ scene: s, label: SCENE_LABELS[s], count: sceneMap.get(s) || 0 })),
    new_users_7d: days.map((d) => ({ date: d, count: regMap.get(d) || 0 })),
    recent_users: db
      .prepare('SELECT id, username, nickname, role, created_at FROM users ORDER BY id DESC LIMIT 5')
      .all(),
    recent_plans: db
      .prepare(
        `SELECT sp.id, sp.title, sp.plan_date, sp.start_time, sp.end_time, sp.status, sp.created_at,
                u.nickname AS user_nickname, p.name AS place_name
         FROM shoot_plans sp JOIN users u ON u.id = sp.user_id JOIN places p ON p.id = sp.place_id
         ORDER BY sp.id DESC LIMIT 5`
      )
      .all(),
    top_articles: db
      .prepare("SELECT id, title, category, views, published_at FROM articles WHERE status = 'published' ORDER BY views DESC, id DESC LIMIT 5")
      .all(),
  });
});

// ------------------------------------------------------------------ 用户管理

/** GET /api/admin/users?q=&limit=&offset= */
router.get('/users', (req, res) => {
  const db = req.app.locals.db;
  const { limit, offset } = parsePaging(req.query, { defaultLimit: 20, maxLimit: 100 });
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = q ? 'WHERE (u.username LIKE ? OR u.nickname LIKE ?)' : '';
  const params = q ? [`%${q}%`, `%${q}%`] : [];
  const total = db.prepare(`SELECT COUNT(*) AS n FROM users u ${where}`).get(...params).n;
  const items = db
    .prepare(
      `SELECT u.id, u.username, u.nickname, u.avatar_url, u.role, u.bio, u.home_city, u.created_at,
              (SELECT COUNT(*) FROM shoot_plans sp WHERE sp.user_id = u.id) AS plans,
              (SELECT COUNT(*) FROM plan_records r WHERE r.user_id = u.id) AS records
       FROM users u ${where} ORDER BY u.id DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  res.json({ items, total, limit, offset });
});

/** PUT /api/admin/users/:id  调整用户角色（不能修改自己） */
router.put('/users/:id', (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, '用户 ID');
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) throw new ApiError('用户不存在', 404, 'NOT_FOUND');
  if (target.id === req.user.id) throw new ApiError('不能修改自己的角色');
  const role = requireEnum((req.body || {}).role, '角色', ['user', 'admin']);
  db.prepare("UPDATE users SET role = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(role, id);
  res.json({ ok: true, user: { id, role } });
});

/** DELETE /api/admin/users/:id  删除普通用户（级联删除其机位、计划、记录；不能删除管理员或自己） */
router.delete('/users/:id', (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, '用户 ID');
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) throw new ApiError('用户不存在', 404, 'NOT_FOUND');
  if (target.id === req.user.id) throw new ApiError('不能删除当前登录的管理员账号');
  if (target.role === 'admin') throw new ApiError('不能删除管理员账号，请先将其降级为普通用户');
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ 计划管理（只读）

/** GET /api/admin/plans?status=&q=&limit=&offset= */
router.get('/plans', (req, res) => {
  const db = req.app.locals.db;
  const { limit, offset } = parsePaging(req.query, { defaultLimit: 20, maxLimit: 100 });
  const where = [];
  const params = [];
  if (req.query.status) {
    where.push('sp.status = ?');
    params.push(requireEnum(req.query.status, '状态', PLAN_STATUSES));
  }
  if (req.query.q) {
    where.push('(sp.title LIKE ? OR u.username LIKE ? OR p.name LIKE ?)');
    const like = `%${String(req.query.q).slice(0, 30)}%`;
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db
    .prepare(`SELECT COUNT(*) AS n FROM shoot_plans sp JOIN users u ON u.id = sp.user_id JOIN places p ON p.id = sp.place_id ${whereSql}`)
    .get(...params).n;
  const items = db
    .prepare(
      `SELECT sp.id, sp.title, sp.scene, sp.plan_date, sp.start_time, sp.end_time, sp.status, sp.created_at,
              u.id AS user_id, u.username, u.nickname, p.name AS place_name, p.city AS place_city,
              (SELECT COUNT(*) FROM plan_records r WHERE r.plan_id = sp.id) AS records
       FROM shoot_plans sp JOIN users u ON u.id = sp.user_id JOIN places p ON p.id = sp.place_id
       ${whereSql} ORDER BY sp.id DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  res.json({ items, total, limit, offset });
});

// ------------------------------------------------------------------ 资讯管理

const ARTICLE_SELECT = `
  SELECT a.*, u.nickname AS author_name FROM articles a LEFT JOIN users u ON u.id = a.author_id`;

function parseArticleBody(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.title !== undefined) out.title = requireString(body.title, '标题', { max: 80 });
  if (body.summary !== undefined) out.summary = optionalString(body.summary, '摘要', { max: 200 });
  if (body.cover_url !== undefined) out.cover_url = optionalString(body.cover_url, '封面地址', { max: 300 });
  if (!partial || body.content !== undefined) out.content = requireString(body.content, '正文', { max: 20000 });
  if (!partial || body.category !== undefined) out.category = requireEnum(body.category, '分类', ARTICLE_CATEGORIES, { def: 'tips' });
  if (body.status !== undefined) out.status = requireEnum(body.status, '状态', ['draft', 'published']);
  return out;
}

/** GET /api/admin/articles?status=&category=&limit=&offset= */
router.get('/articles', (req, res) => {
  const db = req.app.locals.db;
  const { limit, offset } = parsePaging(req.query, { defaultLimit: 20, maxLimit: 100 });
  const where = [];
  const params = [];
  if (req.query.status) {
    where.push('a.status = ?');
    params.push(requireEnum(req.query.status, '状态', ['draft', 'published']));
  }
  if (req.query.category) {
    where.push('a.category = ?');
    params.push(requireEnum(req.query.category, '分类', ARTICLE_CATEGORIES));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM articles a ${whereSql}`).get(...params).n;
  const items = db
    .prepare(`${ARTICLE_SELECT} ${whereSql} ORDER BY a.id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  res.json({ items, total, limit, offset });
});

/** GET /api/admin/articles/:id */
router.get('/articles/:id', (req, res) => {
  const db = req.app.locals.db;
  const article = db.prepare(`${ARTICLE_SELECT} WHERE a.id = ?`).get(requireInt(req.params.id, 'id'));
  if (!article) throw new ApiError('资讯不存在', 404, 'NOT_FOUND');
  res.json({ article });
});

/** POST /api/admin/articles  发布 / 保存草稿 */
router.post('/articles', (req, res) => {
  const db = req.app.locals.db;
  const f = parseArticleBody(req.body || {});
  const status = f.status || 'published';
  const info = db
    .prepare(
      `INSERT INTO articles (title, summary, cover_url, content, category, author_id, status, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now', 'localtime')))`
    )
    .run(f.title, f.summary || '', f.cover_url || '', f.content, f.category || 'tips', req.user.id, status, status === 'published' ? null : null);
  const article = db.prepare(`${ARTICLE_SELECT} WHERE a.id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ article });
});

/** PUT /api/admin/articles/:id  编辑资讯 */
router.put('/articles/:id', (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const current = db.prepare('SELECT * FROM articles WHERE id = ?').get(id);
  if (!current) throw new ApiError('资讯不存在', 404, 'NOT_FOUND');
  const f = parseArticleBody(req.body || {}, { partial: true });
  const status = f.status ?? current.status;
  const publishNow = status === 'published' && current.status === 'draft';
  db.prepare(
    `UPDATE articles SET title = ?, summary = ?, cover_url = ?, content = ?, category = ?, status = ?,
       published_at = CASE WHEN ? = 1 THEN datetime('now', 'localtime') ELSE published_at END,
       updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(
    f.title ?? current.title,
    f.summary ?? current.summary,
    f.cover_url ?? current.cover_url,
    f.content ?? current.content,
    f.category ?? current.category,
    status,
    publishNow ? 1 : 0,
    id
  );
  const article = db.prepare(`${ARTICLE_SELECT} WHERE a.id = ?`).get(id);
  res.json({ article });
});

/** DELETE /api/admin/articles/:id */
router.delete('/articles/:id', (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const current = db.prepare('SELECT id FROM articles WHERE id = ?').get(id);
  if (!current) throw new ApiError('资讯不存在', 404, 'NOT_FOUND');
  db.prepare('DELETE FROM articles WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
