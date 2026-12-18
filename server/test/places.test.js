/**
 * test/places.test.js —— 机位模块（含与计划的引用关系）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, api } from './helpers.js';

test('机位 CRUD 与默认机位逻辑', async (t) => {
  const { url, userToken, close } = await setup();
  t.after(() => close());

  // 新增第一个机位 → 自动设为默认
  const c1 = await api(url, 'POST', '/api/places', {
    token: userToken,
    body: { name: '鬼笑石', latitude: 39.994, longitude: 116.176, city: '北京', scene: 'starry' },
  });
  assert.equal(c1.status, 201);
  assert.equal(c1.body.place.is_default, true);

  // 第二个机位 → 非默认
  const c2 = await api(url, 'POST', '/api/places', {
    token: userToken,
    body: { name: '景山万春亭', latitude: 39.9256, longitude: 116.3967, city: '北京', scene: 'sunset', is_default: true },
  });
  assert.equal(c2.status, 201);
  assert.equal(c2.body.place.is_default, true);

  // 列表（第一个应被挤为非默认）
  const list = await api(url, 'GET', '/api/places', { token: userToken });
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 2);
  const defaultPlace = list.body.items.find((p) => p.is_default);
  assert.equal(defaultPlace.name, '景山万春亭');

  // 编辑
  const upd = await api(url, 'PUT', `/api/places/${c1.body.place.id}`, {
    token: userToken,
    body: { notes: '新增备注' },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.place.notes, '新增备注');
  assert.equal(upd.body.place.name, '鬼笑石', '未改字段应保留');

  // 删除（无引用时可删）
  const del = await api(url, 'DELETE', `/api/places/${c2.body.place.id}`, { token: userToken });
  assert.equal(del.status, 200);
});

test('被计划引用的机位不可删除', async (t) => {
  const { url, userToken, close } = await setup();
  t.after(() => close());

  const place = await api(url, 'POST', '/api/places', {
    token: userToken,
    body: { name: '长城', latitude: 40.43, longitude: 116.57, city: '北京' },
  });
  const plan = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: {
      title: '长城日落',
      scene: 'sunset',
      plan_date: '2026-12-25',
      start_time: '16:00',
      end_time: '18:00',
      place_id: place.body.place.id,
    },
  });
  assert.equal(plan.status, 201);

  const del = await api(url, 'DELETE', `/api/places/${place.body.place.id}`, { token: userToken });
  assert.equal(del.status, 409);
  assert.equal(del.body.code, 'PLACE_IN_USE');
});

test('机位数据隔离：A 用户不能操作 B 用户的机位', async (t) => {
  const { url, userToken, close, db } = await setup();
  t.after(() => close());
  // 造第二个用户
  const other = await api(url, 'POST', '/api/auth/register', {
    body: { username: 'eve', password: 'eve12345', nickname: '伊芙' },
  });
  const otherToken = other.body.token;

  const place = await api(url, 'POST', '/api/places', {
    token: userToken,
    body: { name: 'A的机位', latitude: 30, longitude: 120 },
  });
  const pid = place.body.place.id;

  const get = await api(url, 'GET', `/api/places/${pid}`, { token: otherToken });
  assert.equal(get.status, 404, '跨用户读取应 404');

  const upd = await api(url, 'PUT', `/api/places/${pid}`, { token: otherToken, body: { name: '篡改' } });
  assert.equal(upd.status, 404);

  const del = await api(url, 'DELETE', `/api/places/${pid}`, { token: otherToken });
  assert.equal(del.status, 404);
});
