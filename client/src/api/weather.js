/**
 * api/weather.js —— 天气 / 月相 / 云图接口
 */
import { http } from '../utils/request'

/** 核心天气接口：当前 + 逐小时 + 逐日 + 30 天月相 */
export function fetchWeather({ lat, lon, name = '', days = 7, refresh = 0 }) {
  return http.get('/api/weather', {
    lat,
    lon,
    name,
    days,
    refresh,
  })
}

/** 轻量月相日历（离线可用） */
export function fetchMoonCalendar({ lat, lon, days = 30, date = '', tz }) {
  return http.get('/api/moon', { lat, lon, days, date, tz })
}

/** 云图图层列表（NASA GIBS / 风云 / 雷达）—— 首次探测较慢，用长超时 */
export function fetchMapLayers() {
  return http.get('/api/map/layers', null, { timeout: 60000 })
}
