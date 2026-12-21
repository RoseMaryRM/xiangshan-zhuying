<template>
  <view class="page">
    <!-- 品牌区 -->
    <view class="brand">
      <view class="brand-mark">
        <AppIcon name="sparkle" :size="26" :stroke-width="1.4" />
      </view>
      <text class="brand-name">向山逐影</text>
      <text class="brand-sub">登录后同步拍摄计划与账号数据</text>
    </view>

    <!-- 模式切换 -->
    <view class="tabs">
      <view class="tab" :class="{ active: mode === 'login' }" @tap="switchMode('login')">
        <text class="tab-text">登录</text>
      </view>
      <view class="tab" :class="{ active: mode === 'register' }" @tap="switchMode('register')">
        <text class="tab-text">注册</text>
      </view>
    </view>

    <!-- 表单 -->
    <view class="form">
      <!-- 头像（仅注册时可选，注册成功后自动上传） -->
      <view v-if="mode === 'register'" class="avatar-field">
        <view class="avatar-picker" :class="{ filled: !!avatarPath }" @tap="chooseAvatar">
          <image v-if="avatarPath" :src="avatarPath" class="avatar-img" mode="aspectFill" />
          <AppIcon v-else name="camera" :size="30" :stroke-width="1.3" class="avatar-placeholder-icon" />
          <view class="avatar-badge">
            <AppIcon :name="avatarPath ? 'edit' : 'plus'" :size="12" :stroke-width="1.6" />
          </view>
        </view>
        <text class="avatar-hint">{{ avatarPath ? '点击更换头像' : '添加头像（选填）' }}</text>
      </view>

      <view class="field">
        <text class="field-label">USERNAME / 用户名</text>
        <view class="field-box">
          <AppIcon name="user" :size="17" class="field-icon" />
          <input
            v-model="form.username"
            class="field-input"
            placeholder="3–20 位字母、数字或下划线"
            placeholder-class="field-ph"
            :maxlength="20"
            confirm-type="next"
          />
        </view>
      </view>

      <view v-if="mode === 'register'" class="field">
        <text class="field-label">NICKNAME / 昵称</text>
        <view class="field-box">
          <AppIcon name="edit" :size="17" class="field-icon" />
          <input
            v-model="form.nickname"
            class="field-input"
            placeholder="选填，默认同用户名"
            placeholder-class="field-ph"
            :maxlength="20"
            confirm-type="next"
          />
        </view>
      </view>

      <view class="field">
        <text class="field-label">PASSWORD / 密码</text>
        <view class="field-box">
          <AppIcon name="lock" :size="17" class="field-icon" />
          <input
            v-model="form.password"
            class="field-input"
            :password="!showPassword"
            placeholder="至少 6 位字符"
            placeholder-class="field-ph"
            :maxlength="64"
            confirm-type="next"
            @confirm="mode === 'login' ? submit() : null"
          />
          <view class="field-eye" @tap="showPassword = !showPassword">
            <AppIcon :name="showPassword ? 'eye-off' : 'eye'" :size="17" />
          </view>
        </view>
      </view>

      <view v-if="mode === 'register'" class="field">
        <text class="field-label">CONFIRM / 确认密码</text>
        <view class="field-box">
          <AppIcon name="lock" :size="17" class="field-icon" />
          <input
            v-model="form.confirm"
            class="field-input"
            :password="!showPassword"
            placeholder="再次输入密码"
            placeholder-class="field-ph"
            :maxlength="64"
            confirm-type="done"
            @confirm="submit"
          />
        </view>
      </view>

      <view v-if="error" class="error-box">
        <AppIcon name="info" :size="15" />
        <text class="error-text">{{ error }}</text>
      </view>

      <view class="submit" :class="{ disabled: loading }" @tap="submit">
        <AppIcon v-if="loading" name="refresh" :size="17" />
        <text class="submit-text">{{ loading ? '请稍候…' : mode === 'login' ? '登 录' : '注册并登录' }}</text>
      </view>

      <view class="switch-tip" @tap="switchMode(mode === 'login' ? 'register' : 'login')">
        <text class="switch-tip-text">
          {{ mode === 'login' ? '还没有账号？注册一个' : '已有账号？直接登录' }}
        </text>
      </view>
    </view>

    <view class="foot">
      <text class="foot-text">拍摄计划 · 天气查询记录均与账号绑定</text>
    </view>
  </view>
</template>

<script setup>
/**
 * pages/login/login.vue —— 登录 / 注册
 * 思路：
 *  - 同一页面用分段控件切换登录与注册，共用一套表单校验与提交态；
 *  - 注册时可选头像：先在本地预览（uni.chooseImage），注册成功拿到 token 后再上传 /api/upload
 *    并写入 avatar_url——因为上传接口需要登录态，这样既不用改注册接口，也不影响注册结果；
 *  - 支持 redirect 参数：从受保护页面跳来登录，成功后自动回到原页面（见 stores/user.js）。
 */
import { ref, reactive } from 'vue'
import { onShow, onLoad } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import { useUserStore, navigateAfterLogin } from '../../stores/user'
import { applyPageChrome } from '../../stores/theme'
import { uploadImage } from '../../api/upload'

const MAX_AVATAR_SIZE = 5 * 1024 * 1024
const store = useUserStore()
const mode = ref('login')
const loading = ref(false)
const showPassword = ref(false)
const error = ref('')
const redirect = ref('')
const avatarPath = ref('')
const form = reactive({
  username: '',
  nickname: '',
  password: '',
  confirm: '',
})

function switchMode(next) {
  if (loading.value || mode.value === next) return
  mode.value = next
  error.value = ''
}

function chooseAvatar() {
  if (loading.value) return
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success(res) {
      const file = res.tempFiles && res.tempFiles[0]
      if (file && file.size && file.size > MAX_AVATAR_SIZE) {
        uni.showToast({ title: '图片不能超过 5MB', icon: 'none' })
        return
      }
      const p = res.tempFilePaths && res.tempFilePaths[0]
      if (p) avatarPath.value = p
    },
  })
}

function validate() {
  const username = form.username.trim()
  if (!username) return '请输入用户名'
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return '用户名需为 3–20 位字母、数字或下划线'
  if (!form.password) return '请输入密码'
  if (form.password.length < 6) return '密码至少 6 位'
  if (form.password.length > 64) return '密码不能超过 64 位'
  if (mode.value === 'register') {
    const nickname = form.nickname.trim()
    if (nickname.length > 20) return '昵称不能超过 20 个字符'
    if (form.confirm !== form.password) return '两次输入的密码不一致'
  }
  return ''
}

async function submit() {
  if (loading.value) return
  error.value = validate()
  if (error.value) return

  loading.value = true
  try {
    const username = form.username.trim()
    if (mode.value === 'login') {
      await store.login(username, form.password)
      uni.showToast({ title: '登录成功', icon: 'success' })
    } else {
      const nickname = form.nickname.trim()
      await store.register({
        username,
        password: form.password,
        ...(nickname ? { nickname } : {}),
      })
      // 注册成功即已登录，此时再上传头像并写入资料；上传失败不影响注册结果
      let avatarTip = ''
      if (avatarPath.value) {
        try {
          const up = await uploadImage(avatarPath.value)
          await store.updateProfile({ avatar_url: up.url })
        } catch (e) {
          avatarTip = '头像上传失败，可稍后在资料页更换'
        }
      }
      uni.showToast({ title: avatarTip || '注册成功', icon: avatarTip ? 'none' : 'success' })
    }
    setTimeout(() => navigateAfterLogin(redirect.value), 420)
  } catch (e) {
    error.value = e && e.message ? e.message : '操作失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onLoad((options) => {
  if (options && options.redirect) {
    try {
      redirect.value = decodeURIComponent(options.redirect)
    } catch {
      redirect.value = options.redirect
    }
  }
})

onShow(() => applyPageChrome())
</script>

<style lang="scss" scoped>
.page {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  min-height: 100vh;
  padding: 48rpx 36rpx 60rpx;
  background: var(--zs-bg);
}

/* ============ 品牌区 ============ */
.brand {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-bottom: 48rpx;
}
.brand-mark {
  width: 92rpx;
  height: 92rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 16rpx;
  color: var(--zs-primary);
  margin-bottom: 24rpx;
}
.brand-name {
  font-size: 48rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: var(--zs-text-1);
}
.brand-sub {
  font-size: 24rpx;
  color: var(--zs-text-3);
  margin-top: 8rpx;
}

/* ============ 模式切换（机能分段控件） ============ */
.tabs {
  display: flex;
  background: var(--zs-bg-2);
  border: 1rpx solid var(--zs-line);
  border-radius: 12rpx;
  padding: 6rpx;
  margin-bottom: 32rpx;
}
.tab {
  flex: 1;
  height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8rpx;
  cursor: pointer;
  transition: background 0.16s ease;
}
.tab-text {
  font-size: 28rpx;
  font-weight: 500;
  color: var(--zs-text-3);
}
.tab.active {
  background: var(--zs-card);
  box-shadow: var(--zs-shadow-sm);
}
.tab.active .tab-text {
  color: var(--zs-text-1);
  font-weight: 600;
}

/* ============ 表单 ============ */
.form {
  display: flex;
  flex-direction: column;
  gap: 26rpx;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}
.field-label {
  font-size: 20rpx;
  letter-spacing: 1rpx;
  color: var(--zs-text-3);
  font-family: Consolas, 'SFMono-Regular', Menlo, monospace;
}
.field-box {
  display: flex;
  align-items: center;
  gap: 14rpx;
  height: 92rpx;
  padding: 0 24rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 12rpx;
}
.field-box:focus-within {
  border-color: var(--zs-primary);
}
.field-icon {
  color: var(--zs-text-3);
}
/* uni-app H5 的 uni-input 自带白色背景，夜晚模式需要去掉 */
.field-box :deep(uni-input) {
  background-color: transparent;
}
.field-input {
  flex: 1;
  height: 100%;
  font-size: 28rpx;
  color: var(--zs-text-1);
  background-color: transparent;
}
.field-ph {
  color: var(--zs-text-3);
}
.field-eye {
  width: 56rpx;
  height: 56rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--zs-text-3);
  cursor: pointer;
}

/* ============ 头像选择（注册） ============ */
.avatar-field {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 4rpx 0 2rpx;
}
.avatar-picker {
  position: relative;
  width: 148rpx;
  height: 148rpx;
  border-radius: 24rpx;
  background: var(--zs-bg-2);
  border: 2rpx dashed var(--zs-line-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.avatar-picker.filled {
  border-style: solid;
  border-color: var(--zs-primary);
  background: var(--zs-card);
}
.avatar-placeholder-icon {
  color: var(--zs-text-3);
}
.avatar-img {
  width: 100%;
  height: 100%;
  border-radius: 22rpx;
  display: block;
}
.avatar-badge {
  position: absolute;
  right: -8rpx;
  bottom: -8rpx;
  width: 44rpx;
  height: 44rpx;
  border-radius: 12rpx;
  background: var(--zs-primary);
  border: 3rpx solid var(--zs-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.avatar-hint {
  font-size: 22rpx;
  color: var(--zs-text-3);
  margin-top: 16rpx;
}

/* ============ 错误提示 ============ */
.error-box {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 18rpx 22rpx;
  background: var(--zs-warn-soft);
  border: 1rpx solid var(--zs-warn);
  border-radius: 10rpx;
  color: var(--zs-warn);
}
.error-text {
  font-size: 24rpx;
  color: var(--zs-warn);
  line-height: 1.5;
}

/* ============ 提交按钮 ============ */
.submit {
  height: 96rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  margin-top: 12rpx;
  background: var(--zs-primary);
  border-radius: 12rpx;
  cursor: pointer;
}
.submit.disabled {
  opacity: 0.7;
}
.submit-text {
  font-size: 30rpx;
  font-weight: 600;
  letter-spacing: 2rpx;
  color: #fff;
}

.switch-tip {
  text-align: center;
  padding: 8rpx 0;
  cursor: pointer;
}
.switch-tip-text {
  font-size: 24rpx;
  color: var(--zs-primary);
}

/* ============ 底部说明 ============ */
.foot {
  margin-top: 56rpx;
  text-align: center;
}
.foot-text {
  font-size: 22rpx;
  color: var(--zs-text-3);
}
</style>
