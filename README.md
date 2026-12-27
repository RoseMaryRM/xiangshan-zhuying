# 向山逐影 · 摄影天气与月相助手

面向摄影与出行人群的「天时 + 月相 + 云图 + 拍摄计划」双端助手：看天时、逐光影。
一套 uni-app（Vue 3 + Vite 5）代码同时产出 **移动 App（Android）** 与 **Windows EXE**，后端为 Express 5 + SQLite。

---

## 一、仓库结构

```
xiangshan-zhuying/
├─ client/                  uni-app 客户端（Vue 3 + Pinia + Vite）
│  ├─ src/
│  │  ├─ pages/             index 首页 / moon 月相 / cloudmap 云图 / darkmap 光污染 / detail 详情
│  │  │                     city 城市 / login 登录注册 / profile 资料 / plans 计划 / mine 我的
│  │  ├─ stores/            theme 主题（浅色/夜晚）· user 登录态 · weather 天气
│  │  ├─ components/        AppIcon 内联 SVG 图标 · AppTabbar 自定义底部导航
│  │  ├─ api/               weather / geo / auth / upload
│  │  ├─ local/            本机离线引擎（APK 独立运行）：api 路由 · store 账号 · upload · engine/ 天文/天气/指数/云图
│  │  ├─ utils/             request 请求封装 · config 运行配置 · platform 平台识别 · icons 图标库
│  │  └─ manifest.json      App 打包配置（包名、权限、版本）
│  └─ dist/build/           构建产物（h5 / app，可重新生成）
├─ server/                  后端服务（Express 5 + SQLite / 云端 Turso libSQL，ESM）
│  ├─ src/routes/           auth / users / weather / geo / map / plans / articles / upload / admin / darkmapProxy
│  ├─ src/services/         astro 天文计算 · weather 天气聚合 · score 指数模型 · mapLayers 云图图层 · geo
│  ├─ src/db.js             统一异步数据库适配器（本地 better-sqlite3 / 云端 @libsql/client，接口 get/all/run/exec）
│  ├─ src/seed.js           幂等种子脚本（云端容器启动时自动执行）
│  ├─ test/                 node:test 接口测试（13 项）
│  └─ data/ uploads/        运行期数据（git 忽略；新上传图片改为 dataURL 入库，不再落盘）
├─ desktop/                 Windows 桌面端（Electron 封装 H5 + 内置 Node 后端）
│  ├─ electron/main.cjs     选端口 → 拉起内置后端 → 健康检查 → 开窗 → 退出清理
│  ├─ electron/preload.cjs  仅注入只读的 window.desktop 标识
│  ├─ scripts/              prepare.mjs 准备 node.exe/H5；make-icon.mjs 生成图标
│  ├─ electron-builder.yml  便携版 exe + NSIS 安装包配置
│  └─ release/              打包产物（git 忽略）
├─ android-shell/           Android APK 壳工程（WebView 承载 H5 产物，免 Gradle 打包）
│  ├─ src/.../MainActivity.java  虚拟源托管 assets、文件选择、定位、返回键、外链
│  ├─ scripts/build-apk.mjs      aapt2 → javac → d8 → zipalign → apksigner
│  └─ release/                   APK 产物（git 忽略）
├─ docs/                    设计文档（实现思路与参考资料、云端部署指南、环境与软件配置清单）
├─ release/                 最终交付物（EXE / APK / 源码压缩包 / 交付说明，git 忽略）
├─ Dockerfile / .dockerignore / render.yaml   云端免费部署（Koyeb / Render + Turso 数据库）
└─ README.md
```

---

## 二、快速开始（开发环境）

环境要求：Node.js 22+（Windows / macOS / Linux 均可）。

```bash
# 1. 后端
cd server
npm install
npm run seed        # 首次运行：写入管理员、演示账号与示例资讯（可重复执行）
npm start           # http://127.0.0.1:8787 （同时启动 darkmap 内嵌代理 8788）

# 2. 客户端（H5 开发服务）
cd ../client
npm install
npm run dev:h5      # http://localhost:5173 ，/api 与 /uploads 由 vite 代理到 8787
```

默认账号：

| 角色 | 账号 | 密码 |
|---|---|---|
| 管理员 | admin | admin123 |
| 演示用户 | demo | demo123 |

运行后端测试（13 项）：

```bash
cd server && npm test
```

---

## 三、双端同步说明

同一套页面代码通过 uni-app 条件编译与运行时识别适配 4 种环境（见 `client/src/utils/platform.js`）：

| 环境 | 编译分支 | 区分方式 | 后端地址 |
|---|---|---|---|
| 浏览器 H5 | `#ifdef H5` | `isWeb` | 相对路径 `/api`（vite 代理 / 同源） |
| Windows EXE | `#ifdef H5` | `window.desktop.isDesktop`（preload 注入） | 同源 `http://127.0.0.1:{随机端口}/`（内置后端） |
| Android APK（壳） | `#ifdef H5` | User-Agent 含 `XiangshanApp` | **默认本机离线模式**（不依赖后端）；在「我的 → 服务器设置」填地址后切为远程后端 |
| 原生 App（HBuilderX） | `#ifdef APP-PLUS` | 条件编译常量 | 同上，可配「服务器设置」 |

- **本机离线模式（APK 独立运行）**：`utils/config.js` 的 `isLocalMode() = isApp && !getApiBase()`。命中时 `utils/request.js` 不发 HTTP，改调 `local/api.js` 的 `localRequest()`，返回与后端同构的数据；头像上传改走 `local/upload.js`（canvas 压缩为 dataURL）。本地引擎在 `client/src/local/engine/`，由 `server/src/services/` 的纯 JS 模块同步而来（`astro / weatherCodes / score / weather / geo / mapLayers`），天气与逆地理直连 Open-Meteo / BigDataCloud，月相用 `astronomy-engine` 本地计算，云图直连 NASA GIBS，账号存 `localStorage.zs_local_users`（内置演示账号 `demo / demo123`）。本机模式下光污染地图在 WebView 内直接打开 darkmap.cn。

- **主题**：浅色 / 夜晚两套 CSS 变量，`html.dark` 切换；真源是本地存储 `zs_theme`，启动恢复 + 导航拦截器补套 + MutationObserver 自愈（H5），App 端向 webview 注入 class（见 `stores/theme.js`）。
- **图标**：`utils/icons.js` 内联 24×24 线性 SVG，`components/AppIcon.vue` 渲染，跟随 `currentColor` 自动适配夜晚模式。
- **请求**：`utils/request.js` 自动附带 Bearer token，401 清空登录态并广播 `auth:expired`；`utils/config.js` 的 `getApiBase()` 每次请求动态读取，App 改服务器地址后无需重装。
- **光污染地图**：只保留外接 darkmap.cn。原生 App 用 `<web-view>`；APK 壳（本机模式与远程模式均如此）直接在 WebView 顶层打开原站；H5 / EXE 通过后端 8788 端口的透明反代去掉 `X-Frame-Options` 后 iframe 内嵌（云端部署不提供 8788，H5 引导在新窗口打开原站）。
- **图片上传**：头像 / 作品图 / 资讯封面统一由 `POST /api/upload` 接收，校验后转为 `data:image/...;base64,...`（dataURL）返回，由客户端写入 `users.avatar_url`、`plan_records.media_url`、`articles.cover_url` 随数据库持久化；不依赖本地磁盘或对象存储，本地 / EXE / 云端行为一致。`client/src/utils/config.js` 的 `resolveAssetUrl` 对 `data:` 开头原样返回。
- **数据库适配**：`server/src/db.js` 提供 `get / all / run / exec` 异步接口；未设置 `TURSO_DATABASE_URL` 时用本地 `better-sqlite3` 文件，设置后改用 `@libsql/client` 连接 Turso 云 libSQL，路由代码同一套（见「五、云端部署」）。
- **拍摄机位**：功能已下线（页面、菜单、统计、`/api/places` 均已移除），`places` 表仅作为拍摄计划的内部地点存储保留。

---

## 四、打包

### 4.1 H5 产物

```bash
cd client && npm run build:h5     # 输出 client/dist/build/h5
```

后端启动时若检测到 `client/dist/build/h5/index.html`，会直接在 `http://127.0.0.1:8787/` 同源托管（也是 EXE 的页面来源）。

### 4.2 Windows EXE（Electron）

```bash
cd desktop
npm install
npm run dist            # = prepare.mjs + electron-builder --win portable nsis
```

产物在 `desktop/release/`：

- `向山逐影-便携版-1.0.0.exe`：单文件绿色版，双击即用；
- `向山逐影-安装包-1.0.0.exe`：NSIS 安装包（安装到用户目录，无需管理员权限）。

打包要点（详见 `docs/实现思路与参考资料.md` 第十四节）：

- `scripts/prepare.mjs` 会把当前 Node 复制为 `build/node/node.exe`，并校验 `server/node_modules` 与 H5 产物；
- `extraResources` 把 `server/`、`client/dist/build/h5 → web/`、`node/node.exe` 放到 asar 之外；
- 运行时主进程选空闲端口 → 首次运行执行 `seed.js` → `spawn node.exe server/src/index.js` → 轮询 `/api/health` → 开窗；
- 数据目录：`%APPDATA%/向山逐影/`（`data/xiangshan-zhuying.db`、`uploads/`、`logs/server.log`、`config.json`、`window-state.json`），不写安装目录；
- 国内下载加速可设：`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`、`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`；
- 未做代码签名，首次运行 SmartScreen 提示「未知发布者」属正常现象。

### 4.3 Android APK

本仓库提供两种方式：

**方式 A（已产出，免 Gradle）：WebView 壳 APK**

```bash
cd android-shell
# 需准备 JDK 17 + Android build-tools + platform android.jar，通过环境变量指定：
#   JAVA_HOME / ANDROID_BUILD_TOOLS / ANDROID_PLATFORM_JAR
# 或 ANDROID_TOOLCHAIN_DIR=<含 jdk/、bt/、platform/ 的目录>
node scripts/build-apk.mjs        # 输出 android-shell/release/向山逐影-1.0.0.apk
```

- 壳工程用 `shouldInterceptRequest` 把 `http://appassets.local/**` 映射到 `assets/public/**`（即 H5 产物），页面拥有稳定 http 源；assets 用 `jar --update -C BUILD_DIR assets` 追加（aapt2 `-A` 在 Windows 会写入反斜杠条目名，导致 AssetManager 找不到文件）；
- 已补齐：文件选择（头像上传）、定位授权、返回键回退、混合内容放行；外链交系统浏览器，darkmap.cn 留在 WebView 内；按返回键在非首页时回到首页而非退出；
- **安装即用，默认本机离线模式**：天气/月相/云图/账号均在手机本地完成（需手机可访问互联网），无需电脑与后端；「我的 → 服务器设置」留空即本机模式，填 `https://xxx.koyeb.app`（Koyeb 云端部署）或 `https://xxx.onrender.com`（Render 云端部署，见第五节）或 `http://<电脑IP>:8787`（局域网后端需 `HOST=0.0.0.0 npm start` 并放行防火墙 8787 / 8788 端口）切回远程后端，清空保存即切回本机模式；
- 签名使用脚本自动生成的调试 keystore（`android-shell/build/xiangshan.keystore`，口令 `xiangshan123`），正式发布请替换。

**方式 B（uni-app 原生 App 资源）：HBuilderX 云打包**

```bash
cd client && npm run build:app    # 输出 client/dist/build/app
```

用 HBuilderX 4.x 导入 `client/`（或直接运行 `dist/build/app`），在 `manifest.json` 中生成 DCloud AppID、选择 Android 公共测试证书，云打包得到原生 APK。原生分支在 darkmap 页使用 `<web-view>` 直接内嵌，定位与文件能力由 uni-app 运行时提供。

---

## 五、云端部署（免费 PaaS：Koyeb / Render + Turso）

不买服务器即可把后端部署到公网 HTTPS；同一套 Express 代码，手机 APK 在「我的 → 服务器设置」填上域名即切远程模式，不填仍可本机离线独立运行。完整步骤见 [`docs/云端部署指南.md`](docs/云端部署指南.md)。

| 组件 | 免费方案 | 说明 |
|---|---|---|
| 应用托管（推荐） | **Koyeb Web Service（Docker，Hobby 免费档）** | 1 个 Web 服务、512MB / 0.1 vCPU；GitHub 登录通常无需绑卡；空闲约 1 小时缩容到零，自带 `https://xxx.koyeb.app` |
| 应用托管（备选） | **Render Web Service（Docker，Free，Singapore）** | 750 实例小时/月、512MB；空闲 15 分钟休眠，约 1 分钟唤醒；`https://xxx.onrender.com`；部分账号需 Visa / Mastercard 绑卡验证（$1 预授权） |
| 数据库 | **Turso（libSQL 云 SQLite）** | 约 5~9 GB 免费存储；SQL 与本地 SQLite 兼容，设置 `TURSO_DATABASE_URL` 即自动切换 |
| 图片存储 | **dataURL 存入数据库** | 不依赖对象存储；上传前前端压缩，服务端上限 5MB |

部署要点：

- 根目录 `Dockerfile` 多阶段构建：Node 22 构建 H5 → 运行后端 + 同源托管 H5 / 管理后台；启动命令 `node src/seed.js && node src/index.js`（seed 幂等）；不写死 `PORT`，由平台注入（Koyeb 配 `PORT=8000` 与 Expose 端口一致）；
- **Koyeb**：Create Web Service → GitHub 选本仓库 → Builder 选 Dockerfile → Free/Nano → Expose HTTP 8000 → 填 `TURSO_DATABASE_URL`、`TURSO_AUTH_TOKEN`、`JWT_SECRET`、`PORT=8000` 等环境变量即可；
- **Render**：根目录 `render.yaml` 是 Blueprint 蓝图，一键创建 Free 服务，只需填 `TURSO_DATABASE_URL`、`TURSO_AUTH_TOKEN` 两个密钥，`JWT_SECRET` 自动生成；
- 云端只有一个对外端口：`DISABLE_DARKMAP_PROXY=1` 跳过 8788 反代（APK 壳改为 WebView 直连 darkmap.cn），`TILE_CACHE_DIR=/tmp/tiles` 让云图瓦片缓存放临时目录（写失败不影响接口）；
- 本地 / 测试 / Windows EXE 不设置 `TURSO_DATABASE_URL`，继续用本地 SQLite 文件，打包方式不变；
- 免费实例休眠/缩容后首次访问需要唤醒（Koyeb 约十几秒到 1 分钟，Render 约 1 分钟），答辩前提前访问一次 `/api/health` 或改用 EXE / APK 本机模式演示。

---

## 六、后端配置（环境变量）

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `8787` | 主服务端口 |
| `HOST` | `127.0.0.1` | 监听地址；手机访问或云端部署需设为 `0.0.0.0` |
| `DB_PATH` | `server/data/xiangshan-zhuying.db` | 本地 SQLite 文件路径（未设置 `TURSO_DATABASE_URL` 时生效） |
| `TURSO_DATABASE_URL` | 空 | 设置后改用 Turso 云 libSQL（如 `libsql://xxx.turso.io`），云端部署用 |
| `TURSO_AUTH_TOKEN` | 空 | Turso 访问令牌（与上一项配套） |
| `UPLOAD_DIR` | `server/uploads` | 历史上传图片目录（新上传已改为 dataURL 入库，仅兼容旧数据） |
| `H5_DIST_DIR` | `client/dist/build/h5` | H5 产物目录（EXE 指向 resources/web） |
| `TILE_CACHE_DIR` | `server/public/tiles` | 云图瓦片磁盘缓存目录；云端用 `/tmp/tiles` |
| `DISABLE_DARKMAP_PROXY` | 未设置 | 设为 `1` 时不启动 8788 darkmap 反代（云端部署） |
| `JWT_SECRET` / `TOKEN_TTL` | 开发默认 / `7d` | JWT 密钥与有效期；云端务必用随机值 |
| `DARKMAP_PROXY_PORT` | `8788` | darkmap 透明反代端口 |
| `DARKMAP_PROXY_HOST` | `0.0.0.0` | 反代监听地址（局域网手机内嵌需要） |
| `DISABLE_EXTERNAL` | 未设置 | 设为 `1` 时禁止访问外网（测试用） |

---

## 七、常见问题

- **首页一直转圈 / 报网络异常**：APK 本机模式先确认手机能上网（天气/云图需联网）；若配置了远程后端，确认后端已启动、地址正确、与电脑同一 Wi-Fi、防火墙放行 8787；云端部署先访问 `https://域名/api/health` 确认已唤醒；想恢复独立运行把「我的 → 服务器设置」清空保存。
- **光污染地图提示代理不可用**：APK 直接在 WebView 内打开 darkmap.cn，无需代理；H5 / EXE 模式确认后端已启动且 8788 端口未被占用；远程模式下手机端还需放行防火墙 8788。
- **云端首次访问慢 / 报 502**：Koyeb 免费实例空闲约 1 小时缩容到零（冷启十几秒到 1 分钟），Render 免费实例空闲 15 分钟休眠（约 1 分钟唤醒），刷新重试即可；确认 `TURSO_DATABASE_URL` 与 `TURSO_AUTH_TOKEN` 已填、平台日志出现 `种子数据写入完成`。
- **图片上传失败**：前端上传前会压缩，服务端限制 5MB；云端部署确认 JSON 请求体未被代理层截断（默认上限 10MB）。
