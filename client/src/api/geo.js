/**
 * api/geo.js —— 城市搜索 / 逆地理
 */
import { http } from '../utils/request'

/** 内置常用城市 */
export function fetchCities() {
  return http.get('/api/geo/cities')
}

/** 城市搜索 */
export function searchCity(q) {
  return http.get('/api/geo/search', { q })
}

/** 坐标逆地理 */
export function reverseGeocode(lat, lon) {
  return http.get('/api/geo/reverse', { lat, lon })
}
