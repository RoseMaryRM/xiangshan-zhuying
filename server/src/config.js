import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

/** 全局配置：全部支持环境变量覆盖，便于测试与部署 */
export const config = {
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'xiangshan-zhuying.db'),
  uploadDir: process.env.UPLOAD_DIR || path.join(ROOT_DIR, 'uploads'),
  publicDir: path.join(ROOT_DIR, 'public'),
  h5DistDir: path.resolve(ROOT_DIR, '..', 'client', 'dist', 'build', 'h5'),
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
};
