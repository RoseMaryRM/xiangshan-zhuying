/**
 * stores/user.js —— 登录态与用户资料
 *  - token 与用户信息持久化到本地存储（zs_token / zs_user），重启后自动恢复
 *  - 启动后静默拉取 /api/users/me 校验登录态并同步最新资料与统计
 *  - 任意请求返回 401 时由 request.js 清空存储并广播 auth:expired，这里同步重置状态
 */
import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import {
  login as apiLogin,
  register as apiRegister,
  getProfile,
  updateProfile as apiUpdateProfile,
  changePassword as apiChangePassword,
} from '../api/auth'
import {
  getToken,
  setToken,
  getStoredUser,
  setStoredUser,
  clearAuthStorage,
} from '../utils/request'
import { resolveAssetUrl } from '../utils/config'

let expiredListenerInstalled = false

export const useUserStore = defineStore('user', () => {
  const token = ref(getToken())
  const user = ref(getStoredUser())
  const stats = ref(null)
  /** 是否已完成一次 /api/users/me 同步（用于区分“本地有缓存”与“服务端已确认”） */
  const synced = ref(false)

  const isLogin = computed(() => !!token.value)
  const displayName = computed(() => {
    if (!user.value) return ''
    return user.value.nickname || user.value.username || ''
  })
  const avatarText = computed(() => {
    const name = displayName.value || '山'
    return name.slice(0, 1).toUpperCase()
  })
  /** 已上传的头像地址（无头像时为空串，界面回退到首字头像） */
  const avatarUrl = computed(() => resolveAssetUrl((user.value && user.value.avatar_url) || ''))
  const isAdmin = computed(() => user.value && user.value.role === 'admin')

  function applySession(newToken, newUser) {
    token.value = newToken || ''
    user.value = newUser || null
    if (newToken) setToken(newToken)
    setStoredUser(newUser || null)
    synced.value = false
  }

  function resetSession() {
    token.value = ''
    user.value = null
    stats.value = null
    synced.value = false
    clearAuthStorage()
  }

  /** 应用启动时调用：恢复本地登录态并后台校验 */
  function init() {
    token.value = getToken()
    user.value = getStoredUser()
    if (!expiredListenerInstalled) {
      expiredListenerInstalled = true
      uni.$on('auth:expired', () => {
        if (!token.value) return
        resetSession()
        try {
          uni.showToast({ title: '登录已过期，请重新登录', icon: 'none' })
        } catch {
          /* ignore */
        }
      })
    }
    if (token.value) refreshMe().catch(() => {})
  }

  async function login(username, password) {
    const res = await apiLogin(username, password)
    applySession(res.token, res.user)
    refreshMe().catch(() => {})
    return res.user
  }

  async function register(payload) {
    const res = await apiRegister(payload)
    applySession(res.token, res.user)
    refreshMe().catch(() => {})
    return res.user
  }

  /** 拉取最新用户信息与个人统计 */
  async function refreshMe() {
    if (!token.value) return null
    const res = await getProfile()
    user.value = res.user
    stats.value = res.stats || null
    setStoredUser(res.user)
    synced.value = true
    return res.user
  }

  async function updateProfile(payload) {
    const res = await apiUpdateProfile(payload)
    user.value = res.user
    setStoredUser(res.user)
    return res.user
  }

  async function changePassword(oldPassword, newPassword) {
    return apiChangePassword(oldPassword, newPassword)
  }

  function logout() {
    resetSession()
  }

  return {
    token,
    user,
    stats,
    synced,
    isLogin,
    displayName,
    avatarText,
    avatarUrl,
    isAdmin,
    init,
    login,
    register,
    refreshMe,
    updateProfile,
    changePassword,
    logout,
    resetSession,
  }
})

/**
 * 跳转到登录页，登录成功后回到 redirect 指定的页面
 * @param {string} [redirect] 登录成功后的目标页面（完整路径，如 /pages/plans/plans）
 */
export function goLogin(redirect = '') {
  // 只传页面路径，uni.navigateTo 会负责一次 URL 编码，避免二次编码
  const qs = redirect ? `?redirect=${redirect}` : ''
  uni.navigateTo({ url: `/pages/login/login${qs}` })
}

/** 需要登录：未登录时提示并跳转登录页，返回 false */
export function ensureLogin(redirect = '') {
  const store = useUserStore()
  if (store.isLogin) return true
  uni.showToast({ title: '请先登录', icon: 'none' })
  goLogin(redirect)
  return false
}

/** 登录成功后按 redirect 跳回目标页：tabBar 页面用 switchTab，其余用 redirectTo */
export function navigateAfterLogin(redirect) {
  if (!redirect) {
    uni.navigateBack({ fail() {} })
    return
  }
  const path = redirect.split('?')[0]
  const TAB_PAGES = ['/pages/index/index', '/pages/moon/moon', '/pages/cloudmap/cloudmap', '/pages/mine/mine']
  if (TAB_PAGES.includes(path)) {
    uni.switchTab({ url: path })
  } else {
    uni.redirectTo({
      url: redirect,
      fail() {
        uni.navigateBack({ fail() {} })
      },
    })
  }
}
