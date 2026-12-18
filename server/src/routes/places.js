import express from 'express';
import { authRequired } from '../auth.js';
import { ApiError, requireString, optionalString, requireNumber, requireEnum, requireInt } from '../utils/validate.js';
import { SCENES } from '../utils/constants.js';

const router = express.Router();
router.use(authRequired);

function serialize(row) {
  return { ...row, is_default: !!row.is_default };
}

function getOwned(db, userId, id) {
  const row = db.prepare('SELECT * FROM places WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) throw new ApiError('机位不存在或无权访问', 404, 'NOT_FOUND');
  return row;
}

function parsePlaceBody(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) out.name = requireString(body.name, '机位名称', { max: 40 });
  if (!partial || body.latitude !== undefined) out.latitude = requireNumber(body.latitude, '纬度', { min: -90, max: 90 });
  if (!partial || body.longitude !== undefined) out.longitude = requireNumber(body.longitude, '经度', { min: -180, max: 180 });
  if (body.city !== undefined) out.city = optionalString(body.city, '城市', { max: 40 });
  if (body.address !== undefined) out.address = optionalString(body.address, '地址', { max: 120 });
  if (body.scene !== undefined) out.scene = requireEnum(body.scene, '题材', SCENES, { def: 'general' });
  if (body.notes !== undefined) out.notes = optionalString(body.notes, '备注', { max: 500 });
  if (body.is_default !== undefined) out.is_default = body.is_default ? 1 : 0;
  return out;
}

/** GET /api/places  我的机位列表 */
router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const items = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM shoot_plans sp WHERE sp.place_id = p.id) AS plan_count
       FROM places p WHERE p.user_id = ? ORDER BY p.is_default DESC, p.updated_at DESC, p.id DESC`
    )
    .all(req.user.id)
    .map(serialize);
  res.json({ items });
});

/** GET /api/places/:id */
router.get('/:id', (req, res) => {
  const db = req.app.locals.db;
  const row = getOwned(db, req.user.id, requireInt(req.params.id, 'id'));
  res.json({ place: serialize(row) });
});

/** POST /api/places  新增机位 */
router.post('/', (req, res) => {
  const db = req.app.locals.db;
  const body = req.body || {};
  const data = parsePlaceBody(body);
  const hasAny = db.prepare('SELECT COUNT(*) AS n FROM places WHERE user_id = ?').get(req.user.id).n > 0;
  const makeDefault = data.is_default === 1 || !hasAny;
  if (makeDefault) db.prepare('UPDATE places SET is_default = 0 WHERE user_id = ?').run(req.user.id);

  const info = db
    .prepare(
      `INSERT INTO places (user_id, name, latitude, longitude, city, address, scene, notes, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.id,
      data.name,
      data.latitude,
      data.longitude,
      data.city || '',
      data.address || '',
      data.scene || 'general',
      data.notes || '',
      makeDefault ? 1 : 0
    );
  const row = db.prepare('SELECT * FROM places WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ place: serialize(row) });
});

/** PUT /api/places/:id  编辑机位 */
router.put('/:id', (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const current = getOwned(db, req.user.id, id);
  const data = parsePlaceBody(req.body || {}, { partial: true });

  if (data.is_default === 1) db.prepare('UPDATE places SET is_default = 0 WHERE user_id = ?').run(req.user.id);
  const next = {
    name: data.name ?? current.name,
    latitude: data.latitude ?? current.latitude,
    longitude: data.longitude ?? current.longitude,
    city: data.city ?? current.city,
    address: data.address ?? current.address,
    scene: data.scene ?? current.scene,
    notes: data.notes ?? current.notes,
    is_default: data.is_default ?? current.is_default,
  };
  db.prepare(
    `UPDATE places SET name = ?, latitude = ?, longitude = ?, city = ?, address = ?, scene = ?, notes = ?, is_default = ?,
       updated_at = datetime('now', 'localtime') WHERE id = ? AND user_id = ?`
  ).run(next.name, next.latitude, next.longitude, next.city, next.address, next.scene, next.notes, next.is_default, id, req.user.id);
  const row = db.prepare('SELECT * FROM places WHERE id = ?').get(id);
  res.json({ place: serialize(row) });
});

/** DELETE /api/places/:id  删除机位（仍被拍摄计划引用时拒绝，保证外键完整性） */
router.delete('/:id', (req, res) => {
  const db = req.app.locals.db;
  const id = requireInt(req.params.id, 'id');
  const row = getOwned(db, req.user.id, id);
  const used = db.prepare('SELECT COUNT(*) AS n FROM shoot_plans WHERE place_id = ?').get(id).n;
  if (used > 0) throw new ApiError(`该机位下还有 ${used} 个拍摄计划，请先删除或调整这些计划`, 409, 'PLACE_IN_USE');
  db.prepare('DELETE FROM places WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (row.is_default) {
    const next = db.prepare('SELECT id FROM places WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1').get(req.user.id);
    if (next) db.prepare('UPDATE places SET is_default = 1 WHERE id = ?').run(next.id);
  }
  res.json({ ok: true });
});

export default router;
