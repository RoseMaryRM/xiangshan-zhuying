/**
 * test/upload.test.js —— 图片上传（方案 A：dataURL 入库）
 * 验证：未登录拒绝、非法类型拒绝、合法图片返回 dataURL、头像/作品图可保存超长 dataURL。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, api } from './helpers.js';

// 1×1 透明 PNG
const PNG_1PX = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082',
  'hex'
);

async function upload(url, token, buffer, filename, type) {
  const fd = new FormData();
  fd.append('file', new Blob([buffer], { type }), filename);
  const res = await fetch(`${url}/api/upload`, {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: fd,
  });
  let body = null;
  const text = await res.text();
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

test('上传接口：鉴权 / 类型校验 / 返回 dataURL 并可入库', async (t) => {
  const { url, userToken, close } = await setup();
  t.after(() => close());

  // 未登录 → 401
  const noAuth = await upload(url, null, PNG_1PX, 'a.png', 'image/png');
  assert.equal(noAuth.status, 401);

  // 非法类型 → 400
  const bad = await upload(url, userToken, Buffer.from('hello'), 'a.txt', 'text/plain');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, 'INVALID_FILE_TYPE');

  // 合法图片 → dataURL
  const ok = await upload(url, userToken, PNG_1PX, 'a.png', 'image/png');
  assert.equal(ok.status, 201);
  assert.ok(ok.body.url.startsWith('data:image/png;base64,'));
  assert.equal(ok.body.size, PNG_1PX.length);

  // 头像保存长 dataURL（模拟压缩后的头像，约 200KB 字符）
  const longAvatar = ok.body.url + 'A'.repeat(200000);
  const upd = await api(url, 'PUT', '/api/users/me', { token: userToken, body: { avatar_url: longAvatar } });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.user.avatar_url.length, longAvatar.length);

  // 拍摄记录 media_url 同样接受 dataURL
  const plan = await api(url, 'POST', '/api/plans', {
    token: userToken,
    body: {
      title: 'dataURL 测试计划',
      plan_date: '2026-12-30',
      start_time: '08:00',
      end_time: '10:00',
      place: { name: '测试点', latitude: 31, longitude: 121 },
    },
  });
  assert.equal(plan.status, 201);
  const rec = await api(url, 'POST', `/api/plans/${plan.body.plan.id}/records`, {
    token: userToken,
    body: { content: '带图记录', media_url: ok.body.url, rating: 4 },
  });
  assert.equal(rec.status, 201);
  assert.ok(rec.body.record.media_url.startsWith('data:image/png;base64,'));
});
