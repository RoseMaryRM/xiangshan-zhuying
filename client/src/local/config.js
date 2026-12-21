/**
 * local/config.js —— 本机离线模式的运行配置
 *
 * 设计思路：
 *  - server/src/services/* 里的纯 JS 服务（weather/astro/score/geo）只依赖一个 config 对象，
 *    这里提供一份浏览器/WebView 可用的同名配置，让同一套算法直接在手机上运行；
 *  - 上游地址与 server/src/config.js 保持一致（Open-Meteo、BigDataCloud）；
 *  - 缓存 TTL 与后端一致：15 分钟新鲜期 + 24 小时兜底（内存缓存，随页面存活）。
 */
export const config = {
  openMeteoBase: 'https://api.open-meteo.com',
  geocodingBase: 'https://geocoding-api.open-meteo.com',
  airQualityBase: 'https://air-quality-api.open-meteo.com',
  reverseGeoBase: 'https://api.bigdatacloud.net/data/reverse-geocode-client',
  weatherCacheTtlMs: 15 * 60 * 1000,
  weatherStaleTtlMs: 24 * 3600 * 1000,
  disableExternal: false,
}
