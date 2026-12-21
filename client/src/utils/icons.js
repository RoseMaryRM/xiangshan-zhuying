/**
 * utils/icons.js —— 机能简约风线性图标库（24×24 网格 / 单色描边，跟随 currentColor）
 *
 * 图元描述紧凑数组，由 components/AppIcon.vue 渲染为内联 SVG：
 *   ['p', d]               描边路径
 *   ['f', d]               填充路径
 *   ['c', cx, cy, r, 'f']  圆（带 'f' 为填充）
 *   ['l', x1, y1, x2, y2]  直线
 *   ['r', x, y, w, h]      矩形
 */

const SUN_RAYS =
  'M12 3v3M12 18v3M3 12h3M18 12h3M5.64 5.64l2.12 2.12M16.24 16.24l2.12 2.12M18.36 5.64l-2.12 2.12M7.76 16.24l-2.12 2.12'

/** 标准云朵轮廓（左下角 x,y，宽约 15、高约 8.5） */
const cloud = (x, y) =>
  `M${x} ${y}h10.5a3.5 3.5 0 0 0 0-7 5.2 5.2 0 0 0-10-1.5 4 4 0 0 0-.5 8.5z`

export const ICONS = {
  // ───────────────────────── 通用操作
  'chevron-right': [['p', 'M9 5l7 7-7 7']],
  'chevron-down': [['p', 'M5 9l7 7 7-7']],
  'chevron-up': [['p', 'M5 15l7-7 7 7']],
  'arrow-left': [['p', 'M19 12H5M11 6l-6 6 6 6']],
  'arrow-up-right': [['p', 'M7 17L17 7M8 7h9v9']],
  close: [['p', 'M6 6l12 12M18 6L6 18']],
  plus: [['p', 'M12 5v14M5 12h14']],
  minus: [['p', 'M5 12h14']],
  search: [['c', 11, 11, 6], ['p', 'M20 20l-4.2-4.2']],
  pin: [['p', 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z'], ['c', 12, 10, 2.5]],
  crosshair: [
    ['c', 12, 12, 6],
    ['p', 'M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5'],
    ['f', 'M11 11h2v2h-2z'],
  ],
  sun: [['c', 12, 12, 4], ['p', SUN_RAYS]],
  moon: [['p', 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z']],
  refresh: [
    ['p', 'M20 11a8 8 0 0 0-14.1-4.4L4 8.5M4 4v4.5h4.5'],
    ['p', 'M4 13a8 8 0 0 0 14.1 4.4L20 15.5M20 20v-4.5h-4.5'],
  ],

  // ───────────────────────── 账号 / 登录
  lock: [
    ['r', 4.5, 10.5, 15, 9.5],
    ['p', 'M8 10.5V7.5a4 4 0 0 1 8 0v3'],
    ['c', 12, 15.2, 1.1, 'f'],
  ],
  key: [
    ['c', 8, 15, 4],
    ['p', 'M10.8 12.2L19 4M15.5 7.5l2.5 2.5M18 5l2 2'],
  ],
  eye: [
    ['p', 'M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z'],
    ['c', 12, 12, 2.8],
  ],
  'eye-off': [
    ['p', 'M4 4l16 16'],
    ['p', 'M9.2 5.9A9.6 9.6 0 0 1 12 5.8c5.8 0 9.2 6.2 9.2 6.2a17 17 0 0 1-2.7 3.5M6.4 7.4A17 17 0 0 0 2.8 12s3.4 6.2 9.2 6.2c1 0 1.9-.2 2.7-.4'],
    ['p', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
  ],
  logout: [
    ['p', 'M14 4.5H5.5V19.5H14'],
    ['p', 'M10.5 12h9M16.5 9l3 3-3 3'],
  ],
  edit: [
    ['p', 'M4 20l1-4.2L16.2 4.6l3.2 3.2L8.2 19z'],
    ['p', 'M13.8 7l3.2 3.2'],
  ],
  check: [['p', 'M5 12.5l4.5 4.5L19 7.5']],

  // ───────────────────────── 指数 / 功能
  camera: [
    ['p', 'M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20V19H4z'],
    ['c', 12, 13.5, 3.2],
  ],
  sparkle: [
    ['p', 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z'],
    ['p', 'M19.5 3.5v3M18 5h3'],
  ],
  sunrise: [
    ['p', 'M4 18h16'],
    ['p', 'M7.5 18a4.5 4.5 0 0 1 9 0'],
    ['p', 'M12 4v5M9.5 6.5L12 4l2.5 2.5'],
    ['p', 'M4.5 12.5l2 1.4M19.5 12.5l-2 1.4'],
  ],
  compass: [
    ['c', 12, 12, 8.5],
    ['p', 'M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4z'],
  ],
  calendar: [
    ['r', 3.5, 5.5, 17, 15],
    ['p', 'M3.5 10.5h17M8 3.5v4M16 3.5v4'],
  ],
  info: [
    ['c', 12, 12, 8.5],
    ['p', 'M12 11v6'],
    ['c', 12, 7.4, 1, 'f'],
  ],
  user: [
    ['c', 12, 8.5, 3.5],
    ['p', 'M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6'],
  ],
  layers: [
    ['p', 'M12 3.5L20.5 8 12 12.5 3.5 8z'],
    ['p', 'M3.5 12l8.5 4.5 8.5-4.5'],
    ['p', 'M3.5 16l8.5 4.5 8.5-4.5'],
  ],
  map: [
    ['p', 'M3 6.5l6-2 6 2 6-2v13l-6 2-6-2-6 2z'],
    ['p', 'M9 4.5v13M15 6.5v13'],
  ],
  globe: [
    ['c', 12, 12, 8.5],
    ['p', 'M3.5 12h17'],
    ['p', 'M12 3.5c3 2.6 3 14.4 0 17M12 3.5c-3 2.6-3 14.4 0 17'],
  ],
  cloud: [['p', cloud(4.5, 19.5)]],

  // ───────────────────────── 天气
  'weather-clear': [['c', 12, 12, 4], ['p', SUN_RAYS]],
  'weather-mainly-clear': [
    ['c', 8.5, 8.5, 2.6],
    ['p', 'M8.5 3.2v2M3.2 8.5h2M4.5 4.5l1.4 1.4M12.5 4.5l-1.4 1.4'],
    ['p', cloud(8, 20)],
  ],
  'weather-partly-cloudy': [
    ['c', 16.5, 7.5, 2.2],
    ['p', 'M16.5 2.5v1.8M21 7.5h-1.8M20 4l-1.3 1.3'],
    ['p', cloud(4.5, 19.5)],
  ],
  'weather-overcast': [
    ['p', 'M13.5 12.5h3.2a2.9 2.9 0 0 0 .2-5.8A4.1 4.1 0 0 0 9.9 5.8'],
    ['p', cloud(4.5, 19.5)],
  ],
  'weather-fog': [['p', 'M4 7h16M6.5 11.5h11M4 16h16M8 20.5h8']],
  'weather-drizzle': [
    ['p', cloud(4.5, 15.5)],
    ['p', 'M8 18l-.9 2.2M12.2 18l-.9 2.2M16.4 18l-.9 2.2'],
  ],
  'weather-rain': [
    ['p', cloud(4.5, 15.5)],
    ['p', 'M8.2 18l-1.3 3.4M12.4 18l-1.3 3.4M16.6 18l-1.3 3.4'],
  ],
  'weather-snow': [
    ['p', cloud(4.5, 15.5)],
    ['p', 'M8 18.2v2.6M6.7 19.5h2.6M12.4 18.2v2.6M11.1 19.5h2.6M16.8 18.2v2.6M15.5 19.5h2.6'],
  ],
  'weather-thunder': [
    ['p', cloud(4.5, 15.5)],
    ['p', 'M12.6 14.5l-2.6 3.6h2.6l-.9 3.2'],
  ],
  'weather-unknown': [
    ['p', 'M10 14.2V5a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0z'],
    ['p', 'M12 8.5v8'],
  ],

  // ───────────────────────── 月相（描边圆 + 受光面填充）
  'moon-new': [['c', 12, 12, 7.8]],
  'moon-waxing-crescent': [
    ['c', 12, 12, 7.8],
    ['f', 'M12 4.2A7.8 7.8 0 0 1 12 19.8A3.9 7.8 0 0 0 12 4.2Z'],
  ],
  'moon-first-quarter': [
    ['c', 12, 12, 7.8],
    ['f', 'M12 4.2A7.8 7.8 0 0 1 12 19.8L12 4.2Z'],
  ],
  'moon-waxing-gibbous': [
    ['c', 12, 12, 7.8],
    ['f', 'M12 4.2A7.8 7.8 0 0 1 12 19.8A3.9 7.8 0 0 1 12 4.2Z'],
  ],
  'moon-full': [
    ['c', 12, 12, 7.8],
    ['c', 12, 12, 7.8, 'f'],
  ],
  'moon-waning-gibbous': [
    ['c', 12, 12, 7.8],
    ['f', 'M12 4.2A7.8 7.8 0 0 0 12 19.8A3.9 7.8 0 0 0 12 4.2Z'],
  ],
  'moon-last-quarter': [
    ['c', 12, 12, 7.8],
    ['f', 'M12 4.2A7.8 7.8 0 0 0 12 19.8L12 4.2Z'],
  ],
  'moon-waning-crescent': [
    ['c', 12, 12, 7.8],
    ['f', 'M12 4.2A7.8 7.8 0 0 0 12 19.8A3.9 7.8 0 0 1 12 4.2Z'],
  ],
}

/** 天气代码（后端返回）→ 图标名 */
export const WEATHER_ICON = {
  clear: 'weather-clear',
  'mainly-clear': 'weather-mainly-clear',
  'partly-cloudy': 'weather-partly-cloudy',
  overcast: 'weather-overcast',
  fog: 'weather-fog',
  drizzle: 'weather-drizzle',
  rain: 'weather-rain',
  snow: 'weather-snow',
  thunder: 'weather-thunder',
  unknown: 'weather-unknown',
}

/** 月相 phaseKey → 图标名 */
export const MOON_ICON = {
  new: 'moon-new',
  waxing_crescent: 'moon-waxing-crescent',
  first_quarter: 'moon-first-quarter',
  waxing_gibbous: 'moon-waxing-gibbous',
  full: 'moon-full',
  waning_gibbous: 'moon-waning-gibbous',
  last_quarter: 'moon-last-quarter',
  waning_crescent: 'moon-waning-crescent',
}

export function weatherIconName(code) {
  return WEATHER_ICON[code] || 'weather-partly-cloudy'
}

export function moonIconName(phaseKey) {
  return MOON_ICON[phaseKey] || 'moon'
}

export function iconParts(name) {
  return ICONS[name] || [['p', 'M5 12h14']]
}
