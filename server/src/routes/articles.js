/**
 * routes/articles.js —— 发现 / 资讯（公开读取 + 浏览量统计）
 * 思路：只返回已发布（status=published）的文章；列表分页 + 分类筛选，详情返回正文并累加浏览量。
 */
import express from 'express';
import { optionalAuth } from '../auth.js';
import { ApiError, requireInt, parsePaging } from '../utils/validate.js';
import { ARTICLE_CATEGORIES } from '../utils/constants.js';

const router = express.Router();

const LIST_SELECT = `
  SELECT a.id, a.title, a.summary, a.cover_url, a.category, a.status, a.views, a.published_at, a.created_at,
         a.author_id, u.nickname AS author_name
  FROM articles a LEFT JOIN users u ON u.id = a.author_id`;

/** GET /api/articles?category=&q=&limit=&offset=  已发布资讯列表（管理员传 all=1 可看全部） */
router.get('/', optionalAuth, async (req, res) => {
  const db = req.app.locals.db;
  const { limit, offset } = parsePaging(req.query, { defaultLimit: 20, maxLimit: 100 });
  const where = [];
  const params = [];
  const wantAll = req.query.all === '1' && req.user && req.user.role === 'admin';
  if (!wantAll) where.push("a.status = 'published'");
  if (req.query.category) {
    const cat = String(req.query.category);
    if (!ARTICLE_CATEGORIES.includes(cat)) throw new ApiError('分类不合法');
    where.push('a.category = ?');
    params.push(cat);
  }
  if (req.query.q) {
    where.push('(a.title LIKE ? OR a.summary LIKE ?)');
    const like = `%${String(req.query.q).slice(0, 30)}%`;
    params.push(like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await db.get(`SELECT COUNT(*) AS n FROM articles a ${whereSql}`, ...params)).n;
  const items = await db.all(
    `${LIST_SELECT} ${whereSql} ORDER BY a.published_at DESC, a.id DESC LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset
  );
  res.json({ items, total, limit, offset });
});

/** GET /api/articles/:id  资讯详情（已发布内容浏览量 +1；草稿仅管理员可见） */
router.get('/:id', optionalAuth, async (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const article = await db.get(`${LIST_SELECT} WHERE a.id = ?`, id);
  if (!article) throw new ApiError('资讯不存在', 404, 'NOT_FOUND');
  const isAdmin = req.user && req.user.role === 'admin';
  if (article.status !== 'published' && !isAdmin) throw new ApiError('资讯不存在或尚未发布', 404, 'NOT_FOUND');
  if (article.status === 'published') {
    await db.run('UPDATE articles SET views = views + 1 WHERE id = ?', id);
    article.views += 1;
  }
  res.json({ article });
});

export default router;
