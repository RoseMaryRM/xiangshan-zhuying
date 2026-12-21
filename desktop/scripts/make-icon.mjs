/**
 * desktop/scripts/make-icon.mjs —— 生成应用图标 build/icon.ico
 *
 * 思路：不依赖任何图像库，用 Node 内置 zlib 手写一个 256×256 的 PNG（渐变圆角底 + 月牙 + 山形），
 * 再套上 ICO 文件头（ICO 允许直接内嵌 PNG，Windows Vista 及以上均支持）。
 * 图标元素呼应「向山逐影」：夜色渐变 + 一弯月牙 + 远山剪影。
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.resolve(__dirname, '..', 'build')
const OUT_FILE = path.join(OUT_DIR, 'icon.ico')

const W = 256
const H = 256
const R = 52 // 圆角半径

/** 点是否在多边形内（射线法） */
function inPolygon(px, py, pts) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** 圆角矩形判定 */
function inRoundRect(x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false
  const cx = Math.min(Math.max(x, R), W - R)
  const cy = Math.min(Math.max(y, R), H - R)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= R * R
}

// 远山剪影（两座山峰）
const mountainA = [
  [20, 236],
  [96, 150],
  [140, 196],
  [172, 236],
]
const mountainB = [
  [118, 236],
  [182, 164],
  [236, 236],
]

function pixel(x, y) {
  if (!inRoundRect(x, y)) return [0, 0, 0, 0] // 圆角外透明
  // 对角线渐变：#2f6fed → #16b8a6
  const t = (x + y) / (W + H)
  let r = Math.round(0x2f + (0x16 - 0x2f) * t)
  let g = Math.round(0x6f + (0xb8 - 0x6f) * t)
  let b = Math.round(0xed + (0xa6 - 0xed) * t)

  // 月牙：大圆减去偏移小圆
  const dx1 = x - 152
  const dy1 = y - 96
  const dx2 = x - 172
  const dy2 = y - 84
  const inMoon = dx1 * dx1 + dy1 * dy1 <= 58 * 58 && dx2 * dx2 + dy2 * dy2 > 52 * 52
  if (inMoon) return [255, 255, 255, 255]

  // 山形：白色半透明叠加
  if (inPolygon(x, y, mountainA) || inPolygon(x, y, mountainB)) {
    const a = 0.92
    r = Math.round(r * (1 - a) + 255 * a)
    g = Math.round(g * (1 - a) + 255 * a)
    b = Math.round(b * (1 - a) + 255 * a)
    return [r, g, b, 255]
  }
  return [r, g, b, 255]
}

// 组装 RGBA 原始像素（每行前加一个 filter 字节 0）
const raw = Buffer.alloc((W * 4 + 1) * H)
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0
  for (let x = 0; x < W; x++) {
    const [r, g, b, a] = pixel(x, y)
    const o = y * (W * 4 + 1) + 1 + x * 4
    raw[o] = r
    raw[o + 1] = g
    raw[o + 2] = b
    raw[o + 3] = a
  }
}

// PNG 编码（CRC32 表）
const crcTable = (() => {
  const table = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buf) {
  let crc = 0xffffffff
  for (const b of buf) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typeAndData))
  return Buffer.concat([len, typeAndData, crc])
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(W, 0)
ihdr.writeUInt32BE(H, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // color type: RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

// ICO 容器：ICONDIR(6) + ICONDIRENTRY(16) + PNG 数据
const ico = Buffer.alloc(22 + png.length)
ico.writeUInt16LE(0, 0) // reserved
ico.writeUInt16LE(1, 2) // type: icon
ico.writeUInt16LE(1, 4) // count
ico[6] = 0 // width 256 用 0 表示
ico[7] = 0 // height 256 用 0 表示
ico[8] = 0 // color count
ico[9] = 0 // reserved
ico.writeUInt16LE(1, 10) // planes
ico.writeUInt16LE(32, 12) // bit count
ico.writeUInt32LE(png.length, 14) // bytes in resource
ico.writeUInt32LE(22, 18) // image offset
png.copy(ico, 22)

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.writeFileSync(OUT_FILE, ico)
console.log(`[icon] 已生成 ${OUT_FILE}（${ico.length} 字节）`)

// 同时导出 PNG：APK 壳工程（android-shell）用作启动图标
const pngOut = path.join(OUT_DIR, 'icon-256.png')
fs.writeFileSync(pngOut, png)
console.log(`[icon] 已生成 ${pngOut}（${png.length} 字节）`)
