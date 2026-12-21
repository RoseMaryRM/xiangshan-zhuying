# android-shell —— Android WebView 壳 APK 工程

不依赖 Android Studio / Gradle，只用 JDK 17 + Android SDK 命令行工具即可把 uni-app 的 H5 构建产物
（`client/dist/build/h5`）封装为可安装的 APK。

## 目录

```
android-shell/
├─ AndroidManifest.xml                 清单：包名 com.xiangshan.zhuying，minSdk 23 / targetSdk 34，允许明文 HTTP
├─ res/values/strings.xml              应用名「向山逐影」
├─ src/com/xiangshan/zhuying/MainActivity.java   壳入口：虚拟源托管、文件选择、定位、返回键、外链
├─ scripts/build-apk.mjs               一键构建脚本（aapt2 → javac → d8 → zipalign → apksigner）
└─ release/                            产物：向山逐影-1.0.0.apk
```

## 原理（思路）

1. **页面来源**：`build-apk.mjs` 把 `client/dist/build/h5` 复制到 `assets/public/`。
2. **稳定源**：H5 产物引用 `/assets/xxx.js` 这类绝对路径，`file://` 无法工作；`MainActivity` 在
   `shouldInterceptRequest` 中把 `http://appassets.local/**` 映射到 `assets/public/**`，页面拥有普通 http 源，
   localStorage、history 路由、fetch 都正常。
3. **后端地址**：页面通过 User-Agent 里的 `XiangshanApp/1.0` 识别自己运行在壳里，
   「我的 → 服务器设置」填写 `http://<电脑IP>:8787` 后保存在本地存储 `zs_api_base`。
4. **混合内容**：页面是 http 源、后端也是 http，无需 https；仍设置了 `MIXED_CONTENT_ALWAYS_ALLOW` 兼容 https 场景。
5. **外链**：`shouldOverrideUrlLoading` 拦截非 `appassets.local` 的地址交给系统浏览器（darkmap 原站、资讯外链）。
6. **文件选择**：`WebChromeClient.onShowFileChooser` + `onActivityResult`，支持注册时上传头像。
7. **定位**：启动申请定位权限，`onGeolocationPermissionsShowPrompt` 放行 WebView 定位。
8. **返回键**：`webView.canGoBack()` 时回退页面内历史，否则退出。

## 构建

准备工具链（三选一，通过环境变量传入）：

```bash
# JDK 17（含 bin/javac.exe、bin/keytool.exe）
# Android build-tools 34（含 aapt2.exe、zipalign.exe、lib/d8.jar、lib/apksigner.jar）
# Android platform android.jar（platforms/android-34/android.jar）
export JAVA_HOME=/path/to/jdk-17
export ANDROID_BUILD_TOOLS=/path/to/build-tools/android-14
export ANDROID_PLATFORM_JAR=/path/to/platforms/android-34/android.jar
node scripts/build-apk.mjs
```

或只给一个目录：`ANDROID_TOOLCHAIN_DIR=/path/to/tools`（内部按 `jdk/`、`bt/`、`platform/` 查找）。

首次构建会自动生成调试签名密钥 `build/xiangshan.keystore`（alias `xiangshan`，口令 `xiangshan123`）；
正式发布请用 `APK_KEYSTORE` / `APK_STORE_PASS` / `APK_KEY_ALIAS` 指定自己的密钥。

## 使用注意

- 手机与电脑在同一局域网；后端用 `HOST=0.0.0.0 npm start` 启动，并放行防火墙 8787、8788 端口。
- 首次打开按首页提示进入「我的 → 服务器设置」填写后端地址。
- 光污染地图（darkmap）在壳里走 `<iframe>` 内嵌后端 8788 端口的透明代理，若手机访问不到该端口会给出错误提示与「在浏览器中打开原站」兜底。
