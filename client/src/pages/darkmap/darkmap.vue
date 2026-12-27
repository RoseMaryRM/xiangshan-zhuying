<template>
  <!-- APP 端：原生 web-view 顶层加载，不受 X-Frame-Options 限制，可直接内嵌 darkmap.cn -->
  <!-- #ifdef APP-PLUS -->
  <web-view :src="targetUrl" :webview-styles="webviewStyles" />
  <!-- #endif -->

  <!-- PC / H5 端：通过后端反代 /api/darkmap-proxy 加载 darkmap.cn（代理已去掉防嵌入响应头） -->
  <!-- #ifdef H5 -->
  <view class="pc-page">
    <view class="pc-nav">
      <view class="pc-nav-inner">
        <view class="pc-nav-back" @tap="goBack">
          <AppIcon name="arrow-left" :size="20" />
        </view>
        <text class="pc-nav-title">光污染地图 · darkmap</text>
        <view class="pc-nav-open" @tap="openExternal">
          <text class="pc-nav-open-text">原站 ↗</text>
        </view>
      </view>
    </view>

    <view class="frame-wrap">
      <iframe
        v-if="frameProbeOk && !frameFailed"
        :key="frameKey"
        id="darkmap-frame"
        class="darkmap-frame"
        :src="proxyUrl"
        allow="geolocation; fullscreen; clipboard-write"
        allowfullscreen
        @load="onFrameLoad"
      ></iframe>

      <view v-if="!frameLoaded && !frameFailed" class="frame-mask">
        <text class="frame-mask-text">正在连接 darkmap.cn …</text>
      </view>

      <view v-if="frameFailed" class="frame-error">
        <text class="frame-error-title">darkmap.cn 内嵌页不可用</text>
        <text class="frame-error-desc">{{ frameErrorText }}</text>
        <view class="frame-error-actions">
          <button class="btn btn-primary" @tap="openExternal">在浏览器中打开 ↗</button>
          <button class="btn btn-ghost" @tap="reloadFrame">重试</button>
        </view>
      </view>
    </view>
  </view>
  <!-- #endif -->

  <!-- 小程序端：web-view 需要业务域名校验，降级为引导页 -->
  <!-- #ifdef MP -->
  <view class="page">
    <view class="nav-bar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="nav-inner">
        <view class="nav-back" @tap="goBack">
          <AppIcon name="arrow-left" :size="20" />
        </view>
        <text class="nav-title">光污染地图 · darkmap</text>
        <view class="nav-placeholder" />
      </view>
    </view>

    <view class="body" :style="{ paddingTop: statusBarHeight + 64 + 'px' }">
      <view class="hero">
        <text class="hero-tag">darkmap.cn</text>
        <text class="hero-title">暗夜环境参考地图</text>
        <text class="hero-desc">
          darkmap.cn 提供夜间灯光、光污染与暗夜环境参考。该网站设置了防嵌入保护（X-Frame-Options: SAMEORIGIN），浏览器与桌面端无法在页面内直接加载，请在新窗口打开浏览。
        </text>
        <view class="hero-actions">
          <button class="btn btn-primary" @tap="openExternal">在浏览器中打开 ↗</button>
          <button class="btn btn-ghost" @tap="copyLink">复制链接</button>
        </view>
        <text class="hero-tip">App 端支持在应用内直接内嵌打开该网站。</text>
      </view>
    </view>
  </view>
  <!-- #endif -->
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import AppIcon from '../../components/AppIcon.vue'
// #ifdef H5
import { isShell } from '../../utils/platform'
import { getApiBase } from '../../utils/config'
// #endif

const targetUrl = 'https://www.darkmap.cn/'
const statusBarHeight = ref(0)

// #ifdef APP-PLUS
// App 端 web-view 铺满全屏，由原生 titleNView 提供返回按钮与标题
const webviewStyles = {
  progress: { color: '#2f6fed' },
  titleNView: {
    autoBackButton: true,
    titleText: '光污染地图 · darkmap',
    backgroundColor: '#0a0c14',
    titleColor: '#ffffff',
    fontSize: '16px',
  },
}
// #endif

// #ifdef H5
// H5 分支同时被「浏览器 / Electron 桌面 EXE / Android WebView 壳 APK」使用：
//  - 浏览器 / 桌面：页面与后端同机，iframe 直接访问本机 8788 的 darkmap 透明代理
//  - WebView 壳：页面在手机本地，代理在后端服务器上 → 取「服务器设置」的主机名 + 8788 端口
const DARKMAP_PROXY_PORT = 8788
// WebView 壳 APK（本机离线模式与远程模式都一样）：
// 页面跑在手机本地、云端/后端只有一个对外端口，拿不到 8788 反代 → 直接在 WebView 顶层打开 darkmap.cn，
// 与原生 App 的 <web-view> 效果一致，系统返回键由 MainActivity 处理回首页
const shellDirect = isShell
const embedUnsupported = !isShell && typeof window !== 'undefined' && window.location.protocol === 'https:'
const proxyUrl = (() => {
  if (isShell) {
    const base = getApiBase()
    if (base) {
      try {
        const u = new URL(base)
        return `${u.protocol}//${u.hostname}:${DARKMAP_PROXY_PORT}/`
      } catch {
        /* 地址解析失败时走下面的本机回退 */
      }
    }
  }
  try {
    const loc = window.location
    // localhost 可能被解析为 IPv6 ::1，统一改用 127.0.0.1 访问 IPv4 代理
    const host = loc.hostname && loc.hostname !== 'localhost' ? loc.hostname : '127.0.0.1'
    return `http://${host}:${DARKMAP_PROXY_PORT}/`
  } catch {
    return `http://127.0.0.1:${DARKMAP_PROXY_PORT}/`
  }
})()

const frameLoaded = ref(false)
const frameFailed = ref(false)
const frameProbeOk = ref(false)
const frameKey = ref(0)
let probeAbort = null

const frameErrorText = computed(() =>
  embedUnsupported
    ? '当前页面为 HTTPS，且未检测到同源内嵌代理（云端部署不提供 8788 代理），请在新窗口打开原站。'
    : isShell
      ? `未检测到 darkmap 内嵌代理（服务器 ${DARKMAP_PROXY_PORT} 端口）。请确认手机与后端在同一局域网、后端已启动且防火墙放行 ${DARKMAP_PROXY_PORT} 端口，或点击「在浏览器中打开原站」。`
      : `未检测到 darkmap 内嵌代理（默认 ${DARKMAP_PROXY_PORT} 端口）。请确认后端服务已启动且该端口未被占用，或在新窗口打开原站。`
)

function onFrameLoad() {
  frameLoaded.value = true
}

/** 探测代理端口是否可达（no-cors 只关心请求能否发出），成功后再挂载 iframe */
async function probeProxy() {
  frameFailed.value = false
  frameLoaded.value = false
  if (embedUnsupported) {
    frameFailed.value = true
    return
  }
  try {
    if (probeAbort) probeAbort.abort()
    probeAbort = new AbortController()
    const timer = setTimeout(() => {
      try {
        probeAbort && probeAbort.abort()
      } catch {
        /* ignore */
      }
    }, 6000)
    await fetch(proxyUrl, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: probeAbort.signal })
    clearTimeout(timer)
    frameProbeOk.value = true
    frameKey.value += 1
  } catch {
    frameProbeOk.value = false
    frameFailed.value = true
  }
}

function reloadFrame() {
  probeProxy()
}
// #endif

// #ifndef APP-PLUS
onMounted(() => {
  try {
    statusBarHeight.value = uni.getSystemInfoSync().statusBarHeight || 0
  } catch {
    statusBarHeight.value = 0
  }
  // #ifdef H5
  // WebView 壳 APK：不走 iframe / 8788 代理，当前 WebView 顶层直接打开 darkmap.cn（系统返回键可回退到应用）
  if (shellDirect) {
    window.location.href = targetUrl
    return
  }
  probeProxy()
  // #endif
})

function goBack() {
  uni.navigateBack({})
}

function openExternal() {
  // #ifdef H5
  // WebView 壳 APK：window.open 在壳里默认无效，直接当前页跳转（系统返回键可回退到应用）
  if (isShell) {
    window.location.href = targetUrl
    return
  }
  // 浏览器 H5 新标签打开；桌面 EXE 中由 Electron 的 setWindowOpenHandler 转交系统浏览器
  window.open(targetUrl, '_blank')
  // #endif
  // #ifndef H5
  // 小程序等无法直接打开外部网页，降级为复制链接
  uni.setClipboardData({
    data: targetUrl,
    success: () => uni.showToast({ title: '已复制链接，请到浏览器打开', icon: 'none' }),
  })
  // #endif
}

function copyLink() {
  uni.setClipboardData({
    data: targetUrl,
    success: () => uni.showToast({ title: '链接已复制', icon: 'none' }),
  })
}
// #endif
</script>

<style lang="scss" scoped>
/* ============ PC / H5 内嵌页 ============ */
.pc-page {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: #0a0c14;
  z-index: 100;
}
.pc-nav {
  flex: none;
  background: #0d1018;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.pc-nav-inner {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 52px;
  padding: 0 12px;
}
.pc-nav-back {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 2;
  color: #fff;
}
.pc-nav-title {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  white-space: nowrap;
}
.pc-nav-open {
  height: 32px;
  padding: 0 14px;
  display: flex;
  align-items: center;
  border-radius: 16px;
  background: rgba(108, 155, 255, 0.16);
  border: 1px solid rgba(108, 155, 255, 0.4);
  cursor: pointer;
}
.pc-nav-open-text {
  font-size: 12px;
  color: #b9ccff;
  white-space: nowrap;
}
.frame-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  background: #0a0c14;
}
.darkmap-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: none;
  background: #0a0c14;
}
.frame-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0a0c14;
}
.frame-mask-text {
  font-size: 14px;
  color: #8b95aa;
}
.frame-error {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 12, 20, 0.97);
  text-align: center;
}
.frame-error-title {
  font-size: 18px;
  font-weight: 700;
  color: #fff;
}
.frame-error-desc {
  margin-top: 10px;
  max-width: 420px;
  font-size: 13px;
  line-height: 1.7;
  color: #8b95aa;
}
.frame-error-actions {
  margin-top: 20px;
  width: 100%;
  max-width: 280px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* ============ 小程序引导页 ============ */
.page {
  min-height: 100vh;
  background: #0a0c14;
  color: #fff;
  box-sizing: border-box;
}

.nav-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 30;
  background: rgba(10, 12, 20, 0.85);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.nav-inner {
  position: relative;
  display: flex;
  align-items: center;
  height: 56px;
  padding: 0 10px;
}
.nav-back {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
  color: #fff;
}
.nav-title {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  font-size: 17px;
  font-weight: 600;
  color: #fff;
  white-space: nowrap;
}
.nav-placeholder {
  width: 40px;
  height: 40px;
  margin-left: auto;
}

.body {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 24px 60px;
  box-sizing: border-box;
}
.hero {
  width: 100%;
  max-width: 560px;
  background: rgba(16, 20, 31, 0.82);
  border: 1px solid rgba(108, 155, 255, 0.22);
  border-radius: 18px;
  padding: 28px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  box-sizing: border-box;
}
.hero-tag {
  font-size: 13px;
  color: #9db4ff;
  background: rgba(108, 155, 255, 0.16);
  border: 1px solid rgba(108, 155, 255, 0.4);
  border-radius: 999px;
  padding: 4px 14px;
  letter-spacing: 0.5px;
}
.hero-title {
  margin-top: 16px;
  font-size: 22px;
  font-weight: 700;
  color: #fff;
}
.hero-desc {
  margin-top: 12px;
  font-size: 14px;
  line-height: 1.7;
  color: #a7b0c2;
}
.hero-actions {
  margin-top: 24px;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.btn {
  margin: 0;
  height: 46px;
  line-height: 46px;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 600;
  border: none;
}
.btn::after {
  border: none;
}
.btn-primary {
  background: #2f6fed;
  color: #fff;
}
.btn-ghost {
  background: rgba(255, 255, 255, 0.06);
  color: #cdd6e6;
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.hero-tip {
  margin-top: 18px;
  font-size: 12px;
  color: #6f7a8e;
  line-height: 1.6;
}
</style>
