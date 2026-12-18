import express from 'express';
import { searchCities, reverseGeocode, POPULAR_CITIES } from '../services/geo.js';
import { requireLatLon } from '../utils/validate.js';

const router = express.Router();

/** GET /api/geo/cities  内置常用城市列表 */
router.get('/cities', (_req, res) => {
  res.json({ items: POPULAR_CITIES });
});

/** GET /api/geo/search?q=北京  城市搜索（内置 + Open-Meteo Geocoding） */
router.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const items = await searchCities(q);
  res.json({ items });
});

/** GET /api/geo/reverse?lat=&lon=  坐标逆地理 */
router.get('/reverse', async (req, res) => {
  const { latitude, longitude } = requireLatLon(req.query.lat, req.query.lon);
  const place = await reverseGeocode(latitude, longitude);
  res.json({ place: { ...place, latitude, longitude } });
});

export default router;
