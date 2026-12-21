<template>
  <view class="zs-tabbar">
    <view class="zs-tabbar-inner">
      <view
        v-for="t in tabs"
        :key="t.key"
        class="zs-tab"
        :class="{ active: active === t.key }"
        @tap="go(t)"
      >
        <view class="zs-tab-tick" />
        <AppIcon :name="t.icon" :size="20" :stroke-width="active === t.key ? 1.8 : 1.5" />
        <text class="zs-tab-label">{{ t.label }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
/**
 * AppTabbar.vue —— 机能简约风底部导航（替代原生 tabBar）
 * 原生 tabBar 在 H5 端由全局 CSS 隐藏，App 端在 onShow 时调用 uni.hideTabBar()
 */
import { onMounted } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  /** 当前页签：index / moon / cloudmap / mine */
  active: { type: String, default: 'index' },
})

const tabs = [
  { key: 'index', label: '天气', icon: 'sun', url: '/pages/index/index' },
  { key: 'moon', label: '月相', icon: 'moon', url: '/pages/moon/moon' },
  { key: 'cloudmap', label: '云图', icon: 'cloud', url: '/pages/cloudmap/cloudmap' },
  { key: 'mine', label: '我的', icon: 'user', url: '/pages/mine/mine' },
]

function hideNativeTabbar() {
  try {
    uni.hideTabBar({ animation: false, fail() {} })
  } catch {
    /* ignore */
  }
}

function go(t) {
  if (t.key === props.active) return
  uni.switchTab({ url: t.url })
}

onMounted(hideNativeTabbar)
</script>

<style lang="scss" scoped>
.zs-tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 99;
  display: flex;
  justify-content: center;
  padding: 0 20rpx;
  padding-bottom: calc(16rpx + env(safe-area-inset-bottom));
  pointer-events: none;
  box-sizing: border-box;
}
.zs-tabbar-inner {
  pointer-events: auto;
  display: flex;
  align-items: stretch;
  width: 100%;
  max-width: 560px;
  padding: 6rpx;
  background: var(--zs-dock-bg);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 20rpx;
  box-shadow: var(--zs-shadow);
  backdrop-filter: blur(16px);
  box-sizing: border-box;
}
.zs-tab {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  padding: 18rpx 0 12rpx;
  color: var(--zs-text-3);
  transition: color 0.15s ease;
  cursor: pointer;
}
.zs-tab-tick {
  position: absolute;
  top: 0;
  left: 50%;
  width: 32rpx;
  height: 4rpx;
  background: var(--zs-primary);
  transform: translateX(-50%) scaleX(0);
  transition: transform 0.18s ease;
}
.zs-tab.active {
  color: var(--zs-primary);
}
.zs-tab.active .zs-tab-tick {
  transform: translateX(-50%) scaleX(1);
}
.zs-tab-label {
  font-size: 20rpx;
  line-height: 1;
  letter-spacing: 0.1em;
}
</style>
