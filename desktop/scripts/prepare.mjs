/**
 * desktop/scripts/prepare.mjs —— 打包前资源准备
 *
 * 思路：electron-builder 只会打包 desktop/ 目录内的文件，而桌面端需要三样「外部资源」：
 *   1. build/node/node.exe —— 独立 Node 22 运行时（不入 Git，每次打包前从当前 Node 复制）
 *   2. ../server            —— 后端源码 + node_modules（打包时由 electron-builder 复制到 resources/server）
 *   3. ../client/dist/build/h5 —— H5 构建产物（复制到 resources/web）
 * 这里在打包前统一校验并准备，缺什么就明确提示该跑哪条命令。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DESKTOP_DIR = path.resolve(__dirname, '..')
const ROOT_DIR = path.resolve(DESKTOP_DIR, '..')
const NODE_DIR = path.join(DESKTOP_DIR, 'build', 'node')
const NODE_EXE = path.join(NODE_DIR, 'node.exe')

function log(msg) {
  console.log(`[prepare] ${msg}`)
}

// 1) 复制 node.exe（优先使用环境变量 NODE_EXE 指定的路径）
const sourceNode = process.env.NODE_EXE || process.execPath
fs.mkdirSync(NODE_DIR, { recursive: true })
if (!fs.existsSync(sourceNode)) {
  console.error(`[prepare] 找不到 node 可执行文件：${sourceNode}`)
  process.exit(1)
}
fs.copyFileSync(sourceNode, NODE_EXE)
log(`node.exe 已准备：${NODE_EXE}（${(fs.statSync(NODE_EXE).size / 1024 / 1024).toFixed(1)} MB）`)

// 2) 校验后端依赖
const serverDir = path.join(ROOT_DIR, 'server')
if (!fs.existsSync(path.join(serverDir, 'node_modules', 'express'))) {
  console.error('[prepare] server/node_modules 不完整，请先在 server 目录执行 npm install')
  process.exit(1)
}
if (!fs.existsSync(path.join(serverDir, 'node_modules', 'better-sqlite3'))) {
  console.error('[prepare] 缺少 better-sqlite3，请在 server 目录执行 npm install')
  process.exit(1)
}
log('后端依赖完整')

// 3) 校验 H5 构建产物（不存在则自动构建）
const h5Index = path.join(ROOT_DIR, 'client', 'dist', 'build', 'h5', 'index.html')
if (!fs.existsSync(h5Index)) {
  log('未找到 H5 构建产物，开始构建 client ...')
  execSync('npm run build:h5', { cwd: path.join(ROOT_DIR, 'client'), stdio: 'inherit' })
}
if (!fs.existsSync(h5Index)) {
  console.error('[prepare] H5 构建产物不存在：client/dist/build/h5/index.html')
  process.exit(1)
}
log('H5 构建产物完整')

// 4) 校验图标
const icon = path.join(DESKTOP_DIR, 'build', 'icon.ico')
if (!fs.existsSync(icon)) {
  log('未找到 icon.ico，自动生成 ...')
  execSync(`node "${path.join(__dirname, 'make-icon.mjs')}"`, { cwd: DESKTOP_DIR, stdio: 'inherit' })
}
log('全部资源准备完成，可以执行 electron-builder 打包')
