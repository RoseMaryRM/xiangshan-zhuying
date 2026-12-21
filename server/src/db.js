/**
 * db.js —— SQLite 连接与建表（better-sqlite3，WAL 模式）
 *
 * 思路：
 *  - 单文件数据库，首次启动自动执行 CREATE TABLE IF NOT EXISTS，零配置、便于答辩演示；
 *  - 表结构满足第三范式：拍摄计划只存 place_id 引用 places，不冗余存坐标；
 *  - 外键开启（ON DELETE CASCADE / RESTRICT），用户注销级联清理个人数据，
 *    被计划引用的地点禁止直接删除；
 *  - 导出 createDb(dbPath) 供测试传入 ':memory:' 使用。
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

/**
 * 数据库表结构（SQLite，满足第三范式：每个非主属性都直接依赖于主键，无传递依赖）
 *
 * users          用户（账号、昵称、头像、角色）
 * places         拍摄地点（内部表：独立的“拍摄机位”功能已下线，仅保留给拍摄计划通过 place_id 引用地点，不冗余存坐标）
 * shoot_plans    拍摄计划（核心业务表；状态：draft 草稿 → planned 待拍摄 → completed 已完成 / canceled 已取消）
 * plan_records   拍摄记录 / 作品（归属于拍摄计划）
 * articles       发现 · 资讯内容（天象预告 / 摄影技巧 / 公告，由管理员发布）
 * search_history 查询历史（用户查询过的城市 / 天气地点）
 */
const SCHEMA_SQL = `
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

/** 创建一个数据库连接并确保表结构存在（测试可传入 :memory:） */
export function createDb(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  return db;
}

let singleton = null;
export function getDb() {
  if (!singleton) singleton = createDb();
  return singleton;
}
