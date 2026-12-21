/**
 * local/engine/astro.js —— 本机离线模式的天文计算（太阳/月亮位置、月相、升落）
 *
 * 说明：与 server/src/services/astro.js 保持同一套实现（纯 JS，依赖 astronomy-engine），
 * 让 APK 在没有后端服务器时也能在手机本地算出月相日历、日出日落与拍摄窗口。
 * 修改算法时请同步更新 server 与 client 两处。
 */
/**
 * astro.js —— 太阳 / 月亮天文计算封装（基于开源星历库 astronomy-engine）
 *
 * astronomy-engine 采用 Meeus 高精度星历算法（MIT 协议，纯 JS，无原生依赖），
 * 太阳升落精度约 ±1 分钟、月亮升落约 ±2 分钟、月相照度误差 < 1%，
 * 满足摄影窗口规划需要。本模块把星历结果统一换算为“当地日期时间”，
 * 不依赖服务器所在时区（Open-Meteo 返回的时区偏移由调用方传入）。
 *
 * 术语：
 *  - altitude 高度角（度，含大气折射）；azimuth 方位角（正北 0°，顺时针 0~360）
 *  - phase 相位 0~1：0 新月、0.25 上弦、0.5 满月、0.75 下弦
 *  - fraction 被照亮比例 0~1
 */
import * as Astronomy from 'astronomy-engine';

const DEG = 180 / Math.PI;
const DAY_MS = 86400000;
const SYNODIC_MONTH = 29.530588853; // 朔望月（天）
const KM_PER_AU = 149597870.7;
const { Body, Observer, Equator, Horizon, Illumination, MoonPhase, SearchRiseSet, SearchAltitude, SearchHourAngle, GeoVector } = Astronomy;

// ---------------------------------------------------------------- 时间工具

export function localDayStartUtcMs(dateStr, offsetSec) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - offsetSec * 1000;
}

/** 毫秒时间戳 → 当地 "YYYY-MM-DDTHH:mm"（与 Open-Meteo 返回格式一致） */
export function formatLocalIso(ms, offsetSec) {
  return new Date(ms + offsetSec * 1000).toISOString().slice(0, 16);
}

export function dateStrLocal(ms, offsetSec) {
  return new Date(ms + offsetSec * 1000).toISOString().slice(0, 10);
}

export function addDaysStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function makeObserver(lat, lon) {
  return new Observer(Math.max(-89.5, Math.min(89.5, lat)), lon, 0);
}

// ---------------------------------------------------------------- 位置计算

function horizontal(body, ms, lat, lon) {
  const date = new Date(ms);
  const obs = makeObserver(lat, lon);
  const eq = Equator(body, date, obs, true, true);
  const hor = Horizon(date, obs, eq.ra, eq.dec, 'normal');
  return { altitude: hor.altitude, azimuth: (hor.azimuth + 360) % 360 };
}

/** 太阳位置（度）：altitude 高度角、azimuth 方位角（正北 0 顺时针） */
export function getSunPosition(ms, lat, lon) {
  return horizontal(Body.Sun, ms, lat, lon);
}

/** 月亮位置（度）与地心距离（km） */
export function getMoonPosition(ms, lat, lon) {
  const pos = horizontal(Body.Moon, ms, lat, lon);
  const vec = GeoVector(Body.Moon, new Date(ms), true);
  return { altitude: pos.altitude, azimuth: pos.azimuth, distanceKm: Math.round(vec.Length() * KM_PER_AU) };
}

// ---------------------------------------------------------------- 月相

/** 相位 0~1 → 中文月相名称与图标键 */
export function moonPhaseName(phase) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p >= 0.97) return { key: 'new', name: '新月' };
  if (p < 0.22) return { key: 'waxing-crescent', name: '娥眉月' };
  if (p < 0.28) return { key: 'first-quarter', name: '上弦月' };
  if (p < 0.47) return { key: 'waxing-gibbous', name: '盈凸月' };
  if (p < 0.53) return { key: 'full', name: '满月' };
  if (p < 0.72) return { key: 'waning-gibbous', name: '亏凸月' };
  if (p < 0.78) return { key: 'last-quarter', name: '下弦月' };
  return { key: 'waning-crescent', name: '残月' };
}

/**
 * 月相光照信息
 * @returns fraction 被照亮比例；phase 相位 0~1（0 新月 / 0.5 满月）；phaseAngle 月相角 0~360°；
 *          ageDays 月龄；waxing 是否盈月；phaseKey / phaseName；distanceKm 地月距离
 */
export function getMoonIllumination(ms) {
  const date = new Date(ms);
  const phaseAngle = ((MoonPhase(date) % 360) + 360) % 360; // 日月黄经差：0 新月、90 上弦、180 满月、270 下弦
  const phase = phaseAngle / 360;
  const ill = Illumination(Body.Moon, date);
  const fraction = Math.max(0, Math.min(1, ill.phase_fraction));
  const info = moonPhaseName(phase);
  const vec = GeoVector(Body.Moon, date, true);
  return {
    fraction,
    phase,
    phaseAngle,
    ageDays: phase * SYNODIC_MONTH,
    waxing: phaseAngle < 180,
    phaseKey: info.key,
    phaseName: info.name,
    distanceKm: Math.round(vec.Length() * KM_PER_AU),
  };
}

// ---------------------------------------------------------------- 升落与晨昏搜索

function withinDay(t, dayStart, dayEnd) {
  if (!t) return null;
  // SearchRiseSet / SearchAltitude 返回 AstroTime（.date 为 Date）；SearchHourAngle 返回 { time, hor }
  const astro = t.time ? t.time : t;
  const date = astro instanceof Date ? astro : astro.date instanceof Date ? astro.date : null;
  if (!date) return null;
  const ms = date.getTime();
  return ms >= dayStart && ms < dayEnd ? Math.round(ms) : null;
}

function searchRiseSet(body, obs, direction, dayStart) {
  try {
    const t = SearchRiseSet(body, obs, direction, new Date(dayStart - 60 * 1000), 1.2);
    return withinDay(t, dayStart, dayStart + DAY_MS);
  } catch {
    return null;
  }
}

function searchAlt(obs, direction, dayStart, altitude) {
  try {
    const t = SearchAltitude(Body.Sun, obs, direction, new Date(dayStart - 60 * 1000), 1.2, altitude);
    return withinDay(t, dayStart, dayStart + DAY_MS);
  } catch {
    return null;
  }
}

/**
 * 某“当地日期”的太阳时刻表（毫秒时间戳；极昼/极夜或当日不发生时对应字段为 null）
 * sunrise/sunset：太阳上缘与地平线相切（含折射）
 * sunriseEnd/sunsetStart：太阳高度 -0.3°
 * goldenHourEnd/goldenHour：太阳高度 +6°（早晨黄金时刻结束 / 傍晚黄金时刻开始）
 * dawn/dusk：民用晨昏 -6°；nauticalDawn/nauticalDusk：航海晨昏 -12°；nightEnd/night：天文黑夜 -18°
 * solarNoon：太阳上中天（真太阳时正午）
 */
export function getSunTimes(dateStr, lat, lon, offsetSec) {
  const dayStart = localDayStartUtcMs(dateStr, offsetSec);
  const obs = makeObserver(lat, lon);
  if (dayStart) {
    let transit = null;
    try {
      transit = withinDay(SearchHourAngle(Body.Sun, obs, 0, new Date(dayStart - 60 * 1000), +1), dayStart, dayStart + DAY_MS);
    } catch {
      transit = null;
    }
    return {
      solarNoon: transit,
      sunrise: searchRiseSet(Body.Sun, obs, +1, dayStart),
      sunset: searchRiseSet(Body.Sun, obs, -1, dayStart),
      sunriseEnd: searchAlt(obs, +1, dayStart, -0.3),
      sunsetStart: searchAlt(obs, -1, dayStart, -0.3),
      goldenHourEnd: searchAlt(obs, +1, dayStart, 6),
      goldenHour: searchAlt(obs, -1, dayStart, 6),
      dawn: searchAlt(obs, +1, dayStart, -6),
      dusk: searchAlt(obs, -1, dayStart, -6),
      nauticalDawn: searchAlt(obs, +1, dayStart, -12),
      nauticalDusk: searchAlt(obs, -1, dayStart, -12),
      nightEnd: searchAlt(obs, +1, dayStart, -18),
      night: searchAlt(obs, -1, dayStart, -18),
    };
  }
  return {};
}

/**
 * 某“当地日期”的月出 / 月落时刻（毫秒时间戳）
 * @returns { rise, set, alwaysUp, alwaysDown }
 */
export function getMoonTimes(dateStr, lat, lon, offsetSec) {
  const dayStart = localDayStartUtcMs(dateStr, offsetSec);
  const obs = makeObserver(lat, lon);
  let rise = null;
  let set = null;
  try {
    rise = searchRiseSet(Body.Moon, obs, +1, dayStart);
    set = searchRiseSet(Body.Moon, obs, -1, dayStart);
  } catch {
    /* 极区极端情况 */
  }
  if (rise === null && set === null) {
    // 判断是“整日在地平线上”还是“整日在地平线下”
    const midAlt = getMoonPosition(dayStart + 12 * 3600000, lat, lon).altitude;
    const up = midAlt > 0;
    return { rise: null, set: null, alwaysUp: up, alwaysDown: !up };
  }
  return { rise, set, alwaysUp: false, alwaysDown: false };
}

/**
 * 30 天月相日历用的“当日摘要”：相位按当地 20:00 计算
 */
export function getMoonDaySummary(dateStr, lat, lon, offsetSec) {
  const dayStart = localDayStartUtcMs(dateStr, offsetSec);
  const evening = dayStart + 20 * 3600000;
  const ill = getMoonIllumination(evening);
  const times = getMoonTimes(dateStr, lat, lon, offsetSec);
  return {
    date: dateStr,
    weekday: weekdayOf(dateStr),
    phase: Number(ill.phase.toFixed(4)),
    fraction: Number(ill.fraction.toFixed(4)),
    ageDays: Number(ill.ageDays.toFixed(1)),
    phaseKey: ill.phaseKey,
    phaseName: ill.phaseName,
    waxing: ill.waxing,
    distanceKm: ill.distanceKm,
    isSupermoon: ill.fraction >= 0.97 && ill.distanceKm <= 360000,
    isMicromoon: ill.fraction >= 0.97 && ill.distanceKm >= 405000,
    moonrise: times.rise ? formatLocalIso(times.rise, offsetSec) : null,
    moonset: times.set ? formatLocalIso(times.set, offsetSec) : null,
    alwaysUp: times.alwaysUp,
    alwaysDown: times.alwaysDown,
  };
}

// ---------------------------------------------------------------- 光线阶段与方位

/**
 * 根据太阳高度角划分拍摄光线阶段
 * day 白昼 | golden 黄金时刻（-0.833°~6°）| blue 蓝调时刻（-6°~-0.833°）
 * twilight 天文薄暮（-18°~-6°）| night 天文黑夜（<-18°）
 */
export function lightPhaseOf(sunAltitude) {
  if (sunAltitude >= 6) return { key: 'day', name: '白昼' };
  if (sunAltitude >= -0.833) return { key: 'golden', name: '黄金时刻' };
  if (sunAltitude >= -6) return { key: 'blue', name: '蓝调时刻' };
  if (sunAltitude >= -18) return { key: 'twilight', name: '薄暮' };
  return { key: 'night', name: '天文黑夜' };
}

/** 方位角 → 八方位中文 */
export function azimuthToCompass(az) {
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round((((az % 360) + 360) % 360) / 45) % 8];
}

export { DEG };
