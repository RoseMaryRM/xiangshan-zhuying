/**
 * config.js —— 客户端运行配置
 *
 * 设计思路（双端同步）：
 *  - H5 浏览器开发 / Electron 桌面端：页面与后端同源，API_BASE 留空走相对路径
 *    （开发环境由 vite 代理 /api、/uploads 到 127.0.0.1:8787；EXE 由内置后端同源托管页面）
 *  - 移动 App（原生 App / WebView 壳 APK）：
 *      · 未配置远程服务器 → 本机离线模式（isLocalMode()），所有 /api 由 client/src/local 在手机本地实现，
 *        APK 不依赖电脑后端即可独立运行（天气直连 Open-Meteo，月相本地星历计算，账号存本地）；
 *      · 在「我的 → 服务器设置」填写地址（存 zs_api_base）→ 远程模式，请求发往该后端；
 *  - 优先级：本地存储 zs_api_base > 构建期环境变量 VITE_API_BASE > 空
 *  - 这样同一个 APK 既能独立运行，也能在答辩现场随时改服务器地址，不用重新打包
 */
import { isApp } from './platform'

export const API_BASE = (import.meta.env && import.meta.env.VITE_API_BASE) || ''

const API_BASE_KEY = 'zs_api_base'

/** 规整用户输入的服务器地址：补协议、去末尾斜杠；空串表示「恢复默认」 */
export function normalizeApiBase(input) {
  let s = String(input == null ? '' : input).trim()
  if (!s) return ''
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`
  return s.replace(/\/+$/, '')
}

/** 运行时后端地址：优先使用「服务器设置」里保存的地址 */
export function getApiBase() {
  try {
    const saved = normalizeApiBase(uni.getStorageSync(API_BASE_KEY))
    if (saved) return saved
  } catch {
    /* 存储不可用时回退到构建期配置 */
  }
  return API_BASE
}

/**
 * 是否处于「本机离线模式」：
 *  - 浏览器 H5 / 桌面 EXE：页面与后端同源，始终走真实后端（false）；
 *  - 移动 App / WebView 壳 APK 且未填写服务器地址：返回 true，由 client/src/local 在手机本地响应接口。
 */
export function isLocalMode() {
  return isApp && !getApiBase()
}

/** 保存 / 清空服务器地址（返回规整后的值） */
export function setApiBase(input) {
  const value = normalizeApiBase(input)
  try {
    if (value) uni.setStorageSync(API_BASE_KEY, value)
    else uni.removeStorageSync(API_BASE_KEY)
  } catch {
    /* ignore */
  }
  return value
}

/**
 * 把后端返回的相对资源路径（如 /uploads/xxx.jpg）解析为可直接访问的地址
 * - H5 开发环境 API 地址为空，走 vite 代理（见 vite.config.js 的 /uploads）
 * - App / 壳端 API 地址为 http://ip:port 时自动拼接，头像等上传图片才能显示
 */
export function resolveAssetUrl(url) {
  if (!url) return ''
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url
  const base = getApiBase().replace(/\/$/, '')
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`
}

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

/** 五个指数中文名与图标（图标名为 utils/icons.js 中的线性图标，见 components/AppIcon.vue） */
export const SCORE_META = {
  photo: { name: '综合摄影', icon: 'camera', key: 'photo' },
  stars: { name: '星空银河', icon: 'sparkle', key: 'stars' },
  glow: { name: '朝霞晚霞', icon: 'sunrise', key: 'glow' },
  moon: { name: '赏月拍月', icon: 'moon', key: 'moon' },
  travel: { name: '出行', icon: 'compass', key: 'travel' },
}
