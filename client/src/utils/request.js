/**
 * request.js —— 统一请求封装
 * - H5 端走 vite devServer 的 /api 代理
 * - 小程序 / App 端走绝对地址（打包后由 config 决定）
 * - 已登录时自动附带 Authorization: Bearer <token>
 * - 401 时自动清除本地登录态并广播 auth:expired 事件
 */
import { getApiBase } from './config'

const TOKEN_KEY = 'zs_token'
const USER_KEY = 'zs_user'

export function getToken() {
  return uni.getStorageSync(TOKEN_KEY) || ''
}

export function setToken(token) {
  uni.setStorageSync(TOKEN_KEY, token)
}

export function clearToken() {
  uni.removeStorageSync(TOKEN_KEY)
}

export function getStoredUser() {
  try {
    const raw = uni.getStorageSync(USER_KEY)
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return null
  }
}

export function setStoredUser(user) {
  if (user) uni.setStorageSync(USER_KEY, JSON.stringify(user))
  else uni.removeStorageSync(USER_KEY)
}

export function clearAuthStorage() {
  uni.removeStorageSync(TOKEN_KEY)
  uni.removeStorageSync(USER_KEY)
}

/**
 * 核心请求
 * @param {object} opts { url, method, data, params, auth, timeout }
 */
export function request(opts = {}) {
  const {
    url,
    method = 'GET',
    data = null,
    params = null,
    timeout = 15000,
  } = opts

  return new Promise((resolve, reject) => {
    const token = getToken()
    const header = { 'Content-Type': 'application/json' }
    if (token) header.Authorization = `Bearer ${token}`

    uni.request({
      url: buildUrl(url, params),
      method,
      data,
      header,
      timeout,
      success(res) {
        const { statusCode, data: body } = res
        if (statusCode >= 200 && statusCode < 300) {
          resolve(body)
          return
        }
        const code = (body && body.code) || ''
        const msg =
          (body && body.error) || (body && body.message) || `请求失败（${statusCode}）`
        // 登录态失效：只在请求确实带了 token 时处理，避免登录页输错密码也被当成过期
        if (statusCode === 401 && token && code !== 'LOGIN_FAILED') {
          clearAuthStorage()
          try {
            uni.$emit('auth:expired', { code, message: msg })
          } catch {
            /* ignore */
          }
        }
        const err = new Error(msg)
        err.statusCode = statusCode
        err.code = code
        reject(err)
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络异常，请检查连接'))
      },
    })
  })
}

function buildUrl(url, params) {
  // 每次请求时读取：App 端用户可能在「服务器设置」里改过后端地址
  const base = getApiBase().replace(/\/$/, '')
  let full = url.startsWith('http') ? url : `${base}${url}`
  if (params) {
    const qs = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&')
    if (qs) full += (full.includes('?') ? '&' : '?') + qs
  }
  return full
}

export const http = {
  get: (url, params, opts) => request({ url, method: 'GET', params, ...opts }),
  post: (url, data, opts) => request({ url, method: 'POST', data, ...opts }),
  put: (url, data, opts) => request({ url, method: 'PUT', data, ...opts }),
  del: (url, opts) => request({ url, method: 'DELETE', ...opts }),
}
