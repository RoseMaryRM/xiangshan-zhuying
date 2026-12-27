/**
 * db.js —— 数据库访问层（统一异步适配器）
 *
 * 思路：
 *  - 本地（开发 / 测试 / Windows EXE）继续用 better-sqlite3 单文件库；
 *    云端（Render 等免费 PaaS，本地文件不持久）改用 Turso 托管的 libSQL（SQLite 协议兼容）；
 *  - 两种驱动都包装成同一套异步接口：get / all / run / exec / close，
 *    路由层只认这套接口——`const row = await db.get('SELECT ... WHERE id = ?', id)`，
 *    不再直接接触 .prepare()，这样同一份业务代码既能在本地跑，也能连云端；
 *  - 是否走云端由环境变量 TURSO_DATABASE_URL 决定（见 createDatabase）。
 *
 * 表结构满足第三范式：拍摄计划只存 place_id 引用 places，不冗余存坐标；外键开启级联清理。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { config } from './config.js';

// better-sqlite3 是原生模块，仅本地/测试/EXE 使用；云端（Turso）不加载，因此延迟到 createDb 里再 require
const require = createRequire(import.meta.url);

/**
 * 数据库表结构（SQLite 语法，Turso/libSQL 同样兼容）
 *
 * users          用户（账号、昵称、头像、角色）
 * places         拍摄地点（内部表：独立的“拍摄机位”功能已下线，仅保留给拍摄计划通过 place_id 引用地点，不冗余存坐标）
 * shoot_plans    拍摄计划（核心业务表；状态：draft 草稿 → planned 待拍摄 → completed 已完成 / canceled 已取消）
 * plan_records   拍摄记录 / 作品（归属于拍摄计划）
 * articles       发现 · 资讯内容（天象预告 / 摄影技巧 / 公告，由管理员发布）
 * search_history 查询历史（用户查询过的城市 / 天气地点）
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  nickname      TEXT    NOT NULL,
  avatar_url    TEXT    NOT NULL DEFAULT '',
  bio           TEXT    NOT NULL DEFAULT '',
  role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  home_city     TEXT    NOT NULL DEFAULT '',
  home_lat      REAL,
  home_lon      REAL,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS places (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  latitude    REAL    NOT NULL,
  longitude   REAL    NOT NULL,
  city        TEXT    NOT NULL DEFAULT '',
  address     TEXT    NOT NULL DEFAULT '',
  scene       TEXT    NOT NULL DEFAULT 'general'
              CHECK (scene IN ('general', 'starry', 'sunrise', 'sunset', 'moon', 'portrait', 'cloudsea')),
  notes       TEXT    NOT NULL DEFAULT '',
  is_default  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_places_user ON places (user_id);

CREATE TABLE IF NOT EXISTS shoot_plans (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  place_id    INTEGER NOT NULL REFERENCES places (id) ON DELETE RESTRICT,
  title       TEXT    NOT NULL,
  scene       TEXT    NOT NULL DEFAULT 'general'
              CHECK (scene IN ('general', 'starry', 'sunrise', 'sunset', 'moon', 'portrait', 'cloudsea')),
  plan_date   TEXT    NOT NULL,
  start_time  TEXT    NOT NULL,
  end_time    TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'planned'
              CHECK (status IN ('draft', 'planned', 'completed', 'canceled')),
  notes       TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_plans_user_date ON shoot_plans (user_id, plan_date);

CREATE TABLE IF NOT EXISTS plan_records (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id     INTEGER NOT NULL REFERENCES shoot_plans (id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  content     TEXT    NOT NULL DEFAULT '',
  media_url   TEXT    NOT NULL DEFAULT '',
  rating      INTEGER NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  shot_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_records_plan ON plan_records (plan_id);

CREATE TABLE IF NOT EXISTS articles (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  summary      TEXT    NOT NULL DEFAULT '',
  cover_url    TEXT    NOT NULL DEFAULT '',
  content      TEXT    NOT NULL,
  category     TEXT    NOT NULL DEFAULT 'tips' CHECK (category IN ('tips', 'celestial', 'notice')),
  author_id    INTEGER REFERENCES users (id) ON DELETE SET NULL,
  status       TEXT    NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  views        INTEGER NOT NULL DEFAULT 0,
  published_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_articles_status ON articles (status, published_at);

CREATE TABLE IF NOT EXISTS search_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  city        TEXT    NOT NULL,
  latitude    REAL    NOT NULL,
  longitude   REAL    NOT NULL,
  searched_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_history_user ON search_history (user_id, searched_at);
`;

/**
 * 参数归一化：better-sqlite3 不接受 undefined、布尔值；
 * libSQL 只接受 null / number / string / bigint / Uint8Array 等，
 * 统一把 undefined → null、布尔 → 0/1，避免两边行为差异。
 */
function normalizeArg(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

/** libSQL 返回的行是「数组 + 列名属性」，转成普通对象，与 sqlite 行保持一致 */
function toPlainRow(columns, row) {
  const obj = {};
  for (let i = 0; i < columns.length; i++) obj[columns[i]] = row[i];
  return obj;
}

/**
 * 本地 SQLite 适配器（better-sqlite3 同步驱动包装成 Promise）
 * @param {string} dbPath 文件路径，测试可传 ':memory:'
 */
export function createDb(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const Database = require('better-sqlite3');
  const raw = new Database(dbPath);
  raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  raw.exec(SCHEMA_SQL);

  return {
    kind: 'sqlite',
    ready: Promise.resolve(),
    async get(sql, ...args) {
      return raw.prepare(sql).get(...args.map(normalizeArg));
    },
    async all(sql, ...args) {
      return raw.prepare(sql).all(...args.map(normalizeArg));
    },
    async run(sql, ...args) {
      const info = raw.prepare(sql).run(...args.map(normalizeArg));
      return { changes: Number(info.changes), lastInsertRowid: Number(info.lastInsertRowid) };
    },
    async exec(sql) {
      raw.exec(sql);
    },
    async close() {
      try {
        raw.close();
      } catch {
        /* ignore */
      }
    },
  };
}

/**
 * 云端 libSQL 适配器（Turso，HTTP/WebSocket 远程访问，异步驱动）
 *  - 动态 import '@libsql/client'：本地/EXE 不设置 TURSO_DATABASE_URL 时完全不加载该依赖；
 *  - 首次访问时创建客户端并执行建表（CREATE TABLE IF NOT EXISTS，幂等）。
 * @param {{ url: string, authToken?: string }} options
 */
export function createLibsqlDb({ url, authToken = '' }) {
  let clientPromise = null;

  function getClient() {
    if (!clientPromise) {
      clientPromise = import('@libsql/client').then(async ({ createClient }) => {
        const client = createClient({ url, authToken: authToken || undefined });
        await client.executeMultiple(SCHEMA_SQL);
        return client;
      });
    }
    return clientPromise;
  }

  const adapter = {
    kind: 'libsql',
    ready: null,
    async get(sql, ...args) {
      const client = await getClient();
      const rs = await client.execute({ sql, args: args.map(normalizeArg) });
      if (!rs.rows || !rs.rows.length) return undefined;
      return toPlainRow(rs.columns, rs.rows[0]);
    },
    async all(sql, ...args) {
      const client = await getClient();
      const rs = await client.execute({ sql, args: args.map(normalizeArg) });
      return (rs.rows || []).map((row) => toPlainRow(rs.columns, row));
    },
    async run(sql, ...args) {
      const client = await getClient();
      const rs = await client.execute({ sql, args: args.map(normalizeArg) });
      return { changes: Number(rs.rowsAffected ?? 0), lastInsertRowid: Number(rs.lastInsertRowid ?? 0) };
    },
    async exec(sql) {
      const client = await getClient();
      await client.executeMultiple(sql);
    },
    async close() {
      if (!clientPromise) return;
      try {
        const client = await clientPromise;
        if (client && typeof client.close === 'function') client.close();
      } catch {
        /* ignore */
      }
    },
  };

  // 立即触发初始化（建表）；提前挂 catch，实际错误留给请求时的 await 抛出
  adapter.ready = getClient().then(() => undefined);
  adapter.ready.catch(() => {});
  return adapter;
}

/**
 * 按环境选择数据库：
 *  - 设置了 TURSO_DATABASE_URL → Turso 云 libSQL（云端部署 / 远程数据库）
 *  - 否则 → 本地 SQLite 文件（开发、测试、Windows EXE）
 */
export function createDatabase() {
  if (config.databaseUrl) {
    return createLibsqlDb({ url: config.databaseUrl, authToken: config.databaseAuthToken });
  }
  return createDb(config.dbPath);
}

let singleton = null;
export function getDb() {
  if (!singleton) singleton = createDatabase();
  return singleton;
}
