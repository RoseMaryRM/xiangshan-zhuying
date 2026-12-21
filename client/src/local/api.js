/**
 * local/api.js —— 本机离线模式的「本地接口路由器」
 *
 * 设计思路：
 *  - APK 独立运行（未配置远程服务器）时，request.js 不再发 HTTP 请求，而是把 /api/* 交给这里处理，
 *    页面拿到的数据结构与后端完全一致，所以所有页面代码无需改动；
 *  - 能本地算的全部本地算：
 *      · /api/weather、/api/moon → local/engine/weather.js + astro.js（Open-Meteo 跨域直连 + astronomy-engine 本地星历）
 *      · /api/geo/*              → local/engine/geo.js（内置 39 城 + Open-Meteo Geocoding + BigDataCloud 逆地理）
 *      · /api/map/layers         → local/engine/mapLayers.js（NASA GIBS 直连地址，Image 探测可用日期）
 *      · /api/auth/*、/api/users/me* → local/store.js（手机本地存储的账号与资料）
 *  - 兼容旧浏览器/旧 WebView：补齐 AbortSignal.timeout（Open-Meteo 请求超时用）。
 */
import * as astro from './engine/astro.js'
import { getWeather, WeatherError } from './engine/weather.js'
import { POPULAR_CITIES, searchCities, reverseGeocode } from './engine/geo.js'
import { getMapLayers } from './engine/mapLayers.js'
import {
  ensureLocalSeed,
  register,
  login,
  userFromToken,
  updateUser,
  changePassword,
  localStats,
  publicUser,
} from './store.js'

// 旧版 WebView 没有 AbortSignal.timeout，用 AbortController 兜底
if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout !== 'function') {
  AbortSignal.timeout = (ms) => {
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), ms)
    return ctrl.signal
  }
}

function localError(message, status = 400, code = '') {
  const err = new Error(message)
  err.statusCode = status
  err.code = code
  return err
}

function requireLatLon(lat, lon) {
  const latitude = Number(lat)
  const longitude = Number(lon)
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw localError('纬度不合法')
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw localError('经度不合法')
  return { latitude, longitude }
}

function requireUser(token) {
  const user = userFromToken(token)
  if (!user) throw localError('请先登录', 401, 'UNAUTHORIZED')
  return user
}

/** 把 params 对象与 URL 上的 query 合并成普通对象 */
function parseQuery(url, params) {
  const out = {}
  const qIndex = url.indexOf('?')
  if (qIndex >= 0) {
    const qs = url.slice(qIndex + 1)
    for (const pair of qs.split('&')) {
      if (!pair) continue
      const [k, v = ''] = pair.split('=')
      out[decodeURIComponent(k)] = decodeURIComponent(v)
    }
  }
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') out[k] = v
    }
  }
  return out
}

async function handleWeather(query) {
  const { latitude, longitude } = requireLatLon(query.lat, query.lon)
  const name = typeof query.name === 'string' ? query.name.slice(0, 60) : ''
  const days = Math.min(7, Math.max(1, Number(query.days) || 7))
  const refresh = query.refresh === 1 || query.refresh === '1' || query.refresh === 'true'
  try {
    return await getWeather(latitude, longitude, { name, days, forceRefresh: refresh })
  } catch (err) {
    if (err instanceof WeatherError) throw localError(err.message, err.status || 502, 'WEATHER_UNAVAILABLE')
    throw localError(err.message || '天气服务暂不可用', 502, 'WEATHER_UNAVAILABLE')
  }
}

function handleMoon(query) {
  const { latitude, longitude } = requireLatLon(query.lat, query.lon)
  const days = Math.min(60, Math.max(1, Number(query.days) || 30))
  const days158 = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  const startDate =
    typeof query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : days158
  const offsetSec = Number.isFinite(Number(query.tz)) && query.tz !== undefined ? Number(query.tz) : 28800
  const items = []
  for (let i = 0; i < days; i++) {
    const date = astro.addDaysStr(startDate, i)
    const s = astro.getMoonDaySummary(date, latitude, longitude, offsetSec)
    items.push({
      ...s,
      isToday: i === 0,
      note: s.isSupermoon
        ? '超级月亮'
        : s.isMicromoon
          ? '微月'
          : s.phaseKey === 'full'
            ? '满月'
            : s.phaseKey === 'new'
              ? '新月'
              : '',
    })
  }
  return { start_date: startDate, timezone_offset_seconds: offsetSec, items }
}

/**
 * 本地接口入口：与 fetch 类似的语义——成功 resolve 响应体，失败 reject 带 statusCode / code 的 Error
 * @param {object} opts { method, url, params, data, token }
 */
export async function localRequest({ method = 'GET', url = '', params = null, data = null, token = '' } = {}) {
  ensureLocalSeed()
  const m = String(method || 'GET').toUpperCase()
  const path = String(url || '').split('?')[0]
  const query = parseQuery(url, params)
  const body = data && typeof data === 'object' ? data : {}

  // ---------- 认证 ----------
  if (m === 'POST' && path === '/api/auth/register') return register(body)
  if (m === 'POST' && path === '/api/auth/login') return login(body)

  // ---------- 个人资料 ----------
  if (path === '/api/users/me') {
    const user = requireUser(token)
    if (m === 'GET') return { user: publicUser(user), stats: localStats() }
    if (m === 'PUT') return { user: updateUser(user, body) }
  }
  if (path === '/api/users/me/password' && m === 'PUT') {
    const user = requireUser(token)
    return changePassword(user, body.old_password, body.new_password)
  }

  // ---------- 地理 ----------
  if (m === 'GET' && path === '/api/geo/cities') return { items: POPULAR_CITIES }
  if (m === 'GET' && path === '/api/geo/search') {
    const items = await searchCities(typeof query.q === 'string' ? query.q : '')
    return { items }
  }
  if (m === 'GET' && path === '/api/geo/reverse') {
    const { latitude, longitude } = requireLatLon(query.lat, query.lon)
    const place = await reverseGeocode(latitude, longitude)
    return { place: { ...place, latitude, longitude } }
  }

  // ---------- 天时 ----------
  if (m === 'GET' && path === '/api/weather') return handleWeather(query)
  if (m === 'GET' && path === '/api/moon') return handleMoon(query)

  // ---------- 云图 ----------
  if (m === 'GET' && path === '/api/map/layers') return getMapLayers()
  if (m === 'GET' && path === '/api/map/warm') return { ok: true, local: true }

  throw localError(`本机模式暂不支持该接口：${m} ${path}`, 404, 'NOT_FOUND')
}
