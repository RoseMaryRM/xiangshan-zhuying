import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

/** 全局配置：全部支持环境变量覆盖，便于测试与部署 */
export const config = {
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'xiangshan-zhuying.db'),
  // 云端部署：设置 TURSO_DATABASE_URL（如 libsql://xxx.turso.io）即改用 Turso 云 libSQL，忽略 dbPath；
  // 不设置则保持本地 SQLite 文件（开发 / 测试 / Windows EXE）
  databaseUrl: process.env.TURSO_DATABASE_URL || '',
  databaseAuthToken: process.env.TURSO_AUTH_TOKEN || '',
  uploadDir: process.env.UPLOAD_DIR || path.join(ROOT_DIR, 'uploads'),
  publicDir: path.join(ROOT_DIR, 'public'),
  // 云图瓦片磁盘缓存目录：云端（Render 等）指向 /tmp 等可写临时目录即可；写缓存失败不影响接口返回
  tileCacheDir: process.env.TILE_CACHE_DIR || path.join(ROOT_DIR, 'public', 'tiles'),
  // 云端部署只有一个对外端口，设为 1 跳过独立的 darkmap 8788 反代（壳端改为 WebView 直连 darkmap.cn）
  disableDarkmapProxy: process.env.DISABLE_DARKMAP_PROXY === '1',
  // H5 构建产物目录：开发时指向 client/dist/build/h5；桌面 EXE 里由主进程用 H5_DIST_DIR 指向 resources/web
  h5DistDir: process.env.H5_DIST_DIR || path.resolve(ROOT_DIR, '..', 'client', 'dist', 'build', 'h5'),
  jwtSecret: process.env.JWT_SECRET || 'xiangshan-zhuying-dev-secret-change-me',
  tokenTtl: process.env.TOKEN_TTL || '7d',

  // 上游免费天气接口（Open-Meteo，无需 API Key）
  openMeteoBase: process.env.OPEN_METEO_BASE || 'https://api.open-meteo.com',
  geocodingBase: process.env.GEOCODING_BASE || 'https://geocoding-api.open-meteo.com',
  airQualityBase: process.env.AIR_QUALITY_BASE || 'https://air-quality-api.open-meteo.com',
  reverseGeoBase: process.env.REVERSE_GEO_BASE || 'https://api.bigdatacloud.net/data/reverse-geocode-client',

  weatherCacheTtlMs: Number(process.env.WEATHER_CACHE_TTL_MS || 15 * 60 * 1000),
  weatherStaleTtlMs: Number(process.env.WEATHER_STALE_TTL_MS || 24 * 3600 * 1000),
  /** 测试时设为 1：禁止访问外网，仅使用内存缓存或返回 503 */
  disableExternal: process.env.DISABLE_EXTERNAL === '1',

  // darkmap.cn 透明反代（PC / H5 端内嵌 darkmap 用）：独立端口 + 根路径，
  // 让 darkmap 页面以为自己在正常域名下运行（Next.js 客户端路由依赖根路径）。
  // 默认监听所有 IPv4 网卡，便于局域网真机预览；只在本机使用可设为 127.0.0.1。
  darkmapProxyPort: Number(process.env.DARKMAP_PROXY_PORT || 8788),
  darkmapProxyHost: process.env.DARKMAP_PROXY_HOST || '0.0.0.0',
};
