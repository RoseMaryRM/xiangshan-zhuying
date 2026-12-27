/**
 * test/helpers.js —— 测试基础设施
 *
 * 通过 createApp 启动临时 HTTP 服务（内存数据库），用内置 fetch 做黑盒接口测试。
 * 天气等外部接口在测试中默认禁用（DISABLE_EXTERNAL=1），避免依赖网络、保证测试稳定快速。
 */
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db.js';

/** 启动一个临时服务，返回 { url, db, close } */
export async function startServer() {
  const db = createDb(':memory:');
  await db.ready;
  const app = createApp({ db });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    db,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** 便捷请求封装：POST JSON，自动带 token */
export async function api(url, method, path, { token, body } = {}) {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  const text = await res.text();
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, body: data };
}

/** 注册并返回 { token, user } */
export async function register(url, username, password, nickname) {
  const r = await api(url, 'POST', '/api/auth/register', {
    body: { username, password, nickname },
  });
  return r;
}

/** 登录并返回 { token, user } */
export async function login(url, username, password) {
  const r = await api(url, 'POST', '/api/auth/login', { body: { username, password } });
  return r;
}

/** 为每个测试文件建独立上下文：admin + 普通用户 + 各自 token */
export async function setup() {
  const s = await startServer();
  const admin = await register(s.url, 'admin_test', 'admin123', '管理员');
  const user = await register(s.url, 'alice', 'alice123', '爱丽丝');

  // 提升 admin_test 为 admin 角色（直接改库，避免再走一套管理接口）
  await s.db.run("UPDATE users SET role = 'admin' WHERE username = 'admin_test'");
  const adminLogin = await login(s.url, 'admin_test', 'admin123');

  return {
    ...s,
    adminToken: adminLogin.body.token,
    userToken: user.body.token,
    user,
  };
}
