import express from 'express';
import { config } from '../config.js';

/**
 * darkmap.cn 透明反代（PC / H5 端内嵌展示用）
 *
 * 背景：darkmap.cn 响应头带 X-Frame-Options: SAMEORIGIN，浏览器 / Electron 的 iframe 会被拦截。
 * 做法：在本机另起一个独立端口的代理服务，根路径 `/` 直接对应 https://www.darkmap.cn/，
 *      只剔除防嵌入等响应头，不改写页面内容。
 *      不能用子路径（如 /api/darkmap-proxy/）挂在主后端下：Next.js 客户端路由依赖根路径，
 *      挂在子路径下页面不会 hydrate（地图不出）。
 *
 * 上游资源里 window.location.origin + "/api/..." 的请求会自然打到本代理端口，再被转发到上游。
 */

export const DARKMAP_ORIGIN = 'https://www.darkmap.cn';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** 需要转发给上游的请求头（不透传 cookie / 缓存校验头，避免 304 空响应） */
const PASS_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'range',
  'if-range',
  // Next.js 客户端路由（RSC）所需
  'rsc',
  'next-router-state-tree',
  'next-url',
  'next-router-prefetch',
  'purpose',
];

/** 需要透传给浏览器的响应头（剔除 X-Frame-Options / CSP / 压缩与校验相关头） */
const PASS_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'expires',
  'vary',
  'content-range',
  'accept-ranges',
  'content-disposition',
];

const ERROR_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>darkmap.cn 暂不可用</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0c14;color:#e9ecf5;font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;text-align:center}p{color:#8b95aa;font-size:14px;line-height:1.8}</style></head>
<body><div><h2 style="margin:0 0 8px;font-size:18px">darkmap.cn 暂时无法访问</h2><p>代理已连接，但上游站点响应超时或拒绝连接。<br>请稍后重试，或直接打开 https://www.darkmap.cn/ 。</p></div></body></html>`;

function rewriteLocation(location) {
  if (!location) return location;
  // 上游绝对地址 -> 本站根相对路径（iframe 内继续走代理）
  if (location.startsWith(DARKMAP_ORIGIN)) {
    const rest = location.slice(DARKMAP_ORIGIN.length);
    return rest || '/';
  }
  return location;
}

async function proxyRequest(req, res) {
  // 1) 拼接上游地址（固定域名，防协议相对 URL 逃逸）
  let upstreamUrl;
  try {
    const rawPath = req.url && req.url.startsWith('/') ? req.url : `/${req.url || ''}`;
    upstreamUrl = new URL(rawPath, DARKMAP_ORIGIN);
    if (upstreamUrl.origin !== DARKMAP_ORIGIN) {
      res.status(400).type('text/plain').send('bad proxy path');
      return;
    }
  } catch {
    res.status(400).type('text/plain').send('bad proxy path');
    return;
  }

  // 2) 组装上游请求头（Referer 伪装为 darkmap 自身；不转发 cookie）
  const headers = {
    'user-agent': USER_AGENT,
    accept: req.headers.accept || '*/*',
    'accept-language': req.headers['accept-language'] || 'zh-CN,zh;q=0.9,en;q=0.6',
    referer: `${DARKMAP_ORIGIN}/`,
  };
  for (const h of PASS_REQUEST_HEADERS) {
    if (req.headers[h]) headers[h] = req.headers[h];
  }

  const method = (req.method || 'GET').toUpperCase();
  const body = Buffer.isBuffer(req.body) && req.body.length ? req.body : undefined;

  // 3) 请求上游
  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      method,
      headers,
      body: method !== 'GET' && method !== 'HEAD' ? body : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    res.status(502).type('html').send(ERROR_HTML);
    return;
  }

  // 4) 上游错误页统一换成可读提示（502/503/504）
  if ([502, 503, 504].includes(upstream.status)) {
    res.status(502).type('html').send(ERROR_HTML);
    return;
  }

  // 5) 重定向：Location 转成相对路径
  if (upstream.status >= 300 && upstream.status < 400) {
    res.status(upstream.status);
    const loc = upstream.headers.get('location');
    if (loc) res.setHeader('location', rewriteLocation(loc));
    res.end();
    return;
  }

  // 6) 透传响应头（剔除 X-Frame-Options / CSP / content-encoding / etag 等）
  res.status(upstream.status);
  for (const h of PASS_RESPONSE_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) res.setHeader(h, v);
  }
  res.setHeader('x-darkmap-proxy', '1');

  const buf = Buffer.from(await upstream.arrayBuffer());
  res.setHeader('content-length', String(buf.length));
  res.end(method === 'HEAD' ? undefined : buf);
}

/** 创建透明代理 Express 应用（便于测试/复用） */
export function createDarkmapProxyApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.raw({ type: () => true, limit: '2mb' }));
  app.use((req, res) => {
    proxyRequest(req, res).catch((e) => {
      console.error('[darkmap-proxy]', e);
      if (!res.headersSent) res.status(502).type('html').send(ERROR_HTML);
      else res.end();
    });
  });
  return app;
}

/**
 * 启动透明代理服务。
 * 端口被占用时不抛错（不影响主后端），返回 null 并打印提示，前端 iframe 探测失败时会给出引导页。
 */
export function startDarkmapProxyServer(options = {}) {
  const port = options.port ?? config.darkmapProxyPort;
  const host = options.host ?? config.darkmapProxyHost;
  return new Promise((resolve) => {
    const server = createDarkmapProxyApp().listen(port, host);
    server.once('listening', () => {
      resolve(server);
    });
    server.once('error', (err) => {
      console.error(`[darkmap 代理] 启动失败（${host}:${port}）：${err.message}`);
      resolve(null);
    });
  });
}
