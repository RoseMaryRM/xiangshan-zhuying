/**
 * test/articles-admin.test.js —— 资讯与后台管理
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, api } from './helpers.js';

test('管理员发布资讯 → 用户可见 → 浏览量递增 → 草稿不可见', async (t) => {
  const { url, adminToken, userToken, close } = await setup();
  t.after(() => close());

  // 管理员发布
  const pub = await api(url, 'POST', '/api/admin/articles', {
    token: adminToken,
    body: { title: '双子座流星雨预告', summary: '摘要', content: '正文内容', category: 'celestial' },
  });
  assert.equal(pub.status, 201);
  assert.equal(pub.body.article.status, 'published');
  const id = pub.body.article.id;

  // 保存草稿
  const draft = await api(url, 'POST', '/api/admin/articles', {
    token: adminToken,
    body: { title: '草稿文章', summary: '', content: '草稿正文', category: 'tips', status: 'draft' },
  });
  assert.equal(draft.status, 201);
  assert.equal(draft.body.article.status, 'draft');
  const draftId = draft.body.article.id;

  // 普通用户列表：只看到已发布
  const list = await api(url, 'GET', '/api/articles', { token: userToken });
  assert.equal(list.status, 200);
  assert.ok(list.body.items.every((a) => a.status === 'published'));
  assert.ok(list.body.items.some((a) => a.id === id));
  assert.ok(!list.body.items.some((a) => a.id === draftId), '草稿不应出现在公开列表');

  // 普通用户访问草稿详情 → 404
  const draftHidden = await api(url, 'GET', `/api/articles/${draftId}`, { token: userToken });
  assert.equal(draftHidden.status, 404);

  // 浏览量递增
  const v1 = await api(url, 'GET', `/api/articles/${id}`);
  assert.equal(v1.body.article.views, 1);
  await api(url, 'GET', `/api/articles/${id}`);
  const v2 = await api(url, 'GET', `/api/articles/${id}`);
  assert.equal(v2.body.article.views, 3);

  // 管理员可看全部（all=1）
  const all = await api(url, 'GET', '/api/articles?all=1', { token: adminToken });
  assert.ok(all.body.items.some((a) => a.id === draftId));
});

test('后台权限：普通用户访问 /api/admin 被拒', async (t) => {
  const { url, userToken, close } = await setup();
  t.after(() => close());
  const r = await api(url, 'GET', '/api/admin/overview', { token: userToken });
  assert.equal(r.status, 403);
});

test('后台数据概览与用户管理', async (t) => {
  const { url, adminToken, close } = await setup();
  t.after(() => close());

  const ov = await api(url, 'GET', '/api/admin/overview', { token: adminToken });
  assert.equal(ov.status, 200);
  assert.ok('totals' in ov.body);
  assert.ok('plans_by_status' in ov.body);
  assert.ok('new_users_7d' in ov.body);

  // 用户列表
  const users = await api(url, 'GET', '/api/admin/users', { token: adminToken });
  assert.equal(users.status, 200);
  assert.ok(users.body.total >= 2);

  // 不能改自己角色
  const self = users.body.items.find((u) => u.username === 'admin_test');
  const forbid = await api(url, 'PUT', `/api/admin/users/${self.id}`, { token: adminToken, body: { role: 'user' } });
  assert.equal(forbid.status, 400);
});
