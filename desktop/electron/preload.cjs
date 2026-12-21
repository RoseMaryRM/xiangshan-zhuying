/**
 * desktop/electron/preload.cjs —— 预加载脚本
 *
 * 思路：桌面端与浏览器 H5 跑的是同一份 H5 代码，需要一个只读标记来区分「我在 EXE 里」。
 * 安全基线要求开启 contextIsolation + sandbox，因此这里只用 contextBridge 暴露
 * window.desktop = { isDesktop, version, platform } 三个只读字段，不暴露任何 Node / IPC 能力。
 * 页面侧通过 utils/platform.js 读取 window.desktop.isDesktop。
 */
const { contextBridge } = require('electron')

const versionArg = process.argv.find((a) => a.startsWith('--zs-version='))
const version = versionArg ? versionArg.slice('--zs-version='.length) : ''

contextBridge.exposeInMainWorld(
  'desktop',
  Object.freeze({
    isDesktop: true,
    version,
    platform: process.platform,
  })
)
