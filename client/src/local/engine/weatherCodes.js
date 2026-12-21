/**
 * local/engine/weatherCodes.js —— WMO 天气代码 → 中文描述与图标键
 * 说明：与 server/src/services/weatherCodes.js 保持一致，供本机离线模式使用。
 */
/**
 * WMO 天气代码（Open-Meteo 使用）→ 中文描述与图标键
 * 参考 Open-Meteo 文档：https://open-meteo.com/en/docs
 */
const TABLE = {
  0: ['晴', 'clear'],
  1: ['大致晴朗', 'mainly-clear'],
  2: ['多云', 'partly-cloudy'],
  3: ['阴', 'overcast'],
  45: ['雾', 'fog'],
  48: ['雾凇', 'fog'],
  51: ['小毛毛雨', 'drizzle'],
  53: ['毛毛雨', 'drizzle'],
  55: ['大毛毛雨', 'drizzle'],
  56: ['冻毛毛雨', 'drizzle'],
  57: ['强冻毛毛雨', 'drizzle'],
  61: ['小雨', 'rain'],
  63: ['中雨', 'rain'],
  65: ['大雨', 'rain'],
  66: ['冻雨', 'rain'],
  67: ['强冻雨', 'rain'],
  71: ['小雪', 'snow'],
  73: ['中雪', 'snow'],
  75: ['大雪', 'snow'],
  77: ['米雪', 'snow'],
  80: ['小阵雨', 'rain'],
  81: ['阵雨', 'rain'],
  82: ['强阵雨', 'rain'],
  85: ['小阵雪', 'snow'],
  86: ['强阵雪', 'snow'],
  95: ['雷阵雨', 'thunder'],
  96: ['雷阵雨伴冰雹', 'thunder'],
  99: ['强雷阵雨伴冰雹', 'thunder'],
};

export function weatherInfo(code) {
  const hit = TABLE[Number(code)];
  return hit ? { text: hit[0], icon: hit[1] } : { text: '未知天气', icon: 'unknown' };
}
