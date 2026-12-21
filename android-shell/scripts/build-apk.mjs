/**
 * android-shell/scripts/build-apk.mjs —— 不依赖 Android Studio / Gradle，直接用 SDK 命令行工具打包 APK
 *
 * 思路：
 *  1. 壳工程只有一个 Activity 和一份清单，无需 Gradle；直接调用 aapt2 → javac → d8 → zipalign → apksigner 五步，
 *     与 Android Studio 构建产物等价（仍是标准 APK，可安装到真机）。
 *  2. 页面资源来自 uni-app 的 H5 构建产物（client/dist/build/h5），复制到 assets/public，
 *     由 MainActivity 通过 shouldInterceptRequest 以 http://appassets.local 托管。
 *  3. 工具链不随仓库分发，运行时通过环境变量指定（或放在默认位置）：
 *       JAVA_HOME              JDK 17 根目录（含 bin/javac.exe、bin/keytool.exe）
 *       ANDROID_BUILD_TOOLS    build-tools 目录（含 aapt2.exe、zipalign.exe、lib/d8.jar、lib/apksigner.jar）
 *       ANDROID_PLATFORM_JAR   platforms/android-XX/android.jar
 *     也可以只给 ANDROID_TOOLCHAIN_DIR，脚本按 <dir>/jdk、<dir>/bt、<dir>/platform 自动寻找。
 *
 * 用法：
 *   node scripts/build-apk.mjs
 * 产物：
 *   release/向山逐影-1.0.0.apk
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SHELL_DIR = path.resolve(__dirname, '..')
const ROOT_DIR = path.resolve(SHELL_DIR, '..')
const BUILD_DIR = path.join(SHELL_DIR, 'build')
const RELEASE_DIR = path.join(SHELL_DIR, 'release')
const VERSION = '1.0.0'

const log = (m) => console.log(`[apk] ${m}`)

/** 在目录中递归找某个文件名（用于适配 platform 压缩包解压后的目录名差异） */
function findFile(dir, name) {
  if (!dir || !fs.existsSync(dir)) return null
  const stack = [dir]
  while (stack.length) {
    const cur = stack.pop()
    let entries = []
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(cur, e.name)
      if (e.isDirectory()) stack.push(full)
      else if (e.name === name) return full
    }
  }
  return null
}

// ---------- 1. 解析工具链路径 ----------
const toolchain = process.env.ANDROID_TOOLCHAIN_DIR || ''
const jdkHome = process.env.JAVA_HOME || (toolchain ? path.join(toolchain, 'jdk') : '')
const buildTools = process.env.ANDROID_BUILD_TOOLS || (toolchain ? path.join(toolchain, 'bt') : '')
const platformJar =
  process.env.ANDROID_PLATFORM_JAR || (toolchain ? findFile(path.join(toolchain, 'platform'), 'android.jar') : '')

const javac = jdkHome ? path.join(jdkHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac') : ''
const java = jdkHome ? path.join(jdkHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : ''
const keytool = jdkHome ? path.join(jdkHome, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool') : ''
const jarTool = jdkHome ? path.join(jdkHome, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar') : ''
const aapt2 = buildTools ? path.join(buildTools, 'aapt2.exe') : ''
const zipalign = buildTools ? path.join(buildTools, 'zipalign.exe') : ''
const d8Jar = buildTools ? path.join(buildTools, 'lib', 'd8.jar') : ''
const apksignerJar = buildTools ? path.join(buildTools, 'lib', 'apksigner.jar') : ''

const missing = []
if (!javac || !fs.existsSync(javac)) missing.push('JAVA_HOME（需要 JDK 17，含 bin/javac.exe）')
if (!aapt2 || !fs.existsSync(aapt2)) missing.push('ANDROID_BUILD_TOOLS（需要 build-tools，含 aapt2.exe）')
if (!platformJar || !fs.existsSync(platformJar)) missing.push('ANDROID_PLATFORM_JAR（android.jar）')
if (!d8Jar || !fs.existsSync(d8Jar)) missing.push('build-tools/lib/d8.jar')
if (!apksignerJar || !fs.existsSync(apksignerJar)) missing.push('build-tools/lib/apksigner.jar')
if (missing.length) {
  console.error('[apk] 缺少构建工具链：\n  - ' + missing.join('\n  - '))
  console.error('  请参考 android-shell/README.md 准备工具链并设置环境变量。')
  process.exit(1)
}

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts })
}

// ---------- 2. 准备页面资源（H5 构建产物） ----------
const h5Dir = path.join(ROOT_DIR, 'client', 'dist', 'build', 'h5')
if (!fs.existsSync(path.join(h5Dir, 'index.html'))) {
  log('未找到 H5 构建产物，开始构建 client ...')
  execFileSync('npm', ['run', 'build:h5'], { cwd: path.join(ROOT_DIR, 'client'), stdio: 'inherit', shell: true })
}
if (!fs.existsSync(path.join(h5Dir, 'index.html'))) {
  console.error('[apk] H5 构建产物不存在：client/dist/build/h5/index.html')
  process.exit(1)
}

fs.rmSync(BUILD_DIR, { recursive: true, force: true })
fs.mkdirSync(BUILD_DIR, { recursive: true })
fs.mkdirSync(RELEASE_DIR, { recursive: true })

const assetsPublic = path.join(BUILD_DIR, 'assets', 'public')
fs.mkdirSync(path.dirname(assetsPublic), { recursive: true })
fs.cpSync(h5Dir, assetsPublic, { recursive: true })
log('已复制 H5 产物到 assets/public')

// 资源目录：清单里的中文名 + 启动图标
const resDir = path.join(BUILD_DIR, 'res')
fs.cpSync(path.join(SHELL_DIR, 'res'), resDir, { recursive: true })
const iconPng = path.join(ROOT_DIR, 'desktop', 'build', 'icon-256.png')
if (!fs.existsSync(iconPng)) {
  execFileSync(process.execPath, [path.join(ROOT_DIR, 'desktop', 'scripts', 'make-icon.mjs')], { stdio: 'inherit' })
}
const mipmapDir = path.join(resDir, 'mipmap-xxxhdpi')
fs.mkdirSync(mipmapDir, { recursive: true })
fs.copyFileSync(iconPng, path.join(mipmapDir, 'ic_launcher.png'))

// ---------- 3. javac 编译 Java 源码（--release 8 保证 d8 兼容） ----------
const classesDir = path.join(BUILD_DIR, 'classes')
fs.mkdirSync(classesDir, { recursive: true })
const javaFiles = []
;(function collect(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) collect(full)
    else if (e.name.endsWith('.java')) javaFiles.push(full)
  }
})(path.join(SHELL_DIR, 'src'))
log(`编译 Java：${javaFiles.length} 个文件`)
run(javac, ['--release', '8', '-encoding', 'UTF-8', '-cp', platformJar, '-d', classesDir, ...javaFiles])

// ---------- 4. d8 转 dex ----------
const dexDir = path.join(BUILD_DIR, 'dex')
fs.mkdirSync(dexDir, { recursive: true })
const classFiles = []
;(function collect(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) collect(full)
    else if (e.name.endsWith('.class')) classFiles.push(full)
  }
})(classesDir)
log(`d8 生成 dex：${classFiles.length} 个 class`)
run(java, ['-cp', d8Jar, 'com.android.tools.r8.D8', '--release', '--min-api', '23', '--lib', platformJar, '--output', dexDir, ...classFiles])

// ---------- 5. aapt2 编译资源并链接 APK ----------
const resZip = path.join(BUILD_DIR, 'res.zip')
run(aapt2, ['compile', '--dir', resDir, '-o', resZip])
const baseApk = path.join(BUILD_DIR, 'base.apk')
// 注意：不用 aapt2 的 -A 参数携带 assets。Windows 版 aapt2 用 -A 写入 APK 时会把资源路径写成反斜杠
// （assets\public\index.html），Android 的 AssetManager 只认正斜杠，导致 getAssets().open("public/index.html")
// 抛 FileNotFoundException、WebView 报 ERR_NAME_NOT_RESOLVED。改为链接后用 jar 追加 assets，路径分隔符恒为 /。
run(aapt2, [
  'link',
  '-o',
  baseApk,
  '-I',
  platformJar,
  '--manifest',
  path.join(SHELL_DIR, 'AndroidManifest.xml'),
  '--java',
  path.join(BUILD_DIR, 'gen'),
  '--min-sdk-version',
  '23',
  '--target-sdk-version',
  '34',
  '--version-code',
  '1',
  '--version-name',
  VERSION,
  '--auto-add-overlay',
  resZip,
])
log('aapt2 链接完成：base.apk')

// 把 classes.dex 与 assets 追加进 APK（jar 工具可直接更新 zip 结构，且统一使用 / 作为路径分隔符）
run(jarTool, [
  '--update',
  '--file',
  baseApk,
  '-C',
  dexDir,
  'classes.dex',
  '-C',
  BUILD_DIR,
  'assets',
])

// ---------- 6. zipalign 对齐 ----------
const alignedApk = path.join(BUILD_DIR, 'aligned.apk')
run(zipalign, ['-f', '4', baseApk, alignedApk])
log('zipalign 对齐完成')

// ---------- 7. 签名（首次自动生成调试密钥库；正式发布请替换为自己的 keystore） ----------
const keystore = process.env.APK_KEYSTORE || path.join(BUILD_DIR, 'xiangshan.keystore')
const storePass = process.env.APK_STORE_PASS || 'xiangshan123'
const keyAlias = process.env.APK_KEY_ALIAS || 'xiangshan'
if (!fs.existsSync(keystore)) {
  log('未找到签名密钥，自动生成调试用 keystore ...')
  run(keytool, [
    '-genkeypair',
    '-keystore',
    keystore,
    '-alias',
    keyAlias,
    '-storepass',
    storePass,
    '-keypass',
    storePass,
    '-keyalg',
    'RSA',
    '-keysize',
    '2048',
    '-validity',
    '10000',
    '-dname',
    'CN=Xiangshan Zhuying, OU=Graduation Project, O=Xiangshan, L=Beijing, C=CN',
  ])
}
const outApk = path.join(RELEASE_DIR, `向山逐影-${VERSION}.apk`)
run(java, [
  '-jar',
  apksignerJar,
  'sign',
  '--ks',
  keystore,
  '--ks-key-alias',
  keyAlias,
  '--ks-pass',
  `pass:${storePass}`,
  '--key-pass',
  `pass:${storePass}`,
  '--out',
  outApk,
  alignedApk,
])
log(`APK 已签名：${outApk}（${(fs.statSync(outApk).size / 1024 / 1024).toFixed(2)} MB）`)

// 校验签名并输出证书信息
const verifyOut = execFileSync(java, ['-jar', apksignerJar, 'verify', '--print-certs', '--verbose', outApk], { encoding: 'utf8' })
console.log(verifyOut.split('\n').filter((l) => /Verified using|Signer #1 certificate DN|Signer #1 certificate SHA-256/.test(l)).join('\n'))
log('完成')
