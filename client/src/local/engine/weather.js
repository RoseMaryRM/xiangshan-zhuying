/**
 * local/engine/weather.js —— 本机离线模式的天气聚合服务
 *
 * 说明：与 server/src/services/weather.js 同一套逻辑（调用 Open-Meteo 公开接口 + 本地天文/指数计算），
 * 区别仅在于运行在手机 WebView 中：config 指向 local/config.js（上游地址与缓存 TTL）。
 * Open-Meteo 各接口均返回 Access-Control-Allow-Origin: *，WebView 可直接跨域请求。
 */
/**
 * weather.js —— 天气数据聚合服务
 *
 * 职责：
 *  1. 调用 Open-Meteo 免费接口（无需 API Key）拉取逐小时天气预报与空气质量；
 *  2. 合并太阳 / 月亮天文计算（astro.js）与摄影·出行指数（score.js）；
 *  3. 生成“当前天气 + 168 小时时间轴 + 7 天概览 + 30 天月相日历”的完整响应；
 *  4. 内存缓存 15 分钟；上游失败时回退到 24 小时内的旧缓存并标记 stale。
 */
import { config } from '../config.js';
import * as astro from './astro.js';
import { computeHourScores, gradeOf } from './score.js';
import { weatherInfo } from './weatherCodes.js';

const HOUR_MS = 3600000;

const HOURLY_FIELDS = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'dew_point_2m',
  'precipitation_probability', 'precipitation', 'rain', 'showers', 'snowfall',
  'weather_code', 'pressure_msl', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid',
  'cloud_cover_high', 'visibility', 'wind_speed_10m', 'wind_direction_10m',
  'wind_gusts_10m', 'uv_index', 'is_day',
];
const DAILY_FIELDS = [
  'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'apparent_temperature_max',
  'apparent_temperature_min', 'sunrise', 'sunset', 'daylight_duration', 'uv_index_max',
  'precipitation_sum', 'precipitation_probability_max', 'wind_speed_10m_max',
  'wind_gusts_10m_max', 'wind_direction_10m_dominant',
];
const CURRENT_FIELDS = [
  'temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'is_day', 'precipitation',
  'weather_code', 'cloud_cover', 'pressure_msl', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
];

export class WeatherError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------- 缓存

const cache = new Map(); // key → { payload, expiresAt, staleUntil }

export function clearWeatherCache() {
  cache.clear();
}

function cacheKey(lat, lon) {
  return `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
}

// ---------------------------------------------------------------- 上游请求

async function fetchJson(url, timeoutMs = 9000) {
  if (config.disableExternal) {
    const err = new Error('外部网络已禁用（DISABLE_EXTERNAL=1）');
    err.code = 'EXTERNAL_DISABLED';
    throw err;
  }
  let res;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'ZhuGuang/1.0 (photography weather assistant; local study project)' },
    });
  } catch (err) {
    const e = new Error(`上游网络请求失败：${err.name === 'TimeoutError' ? '超时' : err.message}`);
    e.code = 'UPSTREAM_NETWORK';
    throw e;
  }
  if (!res.ok) {
    const e = new Error(`上游接口返回 HTTP ${res.status}`);
    e.code = 'UPSTREAM_HTTP';
    throw e;
  }
  return res.json();
}

async function fetchUpstream(lat, lon) {
  const qs = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    timezone: 'auto',
    forecast_days: '7',
  });
  const forecastUrl = `${config.openMeteoBase}/v1/forecast?${qs}&hourly=${HOURLY_FIELDS.join(',')}&daily=${DAILY_FIELDS.join(',')}&current=${CURRENT_FIELDS.join(',')}`;

  const aqQs = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    timezone: 'auto',
    forecast_days: '2',
  });
  const aqUrl = `${config.airQualityBase}/v1/air-quality?${aqQs}&current=pm2_5,pm10,us_aqi&hourly=pm2_5,us_aqi`;

  const [forecast, air] = await Promise.all([
    fetchJson(forecastUrl),
    fetchJson(aqUrl, 6000).catch(() => null), // 空气质量为可选增强项，失败不影响主流程
  ]);
  if (!forecast || !forecast.hourly || !forecast.daily || !forecast.current) {
    throw new WeatherError('上游天气数据格式异常', 502);
  }
  return { forecast, airQuality: air };
}

// ---------------------------------------------------------------- 小工具

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const r0 = (v) => Math.round(v);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const hhmm = (iso) => (iso ? iso.slice(11, 16) : '—');
const addMsLocal = (ms, off) => astro.formatLocalIso(ms, off);

// ---------------------------------------------------------------- 逐小时计算

/** 依据一小时的天气 + 太阳/月亮位置，补全派生字段（光线阶段、指数、标签） */
function deriveHour(base, offsetSec) {
  const ms = base.ts;
  const sunPos = astro.getSunPosition(ms, base.lat, base.lon);
  const moonPos = astro.getMoonPosition(ms, base.lat, base.lon);
  const illum = astro.getMoonIllumination(ms);
  const phase = astro.lightPhaseOf(sunPos.altitude);
  const info = weatherInfo(base.weatherCode);

  const h = {
    ...base,
    weatherText: info.text,
    weatherIcon: info.icon,
    sunAltitude: r1(sunPos.altitude),
    lightPhase: phase.key,
    lightPhaseName: phase.name,
  };
  const scores = computeHourScores({
    ...h,
    sun: { altitude: sunPos.altitude },
    moon: { altitude: moonPos.altitude, fraction: illum.fraction },
  });
  h.scores = scores;

  const tags = [];
  if (phase.key === 'golden') tags.push('黄金时刻');
  else if (phase.key === 'blue') tags.push('蓝调时刻');
  else if (phase.key === 'night') tags.push('天文黑夜');

  if (base.cloud <= 10) tags.push('晴空');
  else if (base.cloud <= 30) tags.push('少云');
  else if (base.cloud >= 90) tags.push('云层厚重');

  if (scores.stars >= 72) tags.push('适合拍星');
  if (scores.glow >= 72) tags.push('霞光可期');
  if (scores.moon >= 72) tags.push('适合赏月');
  if (scores.stars >= 40 && scores.stars < 72 && illum.fraction >= 0.6 && moonPos.altitude > 0) tags.push('月光偏亮');
  if (base.precipProb >= 55) tags.push('可能降水');
  if (base.windGust >= 38) tags.push('阵风较大');
  if (base.visibilityKm < 5) tags.push('能见度低');
  if (base.humidity >= 95) tags.push('湿度很高');

  return {
    time: base.time,
    ts: ms,
    date: base.time.slice(0, 10),
    hour: Number(base.time.slice(11, 13)),
    isDay: !!base.isDay,
    temperature: r1(base.temperature),
    apparentTemp: r1(base.apparentTemp),
    humidity: r0(base.humidity),
    dewPoint: r1(base.dewPoint),
    pressure: r1(base.pressure),
    precipProb: r0(base.precipProb),
    precip: r1(base.precip),
    rain: r1(base.rain),
    showers: r1(base.showers),
    snowfall: r1(base.snowfall),
    weatherCode: base.weatherCode,
    weatherText: info.text,
    weatherIcon: info.icon,
    cloud: r0(base.cloud),
    cloudLow: r0(base.cloudLow),
    cloudMid: r0(base.cloudMid),
    cloudHigh: r0(base.cloudHigh),
    visibilityKm: r1(base.visibilityKm),
    windSpeed: r1(base.windSpeed),
    windDir: r0(base.windDir),
    windDirText: astro.azimuthToCompass(base.windDir),
    windGust: r1(base.windGust),
    uv: r1(base.uv),
    sun: { altitude: r1(sunPos.altitude), azimuth: r0(sunPos.azimuth) },
    moon: {
      altitude: r1(moonPos.altitude),
      azimuth: r0(moonPos.azimuth),
      fraction: r2(illum.fraction),
      phase: r2(illum.phase),
      phaseName: illum.phaseName,
      phaseKey: illum.phaseKey,
      ageDays: r1(illum.ageDays),
      distanceKm: illum.distanceKm,
    },
    lightPhase: phase.key,
    lightPhaseName: phase.name,
    scores,
    tags: tags.slice(0, 4),
  };
}

// ---------------------------------------------------------------- 最佳窗口

const scoreText = (score) => `${gradeOf(score).text} ${score}`;

/**
 * 把有序小时按时间连续性切块，并在每块里以峰值小时为核心取“较优连续时段”
 * @param {Array} hours 已按时间升序、并按条件筛选过的小时
 * @param {string} key 指数名
 * @returns {Array} 每个可用块 { start, end, startMs, endMs, peak_time, score, grade, level, hours }
 */
function pickWindowBlocks(hours, key, { minScore = 40, ratio = 0.72 } = {}) {
  if (!hours.length) return [];
  const blocks = [];
  let cur = [];
  for (const h of hours) {
    if (cur.length && h.ts - cur[cur.length - 1].ts > HOUR_MS * 1.5) {
      blocks.push(cur);
      cur = [];
    }
    cur.push(h);
  }
  if (cur.length) blocks.push(cur);

  const out = [];
  for (const block of blocks) {
    let peakIdx = 0;
    for (let i = 1; i < block.length; i++) if (block[i].scores[key] > block[peakIdx].scores[key]) peakIdx = i;
    const peak = block[peakIdx];
    const peakScore = peak.scores[key];
    if (peakScore < minScore) continue;
    const threshold = Math.max(minScore, peakScore * ratio);
    let s = peakIdx;
    let e = peakIdx;
    while (s > 0 && block[s - 1].scores[key] >= threshold) s--;
    while (e < block.length - 1 && block[e + 1].scores[key] >= threshold) e++;
    out.push({
      start: block[s].time,
      end: addMsLocal(block[e].ts + HOUR_MS, block[e].tzOffset || 0),
      startMs: block[s].ts,
      endMs: block[e].ts + HOUR_MS,
      peak_time: peak.time,
      score: peakScore,
      grade: gradeOf(peakScore).text,
      level: gradeOf(peakScore).level,
      hours: e - s + 1,
    });
  }
  return out;
}

/** 从多个候选块里选一个：今天优先“尚未结束”的块，否则取分数最高者 */
function chooseWindow(blocks, isToday, now) {
  if (!blocks.length) return null;
  const sorted = [...blocks].sort((a, b) => b.score - a.score);
  if (isToday) {
    const upcoming = sorted.find((b) => b.endMs > now);
    if (upcoming) return upcoming;
  }
  return sorted[0];
}

/** 把窗口收边到真实的天文边界（天文黑夜 / 天文黎明 / 月升 / 月落） */
function clampWindow(win, { lo, hi, loKey, hiKey }) {
  let { startMs, endMs } = win;
  if (hiKey != null && startMs < hiKey && endMs > hiKey) endMs = hiKey;
  if (loKey != null && startMs < loKey && endMs > loKey) startMs = loKey;
  if (lo != null) startMs = Math.max(lo, startMs);
  if (hi != null) endMs = Math.min(hi, endMs);
  if (endMs <= startMs) endMs = startMs + HOUR_MS;
  return { ...win, startMs, endMs };
}

// ---------------------------------------------------------------- 组装日数据

function buildDay({ date, raw, hoursAll, lat, lon, offsetSec, isToday, now }) {
  const dayHours = hoursAll.filter((h) => h.date === date);
  const info = weatherInfo(raw.weather_code);
  const sunMs = astro.getSunTimes(date, lat, lon, offsetSec);
  const moonMs = astro.getMoonTimes(date, lat, lon, offsetSec);
  const moonDay = astro.getMoonDaySummary(date, lat, lon, offsetSec);
  const dayStartMs = astro.localDayStartUtcMs(date, offsetSec);
  const dayEndMs = dayStartMs + 24 * HOUR_MS;
  const fmt = (ms) => (ms ? astro.formatLocalIso(ms, offsetSec) : null);
  const sunTimes = {
    solarNoon: fmt(sunMs.solarNoon),
    sunrise: fmt(sunMs.sunrise),
    sunset: fmt(sunMs.sunset),
    sunriseEnd: fmt(sunMs.sunriseEnd),
    sunsetStart: fmt(sunMs.sunsetStart),
    goldenHourEnd: fmt(sunMs.goldenHourEnd),
    goldenHour: fmt(sunMs.goldenHour),
    dawn: fmt(sunMs.dawn),
    dusk: fmt(sunMs.dusk),
    nauticalDawn: fmt(sunMs.nauticalDawn),
    nauticalDusk: fmt(sunMs.nauticalDusk),
    nightEnd: fmt(sunMs.nightEnd),
    night: fmt(sunMs.night),
  };

  const avg = (arr, f) => (arr.length ? arr.reduce((a, h) => a + (h[f] || 0), 0) / arr.length : 0);

  // 给小时对象补上时区偏移，供窗口结束时间格式化
  dayHours.forEach((h) => {
    h.tzOffset = offsetSec;
  });

  // ---- 1) 朝霞 / 晚霞窗口（按太阳时刻精确定位，分数取窗口内小时的最大 glow）
  const inRange = (a, b, padMs = 1800000) => {
    const aMs = a ? sunMs[a] : null;
    const bMs = b ? sunMs[b] : null;
    if (aMs === null || bMs === null) return [];
    return dayHours.filter((h) => h.ts >= aMs - padMs && h.ts <= bMs);
  };
  const pickGlow = (hours) => {
    if (!hours.length) return null;
    const peak = hours.reduce((x, y) => (y.scores.glow > x.scores.glow ? y : x));
    if (peak.scores.glow < 30) return null;
    const g = gradeOf(peak.scores.glow);
    return { score: peak.scores.glow, grade: g.text, level: g.level, peak_time: peak.time };
  };
  const morningHours = inRange('dawn', 'goldenHourEnd');
  const eveningHours = inRange('goldenHour', 'dusk');
  const glowAM = pickGlow(morningHours);
  const glowPM = pickGlow(eveningHours);
  const sunriseWindow = glowAM && sunMs.dawn && sunMs.goldenHourEnd
    ? { ...glowAM, start: sunTimes.dawn, end: sunTimes.goldenHourEnd, startMs: sunMs.dawn, endMs: sunMs.goldenHourEnd }
    : null;
  const sunsetWindow = glowPM && sunMs.goldenHour && sunMs.dusk
    ? { ...glowPM, start: sunTimes.goldenHour, end: sunTimes.dusk, startMs: sunMs.goldenHour, endMs: sunMs.dusk }
    : null;

  // ---- 2) 星空窗口：太阳高度 <= -12° 的小时（天文薄暮之后），再按天文黑夜 / 天文黎明精确收边
  const darkHours = dayHours.filter((h) => h.sun.altitude <= -12);
  const starsBlocks = pickWindowBlocks(darkHours, 'stars', { minScore: 45 }).map((b) => {
    const c = clampWindow(b, { lo: dayStartMs, hi: dayEndMs, hiKey: sunMs.nightEnd, loKey: sunMs.night });
    return { ...c, start: fmt(c.startMs), end: fmt(c.endMs), label: '星空 / 银河' };
  });
  const starsWindow = chooseWindow(starsBlocks, isToday, now);

  // ---- 3) 赏月窗口：月亮在地平线以上且不处于白昼强光，收边到真实月升 / 月落
  const moonHours = dayHours.filter((h) => h.moon.altitude >= 0 && h.sun.altitude < 8 && h.scores.moon > 0);
  const moonBlocks = pickWindowBlocks(moonHours, 'moon', { minScore: 45 }).map((b) => {
    const c = clampWindow(b, { lo: dayStartMs, hi: dayEndMs, hiKey: moonMs.set, loKey: moonMs.rise });
    const peakHour = dayHours.find((h) => h.time === c.peak_time);
    return {
      ...c,
      start: fmt(c.startMs),
      end: fmt(c.endMs),
      label: peakHour?.moon.phaseName || '赏月',
      phaseName: peakHour?.moon.phaseName,
      fraction: peakHour?.moon.fraction,
    };
  });
  const moonWindow = chooseWindow(moonBlocks, isToday, now);

  // ---- 4) 日指数
  const maxOf = (key) => (dayHours.length ? Math.max(...dayHours.map((h) => h.scores[key])) : 0);
  const daytime = dayHours.filter((h) => h.hour >= 8 && h.hour <= 20);
  const travelAvg = daytime.length
    ? Math.round(daytime.reduce((a, h) => a + h.scores.travel, 0) / daytime.length)
    : 0;
  const glowDay = Math.max(sunriseWindow ? sunriseWindow.score : 0, sunsetWindow ? sunsetWindow.score : 0);
  const moonDayScore = moonWindow ? moonWindow.score : 0;

  const scores = {
    photo: maxOf('photo'),
    stars: maxOf('stars'),
    glow: glowDay,
    moon: moonDayScore,
    travel: travelAvg,
  };

  // ---- 5) 今日最佳拍摄窗口（在星空 / 朝霞 / 晚霞 / 赏月四个窗口里取分数最高者）
  const candidates = [];
  if (starsWindow) candidates.push({ type: 'stars', label: '星空 / 银河', ...starsWindow });
  if (sunriseWindow) candidates.push({ type: 'sunrise', label: '朝霞 / 日出', ...sunriseWindow });
  if (sunsetWindow) candidates.push({ type: 'sunset', label: '晚霞 / 日落', ...sunsetWindow });
  if (moonWindow) candidates.push({ type: 'moon', label: '赏月 / 拍月', ...moonWindow });
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0] || null;

  // ---- 6) 出行 / 拍摄建议
  const advice = [];
  const tempMax = r1(raw.temperature_2m_max);
  const tempMin = r1(raw.temperature_2m_min);
  const precipProbMax = r0(raw.precipitation_probability_max);
  if (precipProbMax >= 55) advice.push(`白天降水概率 ${precipProbMax}%，出门记得带伞`);
  else if (precipProbMax >= 30) advice.push(`局部时段可能有雨（${precipProbMax}%），建议备伞`);
  if (tempMax >= 33) advice.push(`最高 ${tempMax}℃，注意防晒补水`);
  if (tempMin <= 0) advice.push(`最低 ${tempMin}℃，早晚拍摄注意保暖防滑`);
  if (r1(raw.wind_gusts_10m_max) >= 40) advice.push(`阵风可达 ${r0(raw.wind_gusts_10m_max)} km/h，注意三脚架稳定`);
  const baseAdviceCount = advice.length;
  if (starsWindow && starsWindow.score >= 60) advice.push(`星空窗口 ${hhmm(starsWindow.start)}–${hhmm(starsWindow.end)}（${scoreText(starsWindow.score)}），适合拍星`);
  if (sunsetWindow && sunsetWindow.score >= 55) advice.push(`晚霞机会${gradeOf(sunsetWindow.score).text}：${hhmm(sunsetWindow.start)}–${hhmm(sunsetWindow.end)}`);
  if (sunriseWindow && sunriseWindow.score >= 55) advice.push(`朝霞机会${gradeOf(sunriseWindow.score).text}：${hhmm(sunriseWindow.start)}–${hhmm(sunriseWindow.end)}`);
  if (moonWindow && moonWindow.score >= 60 && moonDay.fraction >= 0.35) advice.push(`${moonDay.phaseName}赏月窗口 ${hhmm(moonWindow.start)}–${hhmm(moonWindow.end)}（${scoreText(moonWindow.score)}）`);
  const windowAdviceCount = advice.length - baseAdviceCount;
  if (windowAdviceCount === 0 && best && best.score >= 45) {
    advice.push(`今日${best.label}窗口 ${hhmm(best.start)}–${hhmm(best.end)}（${scoreText(best.score)}）`);
  }
  if (!advice.length) advice.push('天气平稳，适合日常出行与随手拍摄');

  const day = {
    date,
    weekday: astro.weekdayOf(date),
    isToday: !!isToday,
    weatherCode: Number(raw.weather_code),
    weatherText: info.text,
    weatherIcon: info.icon,
    tempMax: r1(raw.temperature_2m_max),
    tempMin: r1(raw.temperature_2m_min),
    apparentMax: r1(raw.apparent_temperature_max),
    apparentMin: r1(raw.apparent_temperature_min),
    precipProbMax,
    precipSum: r1(raw.precipitation_sum),
    uvMax: r1(raw.uv_index_max),
    windMax: r1(raw.wind_speed_10m_max),
    windGustMax: r1(raw.wind_gusts_10m_max),
    windDir: r0(raw.wind_direction_10m_dominant),
    daylightSeconds: r0(raw.daylight_duration),
    cloudAvg: r0(avg(dayHours, 'cloud')),
    cloudLowAvg: r0(avg(dayHours, 'cloudLow')),
    cloudMidAvg: r0(avg(dayHours, 'cloudMid')),
    cloudHighAvg: r0(avg(dayHours, 'cloudHigh')),
    sun: {
      solarNoon: sunTimes.solarNoon,
      sunrise: sunTimes.sunrise,
      sunriseEnd: sunTimes.sunriseEnd,
      goldenHourEnd: sunTimes.goldenHourEnd,
      goldenHour: sunTimes.goldenHour,
      sunsetStart: sunTimes.sunsetStart,
      sunset: sunTimes.sunset,
      dusk: sunTimes.dusk,
      dawn: sunTimes.dawn,
      nauticalDawn: sunTimes.nauticalDawn,
      nauticalDusk: sunTimes.nauticalDusk,
      nightEnd: sunTimes.nightEnd,
      night: sunTimes.night,
    },
    moon: {
      phase: moonDay.phase,
      fraction: moonDay.fraction,
      ageDays: moonDay.ageDays,
      phaseKey: moonDay.phaseKey,
      phaseName: moonDay.phaseName,
      waxing: moonDay.waxing,
      distanceKm: moonDay.distanceKm,
      isSupermoon: moonDay.isSupermoon,
      isMicromoon: moonDay.isMicromoon,
      moonrise: moonDay.moonrise,
      moonset: moonDay.moonset,
      alwaysUp: moonDay.alwaysUp,
      alwaysDown: moonDay.alwaysDown,
    },
    scores,
    windows: {
      sunrise: sunriseWindow,
      sunset: sunsetWindow,
      stars: starsWindow,
      moon: moonWindow,
    },
    best,
    advice: advice.slice(0, 4),
  };
  return day;
}

// ---------------------------------------------------------------- 对外主函数

/**
 * 生成完整天气 + 月相数据（带缓存与降级）
 * @param {number} lat 纬度
 * @param {number} lon 经度
 * @param {object} opts { name, days, forceRefresh }
 */
export async function getWeather(lat, lon, opts = {}) {
  const { name = '', days = 7, forceRefresh = false } = opts;
  const key = cacheKey(lat, lon);
  const now = Date.now();
  const hit = cache.get(key);

  let payload;
  let cached = false;
  let stale = false;

  if (hit && !forceRefresh && hit.expiresAt > now) {
    payload = hit.payload;
    cached = true;
  } else {
    try {
      const raw = await fetchUpstream(lat, lon);
      payload = buildWeatherPayload(raw, { lat, lon, now });
      payload.location.name = name || payload.location.name;
      cache.set(key, {
        payload,
        expiresAt: now + config.weatherCacheTtlMs,
        staleUntil: now + config.weatherStaleTtlMs,
      });
    } catch (err) {
      if (hit && hit.staleUntil > now) {
        payload = hit.payload;
        cached = true;
        stale = true;
      } else {
        const status = err.code === 'EXTERNAL_DISABLED' ? 503 : 502;
        throw new WeatherError(err.message || '天气服务暂不可用', status);
      }
    }
  }

  const out = { ...payload, location: { ...payload.location, name: name || payload.location.name }, cached, stale };
  if (days && days > 0 && days < out.daily.length) out.daily = out.daily.slice(0, days);
  out.today = out.daily[0];
  return out;
}

/**
 * 纯函数：由上游原始数据组装业务响应（便于单元测试注入固定数据）
 * @param {{forecast: object, airQuality: object|null}} raw
 */
export function buildWeatherPayload(raw, { lat, lon, now = Date.now() } = {}) {
  const f = raw.forecast;
  const offsetSec = num(f.utc_offset_seconds, 0);
  const H = f.hourly;
  const D = f.daily;
  const C = f.current || {};

  const count = H.time.length;
  // 1) 逐小时基础字段
  const baseHours = [];
  for (let i = 0; i < count; i++) {
    const localTime = H.time[i]; // "YYYY-MM-DDTHH:mm"（当地时间）
    const ts = Date.parse(`${localTime}:00Z`) - offsetSec * 1000;
    const code = num(H.weather_code[i], 0);
    baseHours.push({
      lat,
      lon,
      time: localTime,
      ts,
      weatherCode: code,
      isDay: num(H.is_day[i], 1),
      temperature: num(H.temperature_2m[i]),
      apparentTemp: num(H.apparent_temperature[i]),
      humidity: num(H.relative_humidity_2m[i]),
      dewPoint: num(H.dew_point_2m[i]),
      pressure: num(H.pressure_msl[i]),
      precipProb: num(H.precipitation_probability[i]),
      precip: num(H.precipitation[i]),
      rain: num(H.rain[i]),
      showers: num(H.showers[i]),
      snowfall: num(H.snowfall[i]),
      cloud: num(H.cloud_cover[i]),
      cloudLow: num(H.cloud_cover_low[i]),
      cloudMid: num(H.cloud_cover_mid[i]),
      cloudHigh: num(H.cloud_cover_high[i]),
      visibilityKm: num(H.visibility[i]) / 1000,
      windSpeed: num(H.wind_speed_10m[i]),
      windDir: num(H.wind_direction_10m[i]),
      windGust: num(H.wind_gusts_10m[i]),
      uv: num(H.uv_index[i]),
    });
  }

  // 2) 逐小时派生字段（天文 + 指数 + 标签）
  const hourly = baseHours.map((b) => deriveHour(b, offsetSec));

  // 3) 当前天气：以 current 为准，云层分层 / 能见度 / 紫外线等取最近一小时
  const curTime = C.time || hourly[0].time;
  const curTs = Date.parse(`${curTime.slice(0, 16)}:00Z`) - offsetSec * 1000;
  let nearest = hourly[0];
  for (const h of hourly) {
    if (Math.abs(h.ts - curTs) < Math.abs(nearest.ts - curTs)) nearest = h;
  }
  const curCode = num(C.weather_code, nearest.weatherCode);
  const curInfo = weatherInfo(curCode);
  const curBase = {
    ...baseHours[hourly.indexOf(nearest)],
    time: curTime.slice(0, 16),
    ts: curTs,
    weatherCode: curCode,
    isDay: num(C.is_day, nearest.isDay),
    temperature: num(C.temperature_2m, nearest.temperature),
    apparentTemp: num(C.apparent_temperature, nearest.apparentTemp),
    humidity: num(C.relative_humidity_2m, nearest.humidity),
    pressure: num(C.pressure_msl, nearest.pressure),
    precip: num(C.precipitation, nearest.precip),
    cloud: num(C.cloud_cover, nearest.cloud),
    windSpeed: num(C.wind_speed_10m, nearest.windSpeed),
    windDir: num(C.wind_direction_10m, nearest.windDir),
    windGust: num(C.wind_gusts_10m, nearest.windGust),
  };
  const curDerived = deriveHour(curBase, offsetSec);

  // 空气质量（当前）
  const air = raw.airQuality;
  let aq = null;
  if (air && air.current) {
    aq = {
      pm2_5: air.current.pm2_5 ?? null,
      pm10: air.current.pm10 ?? null,
      us_aqi: air.current.us_aqi ?? null,
    };
  }
  const current = {
    ...curDerived,
    weatherText: curInfo.text,
    weatherIcon: curInfo.icon,
    time: curTime.slice(0, 16),
    air: aq,
  };
  delete current.lat;
  delete current.lon;

  // 4) 逐日数据
  const todayStr = astro.dateStrLocal(now, offsetSec);
  const dailyRaw = [];
  for (let i = 0; i < D.time.length; i++) {
    dailyRaw.push({
      date: D.time[i],
      weather_code: D.weather_code[i],
      temperature_2m_max: D.temperature_2m_max[i],
      temperature_2m_min: D.temperature_2m_min[i],
      apparent_temperature_max: D.apparent_temperature_max[i],
      apparent_temperature_min: D.apparent_temperature_min[i],
      uv_index_max: D.uv_index_max[i],
      precipitation_sum: D.precipitation_sum[i],
      precipitation_probability_max: D.precipitation_probability_max[i],
      wind_speed_10m_max: D.wind_speed_10m_max[i],
      wind_gusts_10m_max: D.wind_gusts_10m_max[i],
      wind_direction_10m_dominant: D.wind_direction_10m_dominant[i],
      daylight_duration: D.daylight_duration[i],
    });
  }
  const daily = dailyRaw.map((rawDay, i) =>
    buildDay({
      date: rawDay.date,
      raw: rawDay,
      hoursAll: hourly,
      lat,
      lon,
      offsetSec,
      isToday: rawDay.date === todayStr || (!todayStr && i === 0),
      now,
    })
  );
  // 若上游时区与服务器日期错位导致没有 isToday，则把第一天标为今天
  if (!daily.some((d) => d.isToday) && daily.length) daily[0].isToday = true;

  // 5) 30 天月相日历
  const startDate = daily[0]?.date || todayStr;
  const moonCalendar = [];
  for (let i = 0; i < 30; i++) {
    const date = astro.addDaysStr(startDate, i);
    const s = astro.getMoonDaySummary(date, lat, lon, offsetSec);
    moonCalendar.push({
      ...s,
      isToday: i === 0,
      note: s.isSupermoon ? '超级月亮' : s.isMicromoon ? '微月' : s.phaseKey === 'full' ? '满月' : s.phaseKey === 'new' ? '新月' : '',
    });
  }

  // 去掉逐小时里的内部字段，缩减响应体积
  const hourlyOut = hourly.map(({ lat: _lat, lon: _lon, tzOffset: _tz, ...rest }) => rest);

  return {
    generated_at: new Date(now).toISOString(),
    updated_at: astro.formatLocalIso(now, offsetSec),
    source: 'open-meteo',
    location: {
      name: '',
      latitude: num(f.latitude, lat),
      longitude: num(f.longitude, lon),
      elevation: num(f.elevation, 0),
      timezone: f.timezone || '',
      timezone_abbreviation: f.timezone_abbreviation || '',
      utc_offset_seconds: offsetSec,
    },
    current,
    hourly: hourlyOut,
    daily,
    today: daily[0],
    moon_calendar: moonCalendar,
  };
}
