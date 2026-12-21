<template>
  <view class="page">
    <view v-if="!store.isLogin" class="need-login">
      <view class="nl-icon">
        <AppIcon name="lock" :size="28" :stroke-width="1.3" />
      </view>
      <text class="nl-title">登录后管理拍摄计划</text>
      <text class="nl-desc">拍摄计划与账号绑定，登录后可新建计划、记录完成情况。</text>
      <view class="nl-btn" @tap="toLogin">
        <text class="nl-btn-text">去登录 / 注册</text>
      </view>
    </view>
    <block v-else>
      <view class="tip">
        <view class="tip-head">
          <view class="tip-icon">
            <AppIcon name="calendar" :size="18" />
          </view>
          <text class="tip-title">拍摄计划</text>
        </view>
        <text class="tip-desc">根据天气与月相指数制定拍摄计划，后续接入后端 plans 接口。</text>
      </view>
      <view class="placeholder">
        <view class="ph-icon">
          <AppIcon name="calendar" :size="34" :stroke-width="1.3" />
        </view>
        <text class="ph-text">计划管理待接入</text>
      </view>
    </block>
  </view>
</template>

<script setup>
/**
 * pages/plans/plans.vue —— 拍摄计划（一期占位页）
 * 思路：
 *  - 未登录时展示拦截页（锁图标 + 去登录），登录后回到本页；
 *  - 后端 /api/plans 已具备完整的计划 CRUD、状态机与拍摄记录能力，客户端计划管理界面
 *    作为后续迭代接入，这里先保留入口与登录校验，保证「我的」菜单结构完整。
 */
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import { applyPageChrome } from '../../stores/theme'
import { useUserStore, goLogin } from '../../stores/user'

const store = useUserStore()

function toLogin() {
  goLogin('/pages/plans/plans')
}

onShow(() => {
  applyPageChrome()
  if (store.isLogin) store.refreshMe().catch(() => {})
})
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}
.need-login {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 96rpx 40rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
}
.nl-icon {
  width: 100rpx;
  height: 100rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-icon-bg);
  border: 1rpx solid var(--zs-line);
  border-radius: 14rpx;
  color: var(--zs-text-3);
  margin-bottom: 22rpx;
}
.nl-title {
  font-size: 32rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.nl-desc {
  font-size: 24rpx;
  color: var(--zs-text-3);
  text-align: center;
  margin-top: 10rpx;
  line-height: 1.6;
}
.nl-btn {
  margin-top: 32rpx;
  padding: 18rpx 56rpx;
  background: var(--zs-primary);
  border-radius: 12rpx;
}
.nl-btn-text {
  font-size: 28rpx;
  font-weight: 600;
  color: #fff;
}
.tip {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 28rpx;
}
.tip-head {
  display: flex;
  align-items: center;
  gap: 14rpx;
}
.tip-icon {
  width: 52rpx;
  height: 52rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-icon-bg);
  border: 1rpx solid var(--zs-line);
  border-radius: 10rpx;
  color: var(--zs-text-2);
}
.tip-title {
  font-size: 32rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.tip-desc {
  display: block;
  font-size: 26rpx;
  color: var(--zs-text-3);
  margin-top: 14rpx;
  line-height: 1.6;
}
.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 120rpx 0;
  color: var(--zs-text-3);
}
.ph-icon {
  width: 120rpx;
  height: 120rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1rpx dashed var(--zs-line-strong);
  border-radius: 16rpx;
  color: var(--zs-text-3);
}
.ph-text {
  color: var(--zs-text-3);
  margin-top: 20rpx;
  font-size: 26rpx;
  letter-spacing: 0.04em;
}
</style>
