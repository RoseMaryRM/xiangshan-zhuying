<script>
/**
 * App.vue —— 应用根组件 + 全局主题体系
 *
 * 思路：
 *  1. 用 CSS 变量定义浅色 / 夜晚两套语义色（--zs-bg、--zs-card、--zs-text-1…），
 *     所有页面只引用变量、不写死颜色；夜晚模式只需在 html 上切换 dark 类即可整体换肤。
 *  2. 主题的唯一真源是本地存储 zs_theme（见 stores/theme.js），启动时恢复；
 *     再对所有导航 API 加拦截器，每次跳转后补套一次主题，避免 uni 重建页面时把主题重置回浅色。
 *  3. 全局样式只做三件事：变量定义、基础样式重置、H5 端隐藏原生 tabBar 的兜底样式。
 */
import { useThemeStore, applyPageChrome } from './stores/theme'
import { useUserStore } from './stores/user'

const NAV_APIS = ['navigateTo', 'navigateBack', 'redirectTo', 'reLaunch', 'switchTab']
let themeHooked = false

/**
 * 主题兜底：所有页面跳转完成后自动重新套用一次主题
 * 这样即使页面忘记在 onShow 里同步，或切换时序异常，也不会退回浅色
 */
function installThemeHooks() {
  if (themeHooked) return
  themeHooked = true
  NAV_APIS.forEach((api) => {
    try {
      uni.addInterceptor(api, {
        complete() {
          // 等新页面完成渲染后再套用，避免被 uni 的导航栏初始化覆盖
          setTimeout(() => applyPageChrome(), 0)
        },
      })
    } catch {
      /* 某些端不支持拦截器时忽略，页面自身的 onShow 仍会生效 */
    }
  })
}

export default {
  onLaunch() {
    // 恢复上次选择的主题（浅色 / 夜晚模式）
    useThemeStore().init()
    // 恢复登录态：读取本地 token/用户并后台校验
    useUserStore().init()
    installThemeHooks()
    console.log('[向山逐影] App 启动')
  },
  onShow() {
    // 从后台返回前台时重新校准主题
    applyPageChrome()
  },
}
</script>

<style lang="scss">
/* ============================================================
   主题变量 —— 浅色 / 夜晚模式（html.dark）
   夜晚模式面向观星与夜拍场景：深空蓝黑底 + 低亮度高对比文字
   ============================================================ */
:root,
page {
  --zs-bg: #f4f6f9;
  --zs-bg-2: #eaeef4;
  --zs-card: #ffffff;
  --zs-card-2: #f6f8fb;
  --zs-text-1: #141a21;
  --zs-text-2: #46505e;
  --zs-text-3: #8792a2;
  --zs-line: #e6ebf1;
  --zs-line-strong: #d3dce6;
  --zs-primary: #2f6fed;
  --zs-primary-soft: #e8f0ff;
  --zs-accent: #16b8a6;
  --zs-accent-soft: #e3f6f3;
  --zs-warn: #f59e0b;
  --zs-warn-soft: #fff5e6;
  --zs-icon-bg: #f1f4f8;
  --zs-dock-bg: rgba(255, 255, 255, 0.94);
  --zs-shadow: 0 4rpx 18rpx rgba(20, 35, 60, 0.08);
  --zs-shadow-sm: 0 2rpx 8rpx rgba(20, 35, 60, 0.05);
  --zs-map-bg: #10141f;
}

/* 注意：uni-app H5 会把 page 上的变量复制到 body / uni-page-body，所以夜晚模式必须显式覆盖 */
html.dark,
html.dark body,
html.dark uni-page-body {
  color-scheme: dark;
  --zs-bg: #0a0f15;
  --zs-bg-2: #101720;
  --zs-card: #111923;
  --zs-card-2: #16202b;
  --zs-text-1: #e9eff6;
  --zs-text-2: #a9b7c8;
  --zs-text-3: #6b7b8f;
  --zs-line: rgba(255, 255, 255, 0.07);
  --zs-line-strong: rgba(255, 255, 255, 0.15);
  --zs-primary: #5c8dff;
  --zs-primary-soft: rgba(92, 141, 255, 0.14);
  --zs-accent: #2dd4bf;
  --zs-accent-soft: rgba(45, 212, 191, 0.12);
  --zs-warn: #fbbf24;
  --zs-warn-soft: rgba(251, 191, 36, 0.12);
  --zs-icon-bg: #16202b;
  --zs-dock-bg: rgba(15, 22, 31, 0.92);
  --zs-shadow: 0 6rpx 24rpx rgba(0, 0, 0, 0.45);
  --zs-shadow-sm: 0 2rpx 10rpx rgba(0, 0, 0, 0.3);
  --zs-map-bg: #070a10;
}

/* 全局样式 */
page {
  background-color: var(--zs-bg);
  color: var(--zs-text-1);
  font-size: 28rpx;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}

html,
body {
  background-color: var(--zs-bg);
}

view,
text,
scroll-view,
button,
input,
textarea {
  box-sizing: border-box;
}

/* 通用工具类 */
.flex {
  display: flex;
  align-items: center;
}
.flex-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.flex-col {
  display: flex;
  flex-direction: column;
}
.flex-1 {
  flex: 1;
  min-width: 0;
}
.text-ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 等宽数字 / 微型标签（机能风排版细节） */
.mono {
  font-family: 'JetBrains Mono', 'SF Mono', 'Cascadia Mono', Consolas, 'Roboto Mono', monospace;
  letter-spacing: 0.04em;
}

/* #ifdef H5 */
/* H5 端隐藏原生 tabBar（改用 components/AppTabbar.vue 自定义底部栏） */
uni-tabbar {
  display: none !important;
}
/* 夜晚模式下的 H5 原生导航栏（内联样式来自 pages.json，需要 !important 覆盖） */
html.dark .uni-page-head {
  background-color: var(--zs-bg) !important;
  color: var(--zs-text-1) !important;
}
html.dark .uni-page-head .uni-page-head__title {
  color: var(--zs-text-1) !important;
}
html.dark .uni-page-head .uni-btn-icon {
  color: var(--zs-text-1) !important;
}
/* #endif */
</style>
