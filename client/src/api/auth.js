/**
 * api/auth.js —— 登录 / 注册 / 用户信息 / 资料与密码
 */
import { http } from '../utils/request'

export function login(username, password) {
  return http.post('/api/auth/login', { username, password })
}

export function register(payload) {
  return http.post('/api/auth/register', payload)
}

/** 当前用户信息 + 个人统计（计划/已完成/记录数量） */
export function getProfile() {
  return http.get('/api/users/me')
}

/** 更新个人资料：昵称、简介、头像、常用城市 */
export function updateProfile(payload) {
  return http.put('/api/users/me', payload)
}

/** 修改密码 */
export function changePassword(oldPassword, newPassword) {
  return http.put('/api/users/me/password', { old_password: oldPassword, new_password: newPassword })
}
