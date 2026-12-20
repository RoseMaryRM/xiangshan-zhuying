import express from 'express';
import { LIGHT_LAYERS, getLightPollutionAt } from '../services/lightPollution.js';
import { requireLatLon } from '../utils/validate.js';

const router = express.Router();

/**
 * GET /api/lightpollution/layers
 * 返回可用的夜间灯光图层列表（复用 GIBS 瓦片代理 /api/map/tile）
 */
router.get('/layers', (_req, res) => {
  res.json({ layers: LIGHT_LAYERS, generated_at: new Date().toISOString() });
});

/**
 * GET /api/lightpollution/level?lat=&lon=
 * 返回某经纬度的光污染等级：Bortle 等级 + SQM + 中国暗夜环境等级。
 * 优先反演 VIIRS 夜间灯光瓦片像素，失败回退到距离模型（source 标记）。
 */
router.get('/level', async (req, res) => {
  try {
    const { latitude, longitude } = requireLatLon(req.query.lat, req.query.lon);
    const data = await getLightPollutionAt(latitude, longitude);
    res.json(data);
  } catch (err) {
    console.error('[lightpollution level]', err);
    res.status(502).json({ error: '光污染数据暂不可用', code: 'LIGHT_UNAVAILABLE' });
  }
});

export default router;
