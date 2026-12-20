import express from 'express';
import { getMapLayers } from '../services/mapLayers.js';

const router = express.Router();

/**
 * GET /api/map/layers
 * 返回卫星云图 / 雷达图层列表（含 GIBS 瓦片模板与中央气象台探测结果）
 */
router.get('/layers', async (_req, res) => {
  try {
    const data = await getMapLayers();
    res.json(data);
  } catch (err) {
    console.error('[map layers]', err);
    res.status(502).json({ error: '云图图层暂不可用', code: 'MAP_UNAVAILABLE' });
  }
});

export default router;
