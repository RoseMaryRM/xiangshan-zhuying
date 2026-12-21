/**
 * api/upload.js —— 图片上传（头像 / 作品图）
 * 后端接口：POST /api/upload，字段名 file，需登录，最大 5MB
 * 本机离线模式（APK 独立运行）：不经过网络，由 local/upload.js 压缩成 dataURL 存本地
 */
import { getApiBase, isLocalMode } from '../utils/config'
import { getToken } from '../utils/request'
import { uploadImageLocal } from '../local/upload'

/**
 * 上传单张图片
 * @param {string} filePath uni.chooseImage 返回的本地临时路径
 * @returns {Promise<{ url: string, size: number }>}
 */
export function uploadImage(filePath) {
  if (isLocalMode()) return uploadImageLocal(filePath)
  return new Promise((resolve, reject) => {
    const token = getToken()
    const base = getApiBase().replace(/\/$/, '')
    const header = {}
    if (token) header.Authorization = `Bearer ${token}`

    uni.uploadFile({
      url: `${base}/api/upload`,
      filePath,
      name: 'file',
      header,
      success(res) {
        let body = res.data
        if (typeof body === 'string') {
          try {
            body = JSON.parse(body)
          } catch {
            body = null
          }
        }
        if (res.statusCode >= 200 && res.statusCode < 300 && body && body.url) {
          resolve(body)
          return
        }
        const msg = (body && (body.error || body.message)) || `上传失败（${res.statusCode}）`
        reject(new Error(msg))
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '上传失败，请检查网络'))
      },
    })
  })
}
