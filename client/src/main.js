/**
 * main.js —— 应用入口
 * 思路：在 createApp 阶段（页面还没渲染）先按本地存储套一次主题，
 * 避免首屏出现「先白后黑」的闪烁；其余初始化（登录态、导航拦截）放在 App.vue 的 onLaunch。
 */
import { createSSRApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { readThemeMode, applyThemeChrome } from './stores/theme'

export function createApp() {
  // 应用挂载前先套用一次主题，避免首屏/切页瞬间闪回浅色
  // #ifdef H5
  try {
    applyThemeChrome(readThemeMode())
  } catch {
    /* ignore */
  }
  // #endif

  const app = createSSRApp(App)
  app.use(createPinia())
  return {
    app,
  }
}
