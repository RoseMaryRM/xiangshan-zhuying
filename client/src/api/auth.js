/**
 * api/auth.js —— 登录 / 注册 / 用户信息
 */
import { http } from '../utils/request'

export function login(username, password) {
  return http.post('/api/auth/login', { username, password })
}

export function register(payload) {
  return http.post('/api/auth/register', payload)
}

export function getProfile() {
  return http.get('/api/users/me', null, { auth: true })
}
