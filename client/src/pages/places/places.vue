<template>
  <view class="page">
    <view class="tip">
      <text class="tip-title">拍摄机位</text>
      <text class="tip-desc">收藏常用拍摄机位（位置、朝向、适合题材、海拔），后续接入后端 places 接口。</text>
    </view>
    <view class="placeholder">
      <text class="ph-icon">📷</text>
      <text class="ph-text">机位管理待接入</text>
    </view>
  </view>
</template>

<script setup></script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}
.tip {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx;
}
.tip-title {
  font-size: 32rpx;
  font-weight: 600;
}
.tip-desc {
  display: block;
  font-size: 26rpx;
  color: #8a8f99;
  margin-top: 12rpx;
  line-height: 1.6;
}
.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 120rpx 0;
}
.ph-icon {
  font-size: 100rpx;
}
.ph-text {
  color: #8a8f99;
  margin-top: 20rpx;
}
</style>
