<template>
  <view class="page">
    <view class="profile" @tap="handleProfile">
      <view class="avatar">
        <image v-if="store.isLogin && store.avatarUrl" :src="store.avatarUrl" class="avatar-img" mode="aspectFill" />
        <text v-else class="avatar-text">{{ avatarText }}</text>
      </view>
      <view class="profile-info">
        <text class="profile-name">{{ isLogin ? username : '未登录' }}</text>
        <text class="profile-sub">{{ profileSub }}</text>
      </view>
      <AppIcon name="chevron-right" :size="16" class="arrow" />
    </view>

    <view class="menu">
      <view class="menu-item" @tap="theme.toggle()">
        <view class="menu-icon">
          <AppIcon :name="theme.isDark ? 'sun' : 'moon'" :size="18" />
        </view>
        <view class="menu-main">
          <text class="menu-text">夜晚模式</text>
          <text class="menu-sub">{{ theme.isDark ? '已开启 · 深空暗色界面' : '深色界面，减少夜间屏幕眩光' }}</text>
        </view>
        <view class="switch" :class="{ on: theme.isDark }">
          <view class="switch-knob" />
        </view>
      </view>
      <view class="menu-item" @tap="go('plans')">
        <view class="menu-icon">
          <AppIcon name="calendar" :size="18" />
        </view>
        <text class="menu-text">拍摄计划</text>
        <AppIcon name="chevron-right" :size="16" class="arrow" />
      </view>
      <!-- 移动端专属：配置后端服务器地址（浏览器 H5 / 桌面 EXE 同源部署，无需此项） -->
      <view v-if="showServerSetting" class="menu-item" @tap="editServer">
        <view class="menu-icon">
          <AppIcon name="globe" :size="18" />
        </view>
        <view class="menu-main">
          <text class="menu-text">服务器设置</text>
          <text class="menu-sub">{{ serverText }}</text>
        </view>
        <AppIcon name="chevron-right" :size="16" class="arrow" />
      </view>
      <view class="menu-item">
        <view class="menu-icon">
          <AppIcon name="info" :size="18" />
        </view>
        <text class="menu-text">关于向山逐影</text>
        <AppIcon name="chevron-right" :size="16" class="arrow" />
      </view>
    </view>

    <AppTabbar active="mine" />
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import AppTabbar from '../../components/AppTabbar.vue'
import { useThemeStore, applyPageChrome } from '../../stores/theme'
import { useUserStore, goLogin, ensureLogin } from '../../stores/user'
import { isApp } from '../../utils/platform'
import { getApiBase, setApiBase, normalizeApiBase } from '../../utils/config'

const theme = useThemeStore()
const store = useUserStore()

/**
 * 服务器设置（仅 App / WebView 壳显示）
 * 思路：APK 默认「本机离线模式」——不填地址时天气/月相/账号/云图全部在手机本地完成，独立运行；
 * 填写后端地址后切换为「远程模式」，请求发往该后端（存本地存储 zs_api_base，请求封装每次动态读取）。
 */
const showServerSetting = isApp
const serverBase = ref(getApiBase())
const serverText = computed(() =>
  serverBase.value ? `远程服务器：${serverBase.value}` : '本机离线模式（独立运行），点击可切换远程服务器'
)

function editServer() {
  uni.showModal({
    title: '服务器地址（留空 = 本机离线模式）',
    editable: true,
    placeholderText: '如 http://192.168.1.10:8787，留空则本机独立运行',
    content: serverBase.value,
    confirmText: '保存',
    cancelText: '取消',
    success(res) {
      if (!res.confirm) return
      const raw = res.content == null ? '' : String(res.content).trim()
      const next = normalizeApiBase(raw)
      // 允许留空恢复本机离线模式；非空时必须是 http(s) 地址
      if (raw && !/^https?:\/\/[^\s/]+/i.test(next)) {
        uni.showToast({ title: '地址格式不正确', icon: 'none' })
        return
      }
      setApiBase(next)
      serverBase.value = getApiBase()
      uni.showToast({ title: next ? '已保存，正在重新加载' : '已切换为本机离线模式', icon: 'none' })
      setTimeout(() => {
        // 重新加载页面让新的 API 地址对所有请求生效
        // #ifdef H5
        try {
          window.location.reload()
        } catch {
          /* ignore */
        }
        // #endif
        // #ifdef APP-PLUS
        uni.reLaunch({ url: '/pages/index/index' })
        // #endif
      }, 600)
    },
  })
}

const isLogin = computed(() => store.isLogin)
const username = computed(() => store.displayName || '已登录')
const avatarText = computed(() => (store.isLogin ? store.avatarText : '客'))
const profileSub = computed(() => {
  if (!store.isLogin) return '登录后可同步拍摄计划与记录'
  const s = store.stats
  if (s) return `计划 ${s.plans} / 记录 ${s.records}`
  return '点击查看资料与设置'
})

function handleProfile() {
  if (store.isLogin) {
    uni.navigateTo({ url: '/pages/profile/profile' })
  } else {
    goLogin('/pages/profile/profile')
  }
}

function go(path) {
  const url = `/pages/${path}/${path}`
  if (path === 'plans' && !ensureLogin(url)) return
  uni.navigateTo({ url })
}

onShow(() => {
  applyPageChrome()
  if (store.isLogin) {
    store.refreshMe().catch(() => {})
  }
})
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
  padding-bottom: calc(170rpx + env(safe-area-inset-bottom));
}

/* ============ 个人信息 ============ */
.profile {
  display: flex;
  align-items: center;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 40rpx 32rpx;
  cursor: pointer;
}
.avatar {
  width: 100rpx;
  height: 100rpx;
  border-radius: 16rpx;
  background: linear-gradient(140deg, #2f6fed, #16b8a6);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 24rpx;
  flex-shrink: 0;
  overflow: hidden;
}
.avatar-img {
  width: 100%;
  height: 100%;
  display: block;
}
html.dark .avatar {
  background: linear-gradient(140deg, #1b3a8f, #0e6b66);
}
.avatar-text {
  color: #fff;
  font-size: 44rpx;
  font-weight: 600;
}
.profile-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.profile-name {
  font-size: 34rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.profile-sub {
  font-size: 24rpx;
  color: var(--zs-text-3);
  margin-top: 6rpx;
}

/* ============ 菜单 ============ */
.menu {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  margin-top: 24rpx;
  padding: 4rpx 28rpx;
}
.menu-item {
  display: flex;
  align-items: center;
  padding: 26rpx 0;
  border-bottom: 1rpx solid var(--zs-line);
  cursor: pointer;
}
.menu-item:last-child {
  border-bottom: none;
}
.menu-icon {
  width: 60rpx;
  height: 60rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-icon-bg);
  border: 1rpx solid var(--zs-line);
  border-radius: 12rpx;
  color: var(--zs-text-2);
  margin-right: 22rpx;
  flex-shrink: 0;
}
.menu-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.menu-text {
  flex: 1;
  font-size: 30rpx;
  color: var(--zs-text-1);
}
.menu-sub {
  font-size: 22rpx;
  color: var(--zs-text-3);
  margin-top: 4rpx;
}
.arrow {
  color: var(--zs-text-3);
}

/* ============ 开关（机能方形滑块） ============ */
.switch {
  width: 84rpx;
  height: 44rpx;
  padding: 4rpx;
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 10rpx;
  background: var(--zs-bg-2);
  display: flex;
  align-items: center;
  flex-shrink: 0;
  transition: background 0.18s ease, border-color 0.18s ease;
}
.switch-knob {
  width: 34rpx;
  height: 34rpx;
  border-radius: 6rpx;
  background: var(--zs-text-3);
  transition: transform 0.18s ease, background 0.18s ease;
}
.switch.on {
  background: var(--zs-primary);
  border-color: var(--zs-primary);
}
.switch.on .switch-knob {
  background: #fff;
  transform: translateX(38rpx);
}
</style>
