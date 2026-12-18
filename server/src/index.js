import { createApp } from './app.js';
import { config } from './config.js';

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

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[启动失败] 端口 ${config.port} 已被占用，请设置环境变量 PORT 换一个端口，例如：PORT=8788 npm start`);
    process.exit(1);
  }
  throw err;
});
