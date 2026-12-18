/**
 * test/geo-moon.test.js —— 城市搜索与月相接口（均不依赖外网）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, api } from './helpers.js';

test('内置城市列表', async (t) => {
  const { url, close } = await setup();
  t.after(() => close());
  const r = await api(url, 'GET', '/api/geo/cities');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body.items));
  assert.ok(r.body.items.length >= 30, '内置城市应有 30+ 个');
  const beijing = r.body.items.find((c) => c.name === '北京');
  assert.ok(beijing, '应包含北京');
  assert.ok(Number.isFinite(beijing.latitude));
});

test('月相日历接口（离线可用）', async (t) => {
  const { url, close } = await setup();
  t.after(() => close());
  const r = await api(url, 'GET', '/api/moon?lat=39.9&lon=116.4&days=30');
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 30);
  const first = r.body.items[0];
  assert.ok(first.isToday);
  assert.ok('phaseName' in first);
  assert.ok('fraction' in first);
  assert.ok(Number.isFinite(first.fraction));
  assert.ok(first.fraction >= 0 && first.fraction <= 1);
});

test('月相接口参数校验', async (t) => {
  const { url, close } = await setup();
  t.after(() => close());
  const bad = await api(url, 'GET', '/api/moon?lat=999&lon=116');
  assert.equal(bad.status, 400);
});
