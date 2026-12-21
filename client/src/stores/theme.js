/**
 * stores/theme.js —— 界面主题（浅色 / 夜晚模式）
 *  - 选择持久化到本地存储 zs_theme（唯一依据）
 *  - 通过 html.dark 类切换 CSS 变量（见 App.vue）
 *  - 同步原生导航栏 / 隐藏原生 tabBar（App 端自定义底部栏）
 *
 * 稳定性要点：
 *  1. 模块级 currentMode 以本地存储初始化，避免模块被重新求值后退回浅色
 *  2. H5 端额外监听 pageshow / visibilitychange / storage，页面恢复或跨标签切换后自动校准
 *  3. 用 MutationObserver 守护 html/body 上的 dark 类，被外部清掉时自动补回
 *  4. App 端逻辑层没有页面 DOM，改为向各页面 webview 注入 class 切换脚本
 */
import { defineStore } from 'pinia'

const THEME_KEY = 'zs_theme'

export function readThemeMode() {
  try {
    const saved = uni.getStorageSync(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    /* ignore */
  }
  return 'light'
}

// 以本地存储为准初始化（不是硬编码 'light'），保证任何页面上下文首次读取都是正确模式
let currentMode = readThemeMode()
let observer = null

/** H5：把 dark 类同步到 html / body，并更新 theme-color */
function applyWebDom(dark) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (root) root.classList.toggle('dark', dark)
  if (document.body) document.body.classList.toggle('dark', dark)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', dark ? '#0a0f15' : '#f4f6f9')
}

/** App 端：逻辑层没有页面 DOM，向当前页面及已存在的页面 webview 注入 class 切换脚本 */
function applyNativeWebviews(dark) {
  // #ifdef APP-PLUS
  try {
    const targets = []
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    const cur = pages && pages.length ? pages[pages.length - 1] : null
    if (cur && typeof cur.$getAppWebview === 'function') {
      const wv = cur.$getAppWebview()
      if (wv) targets.push(wv)
    }
    if (typeof plus !== 'undefined' && plus.webview && typeof plus.webview.all === 'function') {
      plus.webview.all().forEach((wv) => {
        if (wv && !targets.includes(wv)) targets.push(wv)
      })
    }
    const code = `(function(){var d=${dark ? 'true' : 'false'};if(document.documentElement)document.documentElement.classList.toggle('dark',d);if(document.body)document.body.classList.toggle('dark',d);})()`
    targets.forEach((wv) => {
      try {
        if (wv && typeof wv.evalJS === 'function') wv.evalJS(code)
      } catch {
        /* 单个 webview 注入失败不影响其它页面 */
      }
    })
  } catch {
    /* ignore */
  }
  // #endif
}

/** 守护 dark 类：若被 uni 运行时或其它脚本意外清掉，自动补回 */
function ensureDarkGuard() {
  // #ifdef H5
  if (observer || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return
  const fix = () => {
    if (currentMode !== 'dark') return
    const root = document.documentElement
    if (root && !root.classList.contains('dark')) root.classList.add('dark')
    if (document.body && !document.body.classList.contains('dark')) document.body.classList.add('dark')
  }
  observer = new MutationObserver(fix)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  if (document.body) {
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] })
  }
  // #endif
}

/** 把主题应用到页面根节点与原生导航栏 */
export function applyThemeChrome(mode) {
  currentMode = mode === 'dark' ? 'dark' : 'light'
  const dark = currentMode === 'dark'

  // #ifdef H5
  applyWebDom(dark)
  ensureDarkGuard()
  // #endif

  applyNativeWebviews(dark)

  try {
    uni.setNavigationBarColor({
      frontColor: dark ? '#ffffff' : '#000000',
      backgroundColor: dark ? '#0a0f15' : '#f4f6f9',
      fail() {},
    })
  } catch {
    /* ignore */
  }
}

/** 页面 onShow 时调用：切页后 uni 会按 pages.json 重置导航栏，需要重新同步 */
export function applyPageChrome() {
  // 以模块内 currentMode 为准（已在模块加载时从存储恢复，并由 setMode 持续更新）
  applyThemeChrome(currentMode)
  // App 端自定义底部栏需要隐藏原生 tabBar；H5 端由全局 CSS 隐藏
  try {
    uni.hideTabBar({ animation: false, fail() {} })
  } catch {
    /* ignore */
  }
}

// #ifdef H5
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  // 从浏览器往返缓存（bfcache）恢复、或从后台标签页切回时重新校准
  window.addEventListener('pageshow', () => {
    applyThemeChrome(currentMode)
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) applyThemeChrome(currentMode)
  })
  // 多个标签页之间同步主题
  window.addEventListener('storage', (e) => {
    if (!e || !e.key || e.key.indexOf(THEME_KEY) === -1) return
    let val = e.newValue
    if (typeof val === 'string' && val.charAt(0) === '{') {
      try {
        val = JSON.parse(val).data
      } catch {
        /* ignore */
      }
    }
    if (val === 'dark' || val === 'light') {
      applyThemeChrome(val)
      try {
        const store = useThemeStore()
        if (store && store.mode !== val) store.mode = val
      } catch {
        /* pinia 未就绪时忽略 */
      }
    }
  })
}
// #endif

export const useThemeStore = defineStore('theme', {
  state: () => ({ mode: readThemeMode() }),

  getters: {
    isDark: (s) => s.mode === 'dark',
  },

  actions: {
    init() {
      // 启动时以存储为准，并把 store 状态对齐
      const mode = readThemeMode()
      this.mode = mode
      applyThemeChrome(mode)
    },
    setMode(mode) {
      this.mode = mode === 'dark' ? 'dark' : 'light'
      try {
        uni.setStorageSync(THEME_KEY, this.mode)
      } catch {
        /* ignore */
      }
      applyThemeChrome(this.mode)
    },
    toggle() {
      this.setMode(this.isDark ? 'light' : 'dark')
    },
  },
})
