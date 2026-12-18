/**
 * request.js —— 统一请求封装
 * - H5 端走 vite devServer 的 /api 代理
 * - 小程序 / App 端走绝对地址（打包后由 config 决定）
 */
import { API_BASE } from './config'

const TOKEN_KEY = 'zs_token'

export function getToken() {
  return uni.getStorageSync(TOKEN_KEY) || ''
}

export function setToken(token) {
  uni.setStorageSync(TOKEN_KEY, token)
}

export function clearToken() {
  uni.removeStorageSync(TOKEN_KEY)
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
    auth = false,
    timeout = 15000,
  } = opts

  return new Promise((resolve, reject) => {
    const token = getToken()
    const header = { 'Content-Type': 'application/json' }
    if (auth && token) header.Authorization = `Bearer ${token}`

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
        } else {
          const msg =
            (body && body.error) || (body && body.message) || `请求失败（${statusCode}）`
          reject(new Error(msg))
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络异常，请检查连接'))
      },
    })
  })
}

function buildUrl(url, params) {
  const base = API_BASE.replace(/\/$/, '')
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
