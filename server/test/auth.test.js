/**
 * test/auth.test.js —— 认证与用户模块
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, api, register, login } from './helpers.js';

test('注册 → 登录 → 获取个人信息 → 修改资料 → 改密码', async (t) => {
  const { url, userToken, close } = await setup();
  t.after(() => close());

  // 注册成功
  const reg = await register(url, 'bob', 'bob12345', '鲍勃');
  assert.equal(reg.status, 201);
  assert.ok(reg.body.token);
  assert.equal(reg.body.user.username, 'bob');
  assert.equal(reg.body.user.nickname, '鲍勃');
  assert.equal(reg.body.user.password_hash, undefined, '不能返回密码哈希');

  // 重复注册 → 409
  const dup = await register(url, 'bob', 'bob12345', '鲍勃2');
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, 'USERNAME_TAKEN');

  // 密码错误 → 401
  const bad = await login(url, 'bob', 'wrongpass');
  assert.equal(bad.status, 401);

  // 正确登录
  const ok = await login(url, 'bob', 'bob12345');
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);

  // 获取个人信息
  const me = await api(url, 'GET', '/api/users/me', { token: ok.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.username, 'bob');
  assert.ok('stats' in me.body);

  // 未登录访问 → 401
  const noAuth = await api(url, 'GET', '/api/users/me');
  assert.equal(noAuth.status, 401);
});

test('用户名格式校验', async () => {
  const { url, close } = await setup();
  try {
    const r1 = await register(url, 'a b', '123456', 'x');
    assert.equal(r1.status, 400); // 含空格
    const r2 = await register(url, 'ab', '123456', 'x');
    assert.equal(r2.status, 400); // 少于 3 字符
    const r3 = await register(url, 'abcdef', '123', 'x');
    assert.equal(r3.status, 400); // 密码少于 6 位
  } finally {
    close();
  }
});

test('修改资料与密码', async (t) => {
  const { url, close } = await setup();
  t.after(() => close());

  const reg = await register(url, 'carol', 'carol123', '卡罗尔');
  const token = reg.body.token;

  // 改资料
  const upd = await api(url, 'PUT', '/api/users/me', {
    token,
    body: { nickname: '新昵称', bio: '你好', home_city: '上海', home_lat: 31.23, home_lon: 121.47 },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.user.nickname, '新昵称');
  assert.equal(upd.body.user.home_city, '上海');

  // 改密码（原密码错误 → 400）
  const badPwd = await api(url, 'PUT', '/api/users/me/password', {
    token,
    body: { old_password: 'wrong', new_password: 'newpass1' },
  });
  assert.equal(badPwd.status, 400);

  // 正确改密码
  const goodPwd = await api(url, 'PUT', '/api/users/me/password', {
    token,
    body: { old_password: 'carol123', new_password: 'newpass1' },
  });
  assert.equal(goodPwd.status, 200);

  // 用新密码登录成功，旧密码失败
  assert.equal((await login(url, 'carol', 'newpass1')).status, 200);
  assert.equal((await login(url, 'carol', 'carol123')).status, 401);
});
