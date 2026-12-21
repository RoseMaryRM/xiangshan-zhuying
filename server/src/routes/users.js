/**
 * routes/users.js —— 个人资料 / 统计 / 修改密码（均需登录）
 * 思路：只允许修改自己的资料；资料接口只回传白名单字段（publicUser），不泄露密码哈希；
 * 统计只保留计划 / 已完成 / 拍摄记录三项（机位模块已下线）。
 */
import express from 'express';
import { authRequired, publicUser, hashPassword, verifyPassword } from '../auth.js';
import { ApiError, requireString, optionalString, requireNumber } from '../utils/validate.js';

const router = express.Router();
router.use(authRequired);

/** GET /api/users/me  当前用户信息 + 个人统计 */
router.get('/me', (req, res) => {
  const db = req.app.locals.db;
  const uid = req.user.id;
  const count = (sql) => db.prepare(sql).get(uid).n;
  res.json({
    user: publicUser(req.user),
    stats: {
      plans: count('SELECT COUNT(*) AS n FROM shoot_plans WHERE user_id = ?'),
      completed_plans: count("SELECT COUNT(*) AS n FROM shoot_plans WHERE user_id = ? AND status = 'completed'"),
      records: count('SELECT COUNT(*) AS n FROM plan_records WHERE user_id = ?'),
    },
  });
});

/** PUT /api/users/me  更新个人资料 / 常用城市 */
router.put('/me', (req, res) => {
  const db = req.app.locals.db;
  const body = req.body || {};
  const current = req.user;

  const nickname = body.nickname !== undefined ? requireString(body.nickname, '昵称', { min: 1, max: 20 }) : current.nickname;
  const bio = body.bio !== undefined ? optionalString(body.bio, '简介', { max: 200 }) : current.bio;
  const avatarUrl = body.avatar_url !== undefined ? optionalString(body.avatar_url, '头像地址', { max: 300 }) : current.avatar_url;
  const homeCity = body.home_city !== undefined ? optionalString(body.home_city, '常用城市', { max: 40 }) : current.home_city;
  let homeLat = current.home_lat;
  let homeLon = current.home_lon;
  if (body.home_lat !== undefined && body.home_lat !== null && body.home_lat !== '') {
    homeLat = requireNumber(body.home_lat, '常用城市纬度', { min: -90, max: 90 });
  }
  if (body.home_lon !== undefined && body.home_lon !== null && body.home_lon !== '') {
    homeLon = requireNumber(body.home_lon, '常用城市经度', { min: -180, max: 180 });
  }

  db.prepare(
    `UPDATE users SET nickname = ?, bio = ?, avatar_url = ?, home_city = ?, home_lat = ?, home_lon = ?,
       updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(nickname, bio, avatarUrl, homeCity, homeLat, homeLon, current.id);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id);
  res.json({ user: publicUser(user) });
});

/** PUT /api/users/me/password  修改密码 */
router.put('/me/password', (req, res) => {
  const db = req.app.locals.db;
  const body = req.body || {};
  const oldPassword = requireString(body.old_password, '原密码', { max: 64 });
  const newPassword = requireString(body.new_password, '新密码', { min: 6, max: 64 });
  if (!verifyPassword(oldPassword, req.user.password_hash)) throw new ApiError('原密码不正确', 400);
  if (oldPassword === newPassword) throw new ApiError('新密码不能与原密码相同', 400);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(
    hashPassword(newPassword),
    req.user.id
  );
  res.json({ ok: true, message: '密码已更新' });
});

export default router;
