/**
 * app.js —— Express 应用工厂
 *
 * 思路：把「创建应用」和「监听端口」拆开（createApp 不调用 listen），
 * 这样测试可以直接注入内存数据库启动临时服务，桌面端也能复用同一套路由。
 * 中间件顺序：CORS → JSON 解析 → 业务路由 → 静态资源（/uploads、/admin、H5 产物）→ 404 → 统一错误处理。
 * H5 产物目录由 config.h5DistDir 决定（可用 H5_DIST_DIR 覆盖），存在时同源托管，不存在时回退到说明页。
 */
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { createDatabase } from './db.js';
import { ApiError } from './utils/validate.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import geoRoutes from './routes/geo.js';
import weatherRoutes from './routes/weather.js';
import planRoutes from './routes/plans.js';
import articleRoutes from './routes/articles.js';
import uploadRoutes from './routes/upload.js';
import adminRoutes from './routes/admin.js';
import mapRoutes from './routes/map.js';

const LANDING_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>向山逐影 · 后端服务</title>
<style>
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; background:#0f1220; color:#e9ecf5; display:flex; min-height:100vh; align-items:center; justify-content:center; }
  .box { max-width: 620px; padding: 36px 40px; background:#181c30; border:1px solid #2a3050; border-radius:18px; line-height:1.8; }
  h1 { margin:0 0 6px; font-size:24px; letter-spacing:.02em; }
  p { color:#aab2cc; font-size:14px; margin: 8px 0; }
  code { background:#0f1220; padding:2px 6px; border-radius:6px; color:#ffd479; font-size:12.5px; }
  a { color:#7fb4ff; }
  ul { padding-left: 20px; color:#c6cce0; font-size:13.5px; }
  .btns { display:flex; gap:10px; margin-top:18px; flex-wrap:wrap; }
  .btn { display:inline-block; padding:9px 16px; border-radius:10px; text-decoration:none; font-size:14px; background:#2a3050; color:#e9ecf5; }
  .btn.primary { background:#ffd166; color:#1b1f2e; font-weight:600; }
</style></head><body><div class="box">
  <h1>向山逐影 · 摄影天气与月相助手（后端服务）</h1>
  <p>Express + SQLite 服务已启动。当前还没有检测到 H5 构建产物，所以这里先显示说明页。</p>
  <ul>
    <li>管理后台：<a href="/admin">/admin</a>（默认账号 <code>admin</code> / <code>admin123</code>，首次使用请修改）</li>
    <li>接口健康检查：<code>GET /api/health</code>　接口文档见项目 <code>docs/接口文档.md</code></li>
    <li>客户端开发调试：<code>cd client &amp;&amp; npm run dev:h5</code>（默认 http://localhost:5173）</li>
    <li>客户端正式预览：<code>cd client &amp;&amp; npm run build:h5</code> 后刷新本页，即可在 <code>/</code> 直接使用 H5 版</li>
    <li>微信小程序：<code>cd client &amp;&amp; npm run build:mp-weixin</code>，用微信开发者工具导入 <code>client/dist/build/mp-weixin</code></li>
  </ul>
  <div class="btns"><a class="btn primary" href="/admin">打开管理后台</a><a class="btn" href="/api/health">查看服务状态</a></div>
</div></body></html>`;

/**
 * 创建 Express 应用（不监听端口，便于测试）
 * @param {{ db?: object, dbPath?: string }} options
 */
export function createApp(options = {}) {
  const db = options.db || createDatabase();
  const app = express();
  app.locals.db = db;
  app.disable('x-powered-by');

  app.use(cors());
  // 图片以 dataURL 形式存入数据库（头像 / 作品图 / 资讯封面），JSON 请求体上限放宽到 10MB
  app.use(express.json({ limit: '10mb' }));
  // 等待数据库初始化完成（云 libSQL 首次连接会建表；本地 sqlite 立即就绪）
  app.use(async (_req, _res, next) => {
    await db.ready;
    next();
  });
  // 兼容旧数据：历史上传图片仍从 uploads 目录提供访问（新上传已改为 dataURL 入库，不再落盘）
  try {
    fs.mkdirSync(config.uploadDir, { recursive: true });
  } catch {
    /* 只读文件系统（云端）下跳过即可 */
  }

  // ---------- API 路由
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'xiangshan-zhuying-server', time: new Date().toISOString() });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/geo', geoRoutes);
  app.use('/api', weatherRoutes); // /api/weather、/api/moon
  app.use('/api/plans', planRoutes);
  app.use('/api/articles', articleRoutes);
  app.use('/api/upload', uploadRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/map', mapRoutes);
  app.use('/api', (_req, res) => res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' }));

  // ---------- 静态资源：上传文件、管理后台、H5 客户端
  app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d' }));
  app.use('/admin', express.static(path.join(config.publicDir, 'admin')));

  const h5Index = path.join(config.h5DistDir, 'index.html');
  if (fs.existsSync(h5Index)) {
    app.use(express.static(config.h5DistDir, { index: 'index.html' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      return res.sendFile(h5Index);
    });
  } else {
    app.get('/', (_req, res) => res.type('html').send(LANDING_HTML));
  }

  // ---------- 404
  app.use((req, res) => {
    res.status(404).json({ error: '资源不存在', code: 'NOT_FOUND' });
  });

  // ---------- 统一错误处理
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: '请求体不是合法 JSON', code: 'BAD_JSON' });
      return;
    }
    if (err && err.type === 'entity.too.large') {
      res.status(413).json({ error: '请求体过大', code: 'TOO_LARGE' });
      return;
    }
    if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
      res.status(409).json({ error: '数据约束冲突，请检查提交内容', code: 'CONSTRAINT' });
      return;
    }
    console.error('[server error]', err);
    res.status(500).json({ error: '服务器内部错误', code: 'INTERNAL' });
  });

  return app;
}
