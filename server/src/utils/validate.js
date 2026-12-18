/**
 * validate.js —— 轻量参数校验与统一错误类型
 */

export class ApiError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requireString(value, field, { min = 1, max = 200 } = {}) {
  if (typeof value !== 'string') throw new ApiError(`${field}不能为空`);
  const s = value.trim();
  if (s.length < min) throw new ApiError(`${field}不能少于 ${min} 个字符`);
  if (s.length > max) throw new ApiError(`${field}不能超过 ${max} 个字符`);
  return s;
}

export function optionalString(value, field, { max = 500, def = '' } = {}) {
  if (value === undefined || value === null) return def;
  if (typeof value !== 'string') throw new ApiError(`${field}格式不正确`);
  const s = value.trim();
  if (s.length > max) throw new ApiError(`${field}不能超过 ${max} 个字符`);
  return s;
}

export function requireNumber(value, field, { min = -Infinity, max = Infinity } = {}) {
  const n = typeof value === 'number' ? value : Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(n)) {
    throw new ApiError(`${field}必须是数字`);
  }
  if (n < min || n > max) throw new ApiError(`${field}需在 ${min} ~ ${max} 之间`);
  return n;
}

export function requireInt(value, field, opts = {}) {
  const n = requireNumber(value, field, opts);
  if (!Number.isInteger(n)) throw new ApiError(`${field}必须是整数`);
  return n;
}

export function requireEnum(value, field, allowed, { def } = {}) {
  if ((value === undefined || value === null || value === '') && def !== undefined) return def;
  if (!allowed.includes(value)) throw new ApiError(`${field}只能是：${allowed.join(' / ')}`);
  return value;
}

export function requireLatLon(lat, lon) {
  const latitude = requireNumber(lat, '纬度 latitude', { min: -90, max: 90 });
  const longitude = requireNumber(lon, '经度 longitude', { min: -180, max: 180 });
  return { latitude, longitude };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function requireDate(value, field = '日期') {
  if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new ApiError(`${field}格式应为 YYYY-MM-DD`);
  }
  return value;
}

export function requireTime(value, field = '时间') {
  if (typeof value !== 'string' || !TIME_RE.test(value)) {
    throw new ApiError(`${field}格式应为 HH:mm（24 小时制）`);
  }
  return value;
}

/** 解析分页参数 */
export function parsePaging(query, { defaultLimit = 50, maxLimit = 200 } = {}) {
  const limit = Math.min(maxLimit, Math.max(1, Number(query.limit) || defaultLimit));
  const offset = Math.max(0, Number(query.offset) || 0);
  return { limit, offset };
}
