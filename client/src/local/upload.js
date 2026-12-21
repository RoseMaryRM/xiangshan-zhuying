/**
 * local/upload.js —— 本机离线模式的图片上传（头像等）
 *
 * 设计思路：
 *  - 没有后端时无法把图片存到服务器，改为「压缩后转成 dataURL 存进本地存储」：
 *    先 fetch 选图得到的 blob 地址 → 用 canvas 缩到最长边 720px、JPEG 0.82 压缩（通常 30~80KB），
 *    既保证头像清晰，又不会撑爆 localStorage（约 5MB）；
 *  - 返回值 { url, size } 与远程上传接口一致，url 为 data:image/jpeg;base64,...，
 *    resolveAssetUrl 对 data: 开头直接原样返回，页面 <image> 可直接显示。
 */

const MAX_EDGE = 720
const QUALITY = 0.82

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}

/** 用 canvas 压缩图片，返回 dataURL；失败时退回原图 dataURL */
async function compressImage(blob) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return blobToDataUrl(blob)
  const objUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('图片解码失败'))
      el.src = objUrl
    })
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return blobToDataUrl(blob)
    // 透明 PNG 转 JPEG 前先铺白底，避免透明区域变黑
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', QUALITY)
  } catch {
    return blobToDataUrl(blob)
  } finally {
    try {
      URL.revokeObjectURL(objUrl)
    } catch {
      /* ignore */
    }
  }
}

/**
 * 本机上传：选图临时路径 → 压缩 dataURL
 * @param {string} filePath uni.chooseImage 返回的临时路径（H5/WebView 下为 blob: 地址）
 * @returns {Promise<{url: string, size: number}>}
 */
export async function uploadImageLocal(filePath) {
  let blob
  try {
    const res = await fetch(filePath)
    blob = await res.blob()
  } catch {
    throw new Error('读取图片失败，请重新选择')
  }
  if (!blob || !blob.size) throw new Error('读取图片失败，请重新选择')
  if (blob.size > 8 * 1024 * 1024) throw new Error('图片不能超过 8MB')
  const url = await compressImage(blob)
  if (!url || !url.startsWith('data:image/')) throw new Error('图片格式不支持')
  return { url, size: blob.size }
}
