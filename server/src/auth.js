/**
 * auth.js —— 密码哈希（Node 内置 scrypt）、JWT 签发与鉴权中间件
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.js';

const SCRYPT_KEYLEN = 64;

/** 生成 `scrypt$salt$hash` 形式的密码哈希 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

/** 校验密码（恒定时间比较） */
export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, username: user.username }, config.jwtSecret, {
    expiresIn: config.tokenTtl,
  });
}

/** 数据库行 → 可返回给前端的用户对象（去掉密码哈希） */
export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    nickname: row.nickname,
    avatar_url: row.avatar_url,
    bio: row.bio,
    role: row.role,
    home_city: row.home_city,
    home_lat: row.home_lat,
    home_lon: row.home_lon,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function readToken(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1] : null;
}

async function resolveUser(req, token) {
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const db = req.app.locals.db;
    const user = await db.get('SELECT * FROM users WHERE id = ?', payload.sub);
    return user || null;
  } catch {
    return null;
  }
}

/** 必须登录：把用户行挂到 req.user（Express 5 会自动捕获 async 中间件里抛出的异常） */
export async function authRequired(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: '请先登录', code: 'UNAUTHORIZED' });
  const user = await resolveUser(req, token);
  if (!user) return res.status(401).json({ error: '登录已过期，请重新登录', code: 'TOKEN_INVALID' });
  req.user = user;
  return next();
}

/** 可选登录：有 token 则识别用户，没有也放行 */
export async function optionalAuth(req, _res, next) {
  const token = readToken(req);
  req.user = token ? await resolveUser(req, token) : null;
  return next();
}

/** 需要管理员角色 */
export function adminRequired(req, res, next) {
  return authRequired(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: '需要管理员权限', code: 'FORBIDDEN' });
    }
    return next();
  });
}
