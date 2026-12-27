/**
 * routes/auth.js —— 注册 / 登录
 * 思路：密码用 scrypt 加盐哈希存储；登录成功签发 JWT（默认 7 天）；
 * 注册时昵称可选（默认同用户名），头像由客户端在拿到 token 后调用上传接口补充。
 */
import express from 'express';
import { hashPassword, verifyPassword, signToken, publicUser } from '../auth.js';
import { ApiError, requireString } from '../utils/validate.js';

const router = express.Router();

/**
 * POST /api/auth/register  注册
 * body: { username, password, nickname? }
 */
router.post('/register', async (req, res) => {
  const db = req.app.locals.db;
  const body = req.body || {};
  const username = requireString(body.username, '用户名', { min: 3, max: 20 });
  if (!/^[a-zA-Z0-9_]+$/.test(username)) throw new ApiError('用户名只能包含字母、数字和下划线');
  const password = requireString(body.password, '密码', { min: 6, max: 64 });
  const nickname = body.nickname ? requireString(body.nickname, '昵称', { max: 20 }) : username;

  const exists = await db.get('SELECT id FROM users WHERE username = ?', username);
  if (exists) throw new ApiError('用户名已被注册', 409, 'USERNAME_TAKEN');

  const info = await db.run(
    'INSERT INTO users (username, password_hash, nickname, avatar_url, role) VALUES (?, ?, ?, ?, ?)',
    username,
    hashPassword(password),
    nickname,
    '',
    'user'
  );
  const user = await db.get('SELECT * FROM users WHERE id = ?', info.lastInsertRowid);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

/**
 * POST /api/auth/login  登录
 * body: { username, password }
 */
router.post('/login', async (req, res) => {
  const db = req.app.locals.db;
  const body = req.body || {};
  const username = requireString(body.username, '用户名', { max: 40 });
  const password = requireString(body.password, '密码', { max: 64 });

  const user = await db.get('SELECT * FROM users WHERE username = ?', username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new ApiError('用户名或密码错误', 401, 'LOGIN_FAILED');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

export default router;
