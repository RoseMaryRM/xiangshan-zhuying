/**
 * utils/platform.js —— 运行平台识别（双端同步的关键小工具）
 *
 * 设计思路：
 *  同一套 uni-app 代码要跑在 4 种环境里：
 *    1. 浏览器 H5（开发调试 / 网页演示）
 *    2. Windows EXE（Electron 封装 H5 产物）
 *    3. Android APK（WebView 壳封装 H5 产物，User-Agent 带 XiangshanApp 标识）
 *    4. Android App（uni-app 原生 App 分支，条件编译 APP-PLUS）
 *
 *  难点：EXE 与 WebView 壳跑的都是 H5 编译分支，`#ifdef H5` 无法区分它们；
 *  所以用「运行时特征」补充判断：
 *    - Electron 的 preload 脚本注入只读对象 window.desktop = { isDesktop: true, ... }
 *    - WebView 壳的 MainActivity 在 User-Agent 末尾追加 "XiangshanApp/1.0"
 *    - 原生 App 走条件编译常量 IS_NATIVE_APP
 *
 *  使用约定：
 *    - isDesktop：桌面端专属行为（外链交给系统浏览器、隐藏服务器设置等）
 *    - isApp    ：原生 App 或 WebView 壳（需要显示「服务器设置」、外链不走 window.open）
 *    - isWeb    ：浏览器 H5（开发环境，/api 走 vite 代理）
 */

// #ifdef APP-PLUS
const NATIVE_APP = true
// #endif
// #ifndef APP-PLUS
const NATIVE_APP = false
// #endif

function detectDesktop() {
  try {
    return typeof window !== 'undefined' && !!(window.desktop && window.desktop.isDesktop)
  } catch {
    return false
  }
}

function detectShell() {
  try {
    return typeof navigator !== 'undefined' && /XiangshanApp/i.test(navigator.userAgent || '')
  } catch {
    return false
  }
}

/** 是否运行在 Electron 桌面端（EXE） */
export const isDesktop = detectDesktop()
/** 是否运行在 Android WebView 壳 APK 中 */
export const isShell = detectShell()
/** 是否 uni-app 原生 App（HBuilderX 打包的 APP-PLUS 分支） */
export const isNativeApp = NATIVE_APP
/** 是否移动 App 形态（原生 App 或 WebView 壳）：需要配置后端服务器地址 */
export const isApp = NATIVE_APP || isShell
/** 是否普通浏览器 H5 */
export const isWeb = !isDesktop && !isApp
