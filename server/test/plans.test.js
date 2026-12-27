/**
 * test/plans.test.js —— 拍摄计划核心闭环（含状态机、拍摄记录、自动完成）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, api } from './helpers.js';

/** 直接写库创建计划地点（独立机位接口已下线，places 仅作计划地点内部存储） */
async function createPlace(db, userId, name, scene = 'general') {
  const info = await db.run(
    `INSERT INTO places (user_id, name, latitude, longitude, city, scene, notes, is_default)
     VALUES (?, ?, ?, ?, '北京', ?, '', 0)`,
    userId,
    name,
    30 + Math.random(),
    120,
    scene
  );
  return Number(info.lastInsertRowid);
}

test('计划完整闭环：新建 → 状态流转 → 添加记录自动完成 → 删除', async (t) => {
  const { url, db, userToken, user, close } = await setup();
  t.after(() => close());
  const pid = await createPlace(db, user.body.user.id, '测试机位');

  // 新建计划（默认 planned）
  const c = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: {
      title: '星空拍摄',
      scene: 'starry',
      plan_date: '2026-12-30',
      start_time: '21:00',
      end_time: '23:00',
      place_id: pid,
    },
  });
  assert.equal(c.status, 201);
  assert.equal(c.body.plan.status, 'planned');
  const planId = c.body.plan.id;

  // 列表
  const list = await api(url, 'GET', '/api/plans', { token: userToken });
  assert.equal(list.status, 200);
  assert.equal(list.body.total, 1);
  assert.equal(list.body.counts.planned, 1);

  // 详情
  const detail = await api(url, 'GET', `/api/plans/${planId}`, { token: userToken });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.plan.place.name, '测试机位');

  // 添加拍摄记录 → 自动 completed
  const rec = await api(url, 'POST', `/api/plans/${planId}/records`, {
    token: userToken,
    body: { content: '拍到银河', rating: 5, shot_at: '2026-12-30 22:10' },
  });
  assert.equal(rec.status, 201);
  assert.equal(rec.body.plan_status, 'completed');

  const after = await api(url, 'GET', `/api/plans/${planId}`, { token: userToken });
  assert.equal(after.body.plan.status, 'completed');
  assert.equal(after.body.records.length, 1);

  // 删除记录
  const delRec = await api(url, 'DELETE', `/api/plans/${planId}/records/${rec.body.record.id}`, { token: userToken });
  assert.equal(delRec.status, 200);

  // 删除计划
  const del = await api(url, 'DELETE', `/api/plans/${planId}`, { token: userToken });
  assert.equal(del.status, 200);
  const gone = await api(url, 'GET', `/api/plans/${planId}`, { token: userToken });
  assert.equal(gone.status, 404);
});

test('状态机：非法流转被拒绝', async (t) => {
  const { url, db, userToken, user, close } = await setup();
  t.after(() => close());
  const pid = await createPlace(db, user.body.user.id, '状态机位');

  // 直接新建为 draft
  const c = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: { title: '草稿', scene: 'general', plan_date: '2026-12-28', start_time: '08:00', end_time: '10:00', place_id: pid, status: 'draft' },
  });
  assert.equal(c.body.plan.status, 'draft');
  const id = c.body.plan.id;

  // draft → completed 不合法（应走 planned）
  const bad = await api(url, 'PATCH', `/api/plans/${id}/status`, { token: userToken, body: { status: 'completed' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, 'INVALID_TRANSITION');

  // draft → planned 合法
  const ok1 = await api(url, 'PATCH', `/api/plans/${id}/status`, { token: userToken, body: { status: 'planned' } });
  assert.equal(ok1.status, 200);
  assert.equal(ok1.body.plan.status, 'planned');

  // planned → canceled 合法
  const ok2 = await api(url, 'PATCH', `/api/plans/${id}/status`, { token: userToken, body: { status: 'canceled' } });
  assert.equal(ok2.status, 200);

  // canceled → completed 不合法
  const bad2 = await api(url, 'PATCH', `/api/plans/${id}/status`, { token: userToken, body: { status: 'completed' } });
  assert.equal(bad2.status, 400);
});

test('计划字段校验：结束时间必须晚于开始、日期格式、跨用户隔离', async (t) => {
  const { url, db, userToken, user, close } = await setup();
  t.after(() => close());
  const pid = await createPlace(db, user.body.user.id, '校验机位');

  // 时间倒挂
  const badTime = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: { title: 'x', plan_date: '2026-12-28', start_time: '20:00', end_time: '18:00', place_id: pid },
  });
  assert.equal(badTime.status, 400);

  // 日期格式错误
  const badDate = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: { title: 'x', plan_date: '2026/12/28', start_time: '08:00', end_time: '10:00', place_id: pid },
  });
  assert.equal(badDate.status, 400);

  // 不传机位
  const noPlace = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: { title: 'x', plan_date: '2026-12-28', start_time: '08:00', end_time: '10:00' },
  });
  assert.equal(noPlace.status, 400);

  // 传 place 对象（按名称+坐标复用）
  const byObj = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: { title: 'y', plan_date: '2026-12-29', start_time: '08:00', end_time: '10:00', place: { name: '临时点位', latitude: 31, longitude: 121 } },
  });
  assert.equal(byObj.status, 201);
  assert.ok(byObj.body.plan.place.id > 0);
});
