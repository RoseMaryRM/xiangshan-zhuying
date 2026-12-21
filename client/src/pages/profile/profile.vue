<template>
  <view class="page">
    <!-- 未登录兜底 -->
    <view v-if="!store.isLogin" class="guest">
      <view class="guest-icon">
        <AppIcon name="user" :size="34" :stroke-width="1.3" />
      </view>
      <text class="guest-title">尚未登录</text>
      <text class="guest-desc">登录后可查看资料、同步拍摄计划与拍摄记录</text>
      <view class="guest-btn" @tap="toLogin">去登录</view>
    </view>

    <block v-else>
      <!-- 个人卡片 -->
      <view class="card profile">
        <view class="avatar-wrap" @tap="changeAvatar">
          <view class="avatar">
            <image v-if="store.avatarUrl" :src="store.avatarUrl" class="avatar-img" mode="aspectFill" />
            <text v-else class="avatar-text">{{ store.avatarText }}</text>
          </view>
          <view class="avatar-badge">
            <AppIcon name="camera" :size="11" :stroke-width="1.6" />
          </view>
        </view>
        <view class="profile-main">
          <view class="profile-name-row">
            <text class="profile-name">{{ store.displayName }}</text>
            <text v-if="store.isAdmin" class="badge">ADMIN</text>
          </view>
          <text class="profile-account">@{{ store.user.username }}</text>
          <text v-if="store.user.bio" class="profile-bio">{{ store.user.bio }}</text>
        </view>
      </view>

      <!-- 个人统计 -->
      <view class="stats">
        <view class="stat">
          <text class="stat-num">{{ statNum('plans') }}</text>
          <text class="stat-label">计划</text>
        </view>
        <view class="stat">
          <text class="stat-num">{{ statNum('completed_plans') }}</text>
          <text class="stat-label">已完成</text>
        </view>
        <view class="stat">
          <text class="stat-num">{{ statNum('records') }}</text>
          <text class="stat-label">拍摄记录</text>
        </view>
      </view>

      <!-- 资料编辑 -->
      <view class="section">
        <view class="section-head">
          <text class="section-en">PROFILE</text>
          <text class="section-title">资料编辑</text>
        </view>
        <view class="field">
          <text class="field-label">昵称</text>
          <view class="field-box">
            <AppIcon name="edit" :size="16" class="field-icon" />
            <input
              v-model="profile.nickname"
              class="field-input"
              placeholder="1–20 个字符"
              placeholder-class="field-ph"
              :maxlength="20"
            />
          </view>
        </view>
        <view class="field">
          <text class="field-label">常用城市</text>
          <view class="field-box">
            <AppIcon name="pin" :size="16" class="field-icon" />
            <input
              v-model="profile.home_city"
              class="field-input"
              placeholder="如：杭州"
              placeholder-class="field-ph"
              :maxlength="40"
            />
          </view>
        </view>
        <view class="field">
          <text class="field-label">简介</text>
          <view class="field-box area">
            <textarea
              v-model="profile.bio"
              class="field-textarea"
              placeholder="介绍一下你的拍摄偏好…"
              placeholder-class="field-ph"
              :maxlength="200"
              auto-height
            />
          </view>
        </view>
        <view class="btn primary" :class="{ disabled: savingProfile }" @tap="saveProfile">
          <text class="btn-text">{{ savingProfile ? '保存中…' : '保存资料' }}</text>
        </view>
      </view>

      <!-- 修改密码 -->
      <view class="section">
        <view class="section-head">
          <text class="section-en">SECURITY</text>
          <text class="section-title">修改密码</text>
        </view>
        <view class="field">
          <text class="field-label">原密码</text>
          <view class="field-box">
            <AppIcon name="lock" :size="16" class="field-icon" />
            <input
              v-model="pwd.old"
              class="field-input"
              :password="true"
              placeholder="输入当前密码"
              placeholder-class="field-ph"
              :maxlength="64"
            />
          </view>
        </view>
        <view class="field">
          <text class="field-label">新密码</text>
          <view class="field-box">
            <AppIcon name="key" :size="16" class="field-icon" />
            <input
              v-model="pwd.next"
              class="field-input"
              :password="true"
              placeholder="至少 6 位字符"
              placeholder-class="field-ph"
              :maxlength="64"
            />
          </view>
        </view>
        <view class="field">
          <text class="field-label">确认新密码</text>
          <view class="field-box">
            <AppIcon name="key" :size="16" class="field-icon" />
            <input
              v-model="pwd.confirm"
              class="field-input"
              :password="true"
              placeholder="再次输入新密码"
              placeholder-class="field-ph"
              :maxlength="64"
            />
          </view>
        </view>
        <view class="btn" :class="{ disabled: savingPwd }" @tap="savePassword">
          <text class="btn-text">{{ savingPwd ? '提交中…' : '修改密码' }}</text>
        </view>
      </view>

      <!-- 退出登录 -->
      <view class="logout" @tap="doLogout">
        <AppIcon name="logout" :size="18" />
        <text class="logout-text">退出登录</text>
      </view>

      <view class="meta">
        <text class="meta-text">账号 ID {{ store.user.id }} · 注册于 {{ joinDate }}</text>
      </view>
    </block>
  </view>
</template>

<script setup>
/**
 * pages/profile/profile.vue —— 个人资料
 * 思路：
 *  - 登录后从 /api/users/me 同步资料与统计（计划 / 已完成 / 拍摄记录）；
 *  - 头像：有 avatar_url 显示图片，否则回退首字渐变块；点击头像可选图 → 上传 /api/upload → 写回资料；
 *  - 表单分两块：资料编辑（昵称 / 常用城市 / 简介）与修改密码，各自独立保存态，互不阻塞；
 *  - 未登录时显示兜底页引导去登录，登录成功后按 redirect 回到本页。
 */
import { ref, reactive, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import { useUserStore, goLogin } from '../../stores/user'
import { applyPageChrome } from '../../stores/theme'
import { uploadImage } from '../../api/upload'

const store = useUserStore()
const savingProfile = ref(false)
const savingPwd = ref(false)
const avatarUploading = ref(false)

const profile = reactive({ nickname: '', home_city: '', bio: '' })
const pwd = reactive({ old: '', next: '', confirm: '' })

function statNum(key) {
  return store.stats && typeof store.stats[key] === 'number' ? store.stats[key] : '—'
}

const joinDate = computed(() => {
  const raw = store.user && store.user.created_at ? String(store.user.created_at) : ''
  return raw ? raw.slice(0, 10) : '—'
})

function syncForm() {
  const u = store.user || {}
  profile.nickname = u.nickname || ''
  profile.home_city = u.home_city || ''
  profile.bio = u.bio || ''
}

/** 点击头像：选图并上传，成功后写入 avatar_url */
function changeAvatar() {
  if (avatarUploading.value) return
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success(res) {
      const file = res.tempFiles && res.tempFiles[0]
      if (file && file.size && file.size > 5 * 1024 * 1024) {
        uni.showToast({ title: '图片不能超过 5MB', icon: 'none' })
        return
      }
      const p = res.tempFilePaths && res.tempFilePaths[0]
      if (p) uploadAvatar(p)
    },
  })
}

async function uploadAvatar(filePath) {
  avatarUploading.value = true
  try {
    const up = await uploadImage(filePath)
    await store.updateProfile({ avatar_url: up.url })
    uni.showToast({ title: '头像已更新', icon: 'success' })
  } catch (e) {
    uni.showToast({ title: e.message || '头像上传失败', icon: 'none' })
  } finally {
    avatarUploading.value = false
  }
}

async function saveProfile() {
  if (savingProfile.value) return
  const nickname = profile.nickname.trim()
  if (!nickname) {
    uni.showToast({ title: '昵称不能为空', icon: 'none' })
    return
  }
  savingProfile.value = true
  try {
    await store.updateProfile({
      nickname,
      home_city: profile.home_city.trim(),
      bio: profile.bio.trim(),
    })
    uni.showToast({ title: '资料已保存', icon: 'success' })
  } catch (e) {
    uni.showToast({ title: e.message || '保存失败', icon: 'none' })
  } finally {
    savingProfile.value = false
  }
}

async function savePassword() {
  if (savingPwd.value) return
  if (!pwd.old || !pwd.next) {
    uni.showToast({ title: '请填写原密码与新密码', icon: 'none' })
    return
  }
  if (pwd.next.length < 6) {
    uni.showToast({ title: '新密码至少 6 位', icon: 'none' })
    return
  }
  if (pwd.next !== pwd.confirm) {
    uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
    return
  }
  if (pwd.next === pwd.old) {
    uni.showToast({ title: '新密码不能与原密码相同', icon: 'none' })
    return
  }
  savingPwd.value = true
  try {
    await store.changePassword(pwd.old, pwd.next)
    pwd.old = ''
    pwd.next = ''
    pwd.confirm = ''
    uni.showToast({ title: '密码已更新', icon: 'success' })
  } catch (e) {
    uni.showToast({ title: e.message || '修改失败', icon: 'none' })
  } finally {
    savingPwd.value = false
  }
}

function doLogout() {
  uni.showModal({
    title: '退出登录',
    content: '确定退出当前账号？',
    success(res) {
      if (res.confirm) {
        store.logout()
        uni.showToast({ title: '已退出登录', icon: 'none' })
      }
    },
  })
}

function toLogin() {
  goLogin('/pages/profile/profile')
}

onShow(() => {
  applyPageChrome()
  syncForm()
  if (store.isLogin) {
    store
      .refreshMe()
      .then(() => syncForm())
      .catch(() => {})
  }
})
</script>

<style lang="scss" scoped>
.page {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  min-height: 100vh;
  padding: 24rpx 24rpx 80rpx;
  background: var(--zs-bg);
}

/* ============ 未登录 ============ */
.guest {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 120rpx 40rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
}
.guest-icon {
  width: 120rpx;
  height: 120rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-icon-bg);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  color: var(--zs-text-3);
  margin-bottom: 24rpx;
}
.guest-title {
  font-size: 34rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.guest-desc {
  font-size: 24rpx;
  color: var(--zs-text-3);
  margin-top: 10rpx;
  text-align: center;
}
.guest-btn {
  margin-top: 36rpx;
  padding: 18rpx 64rpx;
  background: var(--zs-primary);
  border-radius: 12rpx;
  font-size: 28rpx;
  font-weight: 600;
  color: #fff;
}

/* ============ 个人卡片 ============ */
.card {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 32rpx;
}
.profile {
  display: flex;
  align-items: flex-start;
  gap: 24rpx;
}
.avatar-wrap {
  position: relative;
  flex-shrink: 0;
  cursor: pointer;
}
.avatar {
  width: 104rpx;
  height: 104rpx;
  border-radius: 16rpx;
  background: linear-gradient(140deg, #2f6fed, #16b8a6);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}
.avatar-img {
  width: 100%;
  height: 100%;
  display: block;
}
.avatar-badge {
  position: absolute;
  right: -8rpx;
  bottom: -8rpx;
  width: 40rpx;
  height: 40rpx;
  border-radius: 12rpx;
  background: var(--zs-primary);
  border: 3rpx solid var(--zs-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
html.dark .avatar {
  background: linear-gradient(140deg, #1b3a8f, #0e6b66);
}
.avatar-text {
  color: #fff;
  font-size: 44rpx;
  font-weight: 600;
}
.profile-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.profile-name-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}
.profile-name {
  font-size: 34rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.badge {
  font-size: 18rpx;
  padding: 2rpx 10rpx;
  border: 1rpx solid var(--zs-accent);
  border-radius: 6rpx;
  color: var(--zs-accent);
  letter-spacing: 1rpx;
  font-family: Consolas, 'SFMono-Regular', Menlo, monospace;
}
.profile-account {
  font-size: 24rpx;
  color: var(--zs-text-3);
  margin-top: 6rpx;
}
.profile-bio {
  font-size: 24rpx;
  color: var(--zs-text-2);
  margin-top: 10rpx;
  line-height: 1.5;
}

/* ============ 统计 ============ */
.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12rpx;
  margin-top: 20rpx;
}
.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 22rpx 8rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 12rpx;
}
.stat-num {
  font-size: 36rpx;
  font-weight: 700;
  color: var(--zs-text-1);
  font-variant-numeric: tabular-nums;
}
.stat-label {
  font-size: 20rpx;
  color: var(--zs-text-3);
  margin-top: 4rpx;
}

/* ============ 分区 ============ */
.section {
  margin-top: 24rpx;
  padding: 28rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}
.section-head {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
  padding-bottom: 16rpx;
  border-bottom: 1rpx solid var(--zs-line);
}
.section-en {
  font-size: 20rpx;
  letter-spacing: 1rpx;
  color: var(--zs-text-3);
  font-family: Consolas, 'SFMono-Regular', Menlo, monospace;
}
.section-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}

/* ============ 表单 ============ */
.field {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
.field-label {
  font-size: 22rpx;
  color: var(--zs-text-3);
}
.field-box {
  display: flex;
  align-items: center;
  gap: 12rpx;
  height: 84rpx;
  padding: 0 22rpx;
  background: var(--zs-bg-2);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 10rpx;
}
.field-box.area {
  height: auto;
  min-height: 120rpx;
  padding: 16rpx 22rpx;
  align-items: flex-start;
}
.field-box:focus-within {
  border-color: var(--zs-primary);
}
.field-icon {
  color: var(--zs-text-3);
}
.field-box :deep(uni-input) {
  background-color: transparent;
}
.field-input {
  flex: 1;
  height: 100%;
  font-size: 27rpx;
  color: var(--zs-text-1);
  background-color: transparent;
}
.field-textarea {
  flex: 1;
  width: 100%;
  min-height: 88rpx;
  font-size: 27rpx;
  line-height: 1.6;
  color: var(--zs-text-1);
  background-color: transparent;
}
.field-ph {
  color: var(--zs-text-3);
}

/* ============ 按钮 ============ */
.btn {
  height: 84rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-bg-2);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 10rpx;
  cursor: pointer;
  margin-top: 4rpx;
}
.btn.primary {
  background: var(--zs-primary);
  border-color: var(--zs-primary);
}
.btn.disabled {
  opacity: 0.7;
}
.btn-text {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.btn.primary .btn-text {
  color: #fff;
}

/* ============ 退出 ============ */
.logout {
  margin-top: 28rpx;
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 12rpx;
  color: var(--zs-warn);
  cursor: pointer;
}
.logout-text {
  font-size: 28rpx;
  color: var(--zs-warn);
}
.meta {
  margin-top: 24rpx;
  text-align: center;
}
.meta-text {
  font-size: 20rpx;
  color: var(--zs-text-3);
  font-family: Consolas, 'SFMono-Regular', Menlo, monospace;
}
</style>
