/**
 * api/lightPollution.js —— 光污染 / 暗夜等级接口
 */
import { http } from '../utils/request'

/** 夜间灯光图层列表 */
export function fetchLightLayers() {
  return http.get('/api/lightpollution/layers')
}

/** 某经纬度光污染等级（Bortle + SQM + 中国暗夜等级） */
export function fetchLightLevel(lat, lon) {
  return http.get('/api/lightpollution/level', { lat, lon })
}
