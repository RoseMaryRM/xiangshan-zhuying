<template>
  <view class="page">
    <view class="profile" @tap="handleAuth">
      <view class="avatar">
        <text class="avatar-text">{{ isLogin ? username.slice(0, 1) : '客' }}</text>
      </view>
      <view class="profile-info">
        <text class="profile-name">{{ isLogin ? username : '未登录' }}</text>
        <text class="profile-sub">{{ isLogin ? '点击查看资料' : '登录后可同步机位与计划' }}</text>
      </view>
    </view>

    <view class="menu">
      <view class="menu-item" @tap="go('places')">
        <text class="menu-icon">📷</text>
        <text class="menu-text">拍摄机位</text>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @tap="go('plans')">
        <text class="menu-icon">🗓️</text>
        <text class="menu-text">拍摄计划</text>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item">
        <text class="menu-icon">ℹ️</text>
        <text class="menu-text">关于向山逐影</text>
        <text class="menu-arrow">›</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { getToken, clearToken } from '../../utils/request'

const isLogin = ref(!!getToken())
const username = ref('')

function handleAuth() {
  if (isLogin.value) {
    uni.showModal({
      title: '提示',
      content: '退出登录？',
      success(res) {
        if (res.confirm) {
          clearToken()
          isLogin.value = false
          username.value = ''
        }
      },
    })
  } else {
    uni.showToast({ title: '登录功能待接入', icon: 'none' })
  }
}

function go(path) {
  uni.navigateTo({ url: `/pages/${path}/${path}` })
}
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}
.profile {
  display: flex;
  align-items: center;
  background: #fff;
  border-radius: 24rpx;
  padding: 40rpx 32rpx;
}
.avatar {
  width: 100rpx;
  height: 100rpx;
  border-radius: 50%;
  background: linear-gradient(160deg, #2f6fed, #16b8a6);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 24rpx;
}
.avatar-text {
  color: #fff;
  font-size: 44rpx;
  font-weight: 600;
}
.profile-info {
  display: flex;
  flex-direction: column;
}
.profile-name {
  font-size: 34rpx;
  font-weight: 600;
}
.profile-sub {
  font-size: 24rpx;
  color: #8a8f99;
  margin-top: 6rpx;
}

.menu {
  background: #fff;
  border-radius: 24rpx;
  margin-top: 24rpx;
  padding: 8rpx 32rpx;
}
.menu-item {
  display: flex;
  align-items: center;
  padding: 28rpx 0;
  border-bottom: 1rpx solid #f2f3f5;
}
.menu-item:last-child {
  border-bottom: none;
}
.menu-icon {
  font-size: 36rpx;
  margin-right: 24rpx;
}
.menu-text {
  flex: 1;
  font-size: 30rpx;
}
.menu-arrow {
  color: #c0c4cc;
  font-size: 36rpx;
}
</style>
