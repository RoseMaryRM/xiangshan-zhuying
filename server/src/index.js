/**
 * index.js —— 后端服务启动入口
 *
 * 思路：一个进程同时提供两样东西——
 *  1. 主服务（默认 8787）：REST API + 上传静态资源 + H5 产物（同源托管，EXE / 浏览器都直接访问它）；
 *  2. darkmap 透明反代（默认 8788）：给 H5 端 iframe 内嵌 darkmap.cn 用，独立端口、根路径，
 *     失败（端口被占等）不影响主服务。
 * 配置全部来自 config.js（支持 PORT / HOST / DB_PATH / UPLOAD_DIR / H5_DIST_DIR 等环境变量），
 * 桌面 EXE 的 Electron 主进程正是通过这些环境变量把数据目录指到用户目录、把端口换成随机空闲端口。
 */
import { createApp } from './app.js';
import { config } from './config.js';
import { getMapLayers } from './services/mapLayers.js';
import { startDarkmapProxyServer } from './routes/darkmapProxy.js';

const app = createApp();
const server = app.listen(config.port, config.host, () => {
  const base = `http://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${config.port}`;
  if (process.stdout.isTTY || process.env.FORCE_COLOR) {
    console.log('');
    console.log('  向山逐影 · 摄影天气与月相助手 —— 后端服务已启动');
    console.log(`  接口地址   ${base}/api`);
    console.log(`  健康检查   ${base}/api/health`);
    console.log(`  管理后台   ${base}/admin  （默认 admin / admin123）`);
    console.log('  提示：首次运行请先执行 npm run seed 写入管理员、演示账号与示例资讯');
    console.log('');
  } else {
    console.log(`xiangshan-zhuying-server listening on ${base}`);
  }
});

// 预热云图图层（后台探测 GIBS 可用日期并写入缓存，避免首次请求阻塞前端）
if (!config.disableExternal) {
  getMapLayers().catch(() => {
    /* 预热失败不影响主流程 */
  });
}

// 启动 darkmap.cn 透明反代（PC / H5 端内嵌暗夜地图用）；端口被占用不影响主服务。
// 云端部署只有一个对外端口（DISABLE_DARKMAP_PROXY=1），跳过反代：
// WebView 壳 APK 改为直接打开 darkmap.cn，H5 端引导在新窗口打开原站。
if (!config.disableDarkmapProxy) {
  startDarkmapProxyServer().then((proxyServer) => {
    if (proxyServer) {
      console.log(`  darkmap 内嵌代理  http://127.0.0.1:${config.darkmapProxyPort}/`);
    }
  });
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[启动失败] 端口 ${config.port} 已被占用，请设置环境变量 PORT 换一个端口，例如：PORT=8788 npm start`);
    process.exit(1);
  }
  throw err;
});
