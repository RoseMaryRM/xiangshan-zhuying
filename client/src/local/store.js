/**
 * local/store.js —— 本机离线模式的账号数据（本地存储）
 *
 * 设计思路：
 *  - APK 独立运行时没有后端数据库，账号、资料、头像都保存在手机本地存储（uni.setStorageSync，
 *    H5/WebView 下即 localStorage），键名统一以 zs_local_ 开头，与登录态（zs_token / zs_user）分开；
 *  - 本地 token 形如 "local.<用户id>.<时间戳>"，仅用于标识当前登录的是哪个本地账号，
 *    不做加密签名（数据只在设备本地，不跨设备同步）；
 *  - 首次使用自动写入演示账号 demo / demo123，打开即可体验登录后的资料页；
 *  - 计划/记录等业务数据在客户端尚未开放（计划页为一期占位），统计统一返回 0，接口形状与后端一致。
 */
const USERS_KEY = 'zs_local_users'

function readUsers() {
  try {
    const raw = uni.getStorageSync(USERS_KEY)
    if (!raw) return []
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function writeUsers(list) {
  try {
    uni.setStorageSync(USERS_KEY, JSON.stringify(list))
  } catch {
    /* 存储不可用时静默失败，不影响页面 */
  }
}

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function localError(message, status = 400, code = '') {
  const err = new Error(message)
  err.statusCode = status
  err.code = code
  return err
}

/** 对外暴露的用户字段白名单（与后端 publicUser 一致，不含密码） */
export function publicUser(u) {
  if (!u) return null
  return {
    id: u.id,
    username: u.username,
    nickname: u.nickname,
    avatar_url: u.avatar_url || '',
    bio: u.bio || '',
    role: u.role || 'user',
    home_city: u.home_city || '',
    home_lat: u.home_lat ?? null,
    home_lon: u.home_lon ?? null,
    created_at: u.created_at || '',
    updated_at: u.updated_at || '',
  }
}

/** 首次运行写入演示账号 */
export function ensureLocalSeed() {
  const users = readUsers()
  if (users.some((u) => u.username === 'demo')) return
  const ts = nowText()
  users.push({
    id: 1,
    username: 'demo',
    password: 'demo123',
    nickname: '追光者',
    avatar_url: '',
    bio: '本机演示账号（数据仅保存在本机）',
    role: 'user',
    home_city: '北京',
    home_lat: 39.9042,
    home_lon: 116.4074,
    created_at: ts,
    updated_at: ts,
  })
  writeUsers(users)
}

export function issueToken(user) {
  return `local.${user.id}.${Date.now().toString(36)}`
}

/** 由本地 token 解析当前用户；token 无效返回 null */
export function userFromToken(token) {
  if (!token || typeof token !== 'string' || !token.startsWith('local.')) return null
  const id = Number(token.split('.')[1])
  if (!Number.isFinite(id)) return null
  return readUsers().find((u) => u.id === id) || null
}

export function register({ username, password, nickname }) {
  const name = String(username || '').trim()
  if (!name) throw localError('用户名不能为空')
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) throw localError('用户名需为 3–20 位字母、数字或下划线')
  const pwd = String(password || '')
  if (pwd.length < 6) throw localError('密码至少 6 位')
  if (pwd.length > 64) throw localError('密码不能超过 64 位')
  const nick = nickname ? String(nickname).trim() : name
  if (nick.length > 20) throw localError('昵称不能超过 20 个字符')

  const users = readUsers()
  if (users.some((u) => u.username === name)) throw localError('用户名已被注册', 409, 'USERNAME_TAKEN')

  const ts = nowText()
  const maxId = users.reduce((m, u) => Math.max(m, u.id || 0), 0)
  const user = {
    id: maxId + 1,
    username: name,
    password: pwd,
    nickname: nick,
    avatar_url: '',
    bio: '',
    role: 'user',
    home_city: '',
    home_lat: null,
    home_lon: null,
    created_at: ts,
    updated_at: ts,
  }
  users.push(user)
  writeUsers(users)
  return { token: issueToken(user), user: publicUser(user) }
}

export function login({ username, password }) {
  const name = String(username || '').trim()
  const pwd = String(password || '')
  const user = readUsers().find((u) => u.username === name)
  if (!user || user.password !== pwd) throw localError('用户名或密码错误', 401, 'LOGIN_FAILED')
  return { token: issueToken(user), user: publicUser(user) }
}

export function updateUser(user, body = {}) {
  const users = readUsers()
  const target = users.find((u) => u.id === user.id)
  if (!target) throw localError('用户不存在', 404, 'NOT_FOUND')
  if (body.nickname !== undefined) {
    const nick = String(body.nickname || '').trim()
    if (!nick) throw localError('昵称不能为空')
    if (nick.length > 20) throw localError('昵称不能超过 20 个字符')
    target.nickname = nick
  }
  if (body.bio !== undefined) target.bio = String(body.bio || '').slice(0, 200)
  if (body.avatar_url !== undefined) target.avatar_url = String(body.avatar_url || '').slice(0, 300000)
  if (body.home_city !== undefined) target.home_city = String(body.home_city || '').slice(0, 40)
  if (body.home_lat !== undefined && body.home_lat !== null && body.home_lat !== '') {
    const lat = Number(body.home_lat)
    if (Number.isFinite(lat) && lat >= -90 && lat <= 90) target.home_lat = lat
  }
  if (body.home_lon !== undefined && body.home_lon !== null && body.home_lon !== '') {
    const lon = Number(body.home_lon)
    if (Number.isFinite(lon) && lon >= -180 && lon <= 180) target.home_lon = lon
  }
  target.updated_at = nowText()
  writeUsers(users)
  return publicUser(target)
}

export function changePassword(user, oldPassword, newPassword) {
  const users = readUsers()
  const target = users.find((u) => u.id === user.id)
  if (!target) throw localError('用户不存在', 404, 'NOT_FOUND')
  if (target.password !== String(oldPassword || '')) throw localError('原密码不正确')
  const next = String(newPassword || '')
  if (next.length < 6) throw localError('新密码至少 6 位')
  if (next.length > 64) throw localError('新密码不能超过 64 位')
  if (next === target.password) throw localError('新密码不能与原密码相同')
  target.password = next
  target.updated_at = nowText()
  writeUsers(users)
  return { ok: true, message: '密码已更新' }
}

/** 个人统计：本机暂无计划/记录业务数据，返回与后端一致的结构 */
export function localStats() {
  return { plans: 0, completed_plans: 0, records: 0 }
}
