/**
 * desktop/electron/main.cjs —— Electron 主进程（Windows 桌面端外壳）
 *
 * 设计思路（详见 docs/实现思路与参考资料.md 第十四节）：
 *  1. 桌面端不重写界面：直接加载 uni-app 的 H5 构建产物（client/dist/build/h5），
 *     由内置后端同源托管，前端相对路径 /api 无需任何改动。
 *  2. 后端不跑在 Electron 主进程里，而是用随包携带的独立 node.exe 拉起 server/src/index.js：
 *     因为 better-sqlite3 是原生模块，按 Node 22 ABI 编译，放进 Electron 进程会报 NODE_MODULE_VERSION 不匹配；
 *     独立进程零重编译、崩溃隔离，退出时用 taskkill /T /F 清理整棵进程树。
 *  3. 端口不写死 8787：先向系统要一个空闲端口，再通过环境变量 PORT 传给子进程，避免和开发中的后端冲突。
 *  4. 数据（数据库 / 上传图片 / 日志 / 窗口位置 / JWT 密钥）全部落在用户目录（%APPDATA%/向山逐影），
 *     不写安装目录，卸载升级不丢数据。
 *  5. 首次运行数据库不存在时自动执行 seed.js，写入管理员、演示账号与示例资讯，双击即可演示。
 *  6. 安全基线：contextIsolation + sandbox + 禁用 nodeIntegration，preload 只暴露只读的 window.desktop。
 */

const { app, BrowserWindow, dialog, shell } = require('electron')
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const http = require('node:http')
const crypto = require('node:crypto')

// 应用名决定 userData 目录：%APPDATA%/向山逐影（必须在读取 userData 之前设置）
app.setName('向山逐影')

// ---------- 单实例：重复启动时唤起已有窗口 ----------
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
  process.exit(0)
}

const isDev = process.env.DESKTOP_DEV === '1' // 开发模式：不启动内置后端，直接加载 vite 开发服务

let mainWindow = null
let serverChild = null
let serverPort = 0
let serverOrigin = ''
let quitting = false
let logStream = null

// ---------- 路径工具 ----------
function userDir(...parts) {
  return path.join(app.getPath('userData'), ...parts)
}
function resourcePath(...parts) {
  return path.join(process.resourcesPath, ...parts)
}
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

// ---------- 日志：子进程 stdout/stderr 重定向到用户目录，超过 5MB 自动轮转 ----------
function openLogStream() {
  const logDir = userDir('logs')
  ensureDir(logDir)
  const logFile = path.join(logDir, 'server.log')
  try {
    const stat = fs.statSync(logFile)
    if (stat.size > 5 * 1024 * 1024) fs.renameSync(logFile, `${logFile}.old`)
  } catch {
    /* 日志文件还不存在 */
  }
  logStream = fs.createWriteStream(logFile, { flags: 'a' })
  return logFile
}
function writeLog(text) {
  try {
    if (logStream) logStream.write(text)
  } catch {
    /* ignore */
  }
}

// ---------- 工具函数 ----------
/** 向系统要一个 127.0.0.1 上的空闲端口 */
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

/** JWT 密钥：首次启动随机生成并存到用户目录，避免把开发默认密钥带进安装包 */
function ensureJwtSecret() {
  const file = userDir('config.json')
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (saved && typeof saved.jwtSecret === 'string' && saved.jwtSecret.length >= 32) return saved.jwtSecret
  } catch {
    /* 首次运行或文件损坏时重新生成 */
  }
  const secret = crypto.randomBytes(32).toString('hex')
  try {
    ensureDir(path.dirname(file))
    fs.writeFileSync(file, JSON.stringify({ jwtSecret: secret }, null, 2), 'utf8')
  } catch {
    /* 写入失败时仍可使用内存里的随机密钥 */
  }
  return secret
}

/** 轮询 /api/health 直到后端就绪，最长等待 timeoutMs */
function waitForHealth(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 1500 }, (res) => {
        res.resume()
        if (res.statusCode === 200) return resolve()
        retry()
      })
      req.on('error', retry)
      req.on('timeout', () => {
        req.destroy()
        retry()
      })
    }
    const retry = () => {
      if (Date.now() > deadline) return reject(new Error('等待后端服务超时'))
      setTimeout(ping, 200)
    }
    ping()
  })
}

// ---------- 内置后端：spawn node.exe 启动 server/src/index.js ----------
function startServer(port) {
  const nodeExe = resourcePath('node', 'node.exe')
  const serverDir = resourcePath('server')
  const entry = path.join(serverDir, 'src', 'index.js')
  const seedEntry = path.join(serverDir, 'src', 'seed.js')
  const dbPath = userDir('data', 'xiangshan-zhuying.db')
  const uploadDir = userDir('uploads')
  ensureDir(path.dirname(dbPath))
  ensureDir(uploadDir)

  const env = {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    H5_DIST_DIR: resourcePath('web'),
    JWT_SECRET: ensureJwtSecret(),
    TOKEN_TTL: '7d',
  }
  // 避免继承 Electron / 宿主环境自身的运行参数干扰子进程
  delete env.ELECTRON_RUN_AS_NODE
  delete env.NODE_OPTIONS

  // 首次运行：数据库文件还不存在时执行种子脚本（管理员 / 演示账号 / 示例资讯）
  if (!fs.existsSync(dbPath)) {
    writeLog(`[main] first run, seeding database -> ${dbPath}\n`)
    try {
      const seed = spawnSync(nodeExe, [seedEntry], { cwd: serverDir, env, windowsHide: true, timeout: 60000 })
      if (seed.status !== 0) writeLog(`[main] seed exited with ${seed.status}: ${seed.stderr ? seed.stderr.toString().slice(0, 500) : ''}\n`)
    } catch (err) {
      writeLog(`[main] seed failed: ${err.message}\n`)
    }
  }

  serverChild = spawn(nodeExe, [entry], {
    cwd: serverDir,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  serverChild.stdout.on('data', (d) => writeLog(d))
  serverChild.stderr.on('data', (d) => writeLog(d))
  serverChild.on('exit', (code) => {
    writeLog(`[main] server exited with code ${code}\n`)
    if (!quitting) {
      dialog.showErrorBox('向山逐影', `内置服务意外退出（代码 ${code}）。\n日志位置：${userDir('logs', 'server.log')}`)
      app.quit()
    }
  })
}

function stopServer() {
  if (!serverChild || serverChild.killed) return
  const pid = serverChild.pid
  try {
    if (process.platform === 'win32') {
      // Windows 下只 kill 父进程可能留下孙进程，用 taskkill 清理整棵进程树
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
    } else {
      serverChild.kill('SIGTERM')
    }
  } catch {
    /* ignore */
  }
  serverChild = null
}

// ---------- 窗口 ----------
function loadWindowState() {
  const fallback = { width: 1280, height: 820 }
  try {
    const saved = JSON.parse(fs.readFileSync(userDir('window-state.json'), 'utf8'))
    if (saved && saved.width >= 1024 && saved.height >= 700) return saved
  } catch {
    /* 首次运行 */
  }
  return fallback
}

function saveWindowState(win) {
  try {
    if (!win || win.isDestroyed()) return
    const bounds = win.getBounds()
    fs.writeFileSync(userDir('window-state.json'), JSON.stringify(bounds), 'utf8')
  } catch {
    /* ignore */
  }
}

function isInternalUrl(url) {
  return !!serverOrigin && (url === serverOrigin || url.startsWith(`${serverOrigin}/`) || url.startsWith(`${serverOrigin}?`))
}

function createWindow(loadUrl) {
  const state = loadWindowState()
  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 700,
    show: false, // 等 ready-to-show 再显示，避免白屏
    autoHideMenuBar: true,
    backgroundColor: '#f4f6f9',
    title: '向山逐影',
    icon: resourcePath('icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // 把应用版本号传给 preload，供页面读取 window.desktop.version
      additionalArguments: [`--zs-version=${app.getVersion()}`],
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.on('resize', () => saveWindowState(mainWindow))
  mainWindow.on('move', () => saveWindowState(mainWindow))
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // 外链一律交给系统浏览器；站内地址（同源 / 后端代理）允许在窗口内打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternalUrl(url)) return { action: 'allow' }
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isInternalUrl(url)) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
  })

  mainWindow.loadURL(loadUrl)
}

// ---------- 生命周期 ----------
app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
})

app.whenReady().then(async () => {
  if (isDev) {
    // 开发模式：后端由开发者另行 npm start，这里只打开 H5 热更新地址
    serverOrigin = 'http://localhost:5173'
    createWindow(serverOrigin)
    return
  }

  const logFile = openLogStream()
  try {
    serverPort = await getFreePort()
    serverOrigin = `http://127.0.0.1:${serverPort}`
    writeLog(`[main] starting server on ${serverOrigin}\n`)
    startServer(serverPort)
    await waitForHealth(serverPort, 25000)
    createWindow(`${serverOrigin}/`)
  } catch (err) {
    writeLog(`[main] startup failed: ${err && err.stack ? err.stack : err}\n`)
    dialog.showErrorBox(
      '向山逐影启动失败',
      `内置服务未能启动：${err && err.message ? err.message : err}\n请查看日志：${logFile}`
    )
    quitting = true
    stopServer()
    app.quit()
  }
})

app.on('before-quit', () => {
  quitting = true
  saveWindowState(mainWindow)
  stopServer()
})

app.on('window-all-closed', () => {
  app.quit()
})
