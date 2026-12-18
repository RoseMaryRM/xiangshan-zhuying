/**
 * config.js —— 客户端运行配置
 * API_BASE 决定请求打到哪个后端：
 *  - H5 开发：''  → 走 vite 代理（见 vite.config.js 的 /api → 127.0.0.1:8787）
 *  - 生产 / App / 小程序：填后端部署地址
 */
export const API_BASE = ''

/** 指数等级 → 文案 / 颜色（与后端 gradeOf 阈值一致） */
export const GRADE_TEXT = {
  excellent: '极佳',
  good: '较佳',
  fair: '一般',
  poor: '较差',
  bad: '不宜',
}

export const GRADE_COLOR = {
  excellent: '#16b8a6',
  good: '#3b82f6',
  fair: '#f59e0b',
  poor: '#f97316',
  bad: '#94a3b8',
}

/** 五个指数中文名与图标 */
export const SCORE_META = {
  photo: { name: '综合摄影', icon: '📷', key: 'photo' },
  stars: { name: '星空银河', icon: '✨', key: 'stars' },
  glow: { name: '朝霞晚霞', icon: '🌅', key: 'glow' },
  moon: { name: '赏月拍月', icon: '🌙', key: 'moon' },
  travel: { name: '出行', icon: '🚶', key: 'travel' },
}

/** 月相 emoji（按 phaseKey） */
export const MOON_EMOJI = {
  new: '🌑',
  waxing_crescent: '🌒',
  first_quarter: '🌓',
  waxing_gibbous: '🌔',
  full: '🌕',
  waning_gibbous: '🌖',
  last_quarter: '🌗',
  waning_crescent: '🌘',
}
