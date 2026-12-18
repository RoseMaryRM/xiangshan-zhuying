<template>
  <view class="page">
    <view class="tip">
      <text class="tip-title">卫星云图</text>
      <text class="tip-desc">
        此页面将在后续步骤接入 NASA GIBS / 风云四号卫星云图与雷达拼图（地图合规：底图采用高德/腾讯，云图叠加瓦片）。
      </text>
    </view>
    <view class="placeholder">
      <text class="ph-icon">🛰️</text>
      <text class="ph-text">云图图层待接入</text>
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
