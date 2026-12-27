/**
 * routes/weather.js —— 天气与月相接口
 *  GET /api/weather  核心聚合接口：当前 + 逐小时（含月相/指数）+ 逐日概览 + 30 天月相日历；
 *                    登录用户会自动记录查询历史（同城 10 分钟内去重）。
 *  GET /api/moon     轻量月相日历：只算月相与月升月落，不依赖天气上游，离线也能用。
 */
import express from 'express';
import { getWeather, WeatherError } from '../services/weather.js';
import * as astro from '../services/astro.js';
import { optionalAuth } from '../auth.js';
import { ApiError, requireLatLon } from '../utils/validate.js';

const router = express.Router();

/**
 * GET /api/weather?lat=&lon=&name=&days=7&refresh=0
 * 核心接口：当前天气 + 逐小时（7 天 168 小时）天气/月相/指数 + 逐日概览 + 30 天月相日历
 * 登录用户会自动写入查询历史（同一城市 10 分钟内去重）
 */
router.get('/weather', optionalAuth, async (req, res) => {
  const { latitude, longitude } = requireLatLon(req.query.lat, req.query.lon);
  const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 60) : '';
  const days = Math.min(7, Math.max(1, Number(req.query.days) || 7));
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

  try {
    const data = await getWeather(latitude, longitude, { name, days, forceRefresh: refresh });
    if (req.user) {
      // 查询历史失败不影响天气返回（recordHistory 内部已捕获异常）
      await recordHistory(req.app.locals.db, req.user.id, name || data.location.name || '未命名地点', latitude, longitude);
    }
    res.json(data);
  } catch (err) {
    if (err instanceof WeatherError) throw new ApiError(err.message, err.status, 'WEATHER_UNAVAILABLE');
    throw err;
  }
});

/**
 * GET /api/moon?lat=&lon=&days=30
 * 轻量月相日历接口（只返回月相 / 月升月落，不依赖天气上游，离线也可用）
 */
router.get('/moon', (req, res) => {
  const { latitude, longitude } = requireLatLon(req.query.lat, req.query.lon);
  const days = Math.min(60, Math.max(1, Number(req.query.days) || 30));
  const days158 = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); // 默认按东八区日期，若客户端带 date 则以 date 为准
  const startDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : days158;
  const offsetSec = Number.isFinite(Number(req.query.tz)) ? Number(req.query.tz) : 28800;
  const items = [];
  for (let i = 0; i < days; i++) {
    const date = astro.addDaysStr(startDate, i);
    const s = astro.getMoonDaySummary(date, latitude, longitude, offsetSec);
    items.push({
      ...s,
      isToday: i === 0,
      note: s.isSupermoon ? '超级月亮' : s.isMicromoon ? '微月' : s.phaseKey === 'full' ? '满月' : s.phaseKey === 'new' ? '新月' : '',
    });
  }
  res.json({ start_date: startDate, timezone_offset_seconds: offsetSec, items });
});

async function recordHistory(db, userId, city, lat, lon) {
  try {
    const last = await db.get('SELECT city, searched_at FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT 1', userId);
    const now = Date.now();
    if (last && last.city === city) {
      const t = Date.parse(`${last.searched_at.replace(' ', 'T')}+08:00`);
      if (Number.isFinite(t) && now - t < 10 * 60 * 1000) return; // 10 分钟内同城市去重
    }
    await db.run('INSERT INTO search_history (user_id, city, latitude, longitude) VALUES (?, ?, ?, ?)', userId, city, lat, lon);
    // 仅保留最近 100 条
    await db.run(
      'DELETE FROM search_history WHERE user_id = ? AND id NOT IN (SELECT id FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT 100)',
      userId,
      userId
    );
  } catch {
    /* 历史记录失败不影响主流程 */
  }
}

export default router;
