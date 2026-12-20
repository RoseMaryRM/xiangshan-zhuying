import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { getMapLayers } from '../services/mapLayers.js';
import { config } from '../config.js';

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

// ---------------------------------------------------------------- 瓦片代理缓存

/**
 * 本地瓦片缓存目录：瓦片从 NASA GIBS 拉到本地磁盘，二次加载秒开，
 * 同时规避前端直连外网的高延迟。
 */
const TILE_CACHE_DIR = path.join(config.publicDir, 'tiles');
fs.mkdirSync(TILE_CACHE_DIR, { recursive: true });

/** 校验瓦片参数，防止目录穿越 / 非法请求 */
function sanitizeTileParams(query) {
  const z = Number(query.z);
  const x = Number(query.x);
  const y = Number(query.y);
  // 云图层日期为 YYYY-MM-DD；夜间灯光等固定维度图层传 default
  const date =
    typeof query.date === 'string' && (/^\d{4}-\d{2}-\d{2}$/.test(query.date) || query.date === 'default')
      ? query.date
      : null;
  const layer = typeof query.layer === 'string' && /^[A-Za-z0-9_]+$/.test(query.layer) ? query.layer : null;
  if (!layer || !date || !Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (z < 0 || z > 12 || x < 0 || y < 0) return null;
  return { layer, date, z, x, y };
}

/**
 * 根据 layer 标识得到 GIBS 瓦片 URL 模板与扩展名
 * 注意：这里只放「瓦片型」图层（GIBS），整图型（风云/雷达）不走瓦片代理。
 */
function gibsTileTemplate(layer) {
  const map = {
    himawari_ir: {
      ext: 'png',
      template:
        'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    },
    viirs_truecolor: {
      ext: 'jpeg',
      template:
        'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg',
    },
    // 夜间灯光图层（光污染模块复用）：dimension 固定 default，date 传 default 时忽略
    viirs_blackmarble: {
      ext: 'png',
      template:
        'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
    },
    viirs_nightlights: {
      ext: 'png',
      template:
        'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Night_Lights/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
    },
  };
  return map[layer] || null;
}

/**
 * GET /api/map/tile?layer=&date=&z=&x=&y=
 * 代理并缓存 GIBS 瓦片。命中本地缓存直接返回，否则转发上游并落盘。
 */
router.get('/tile', async (req, res) => {
  const p = sanitizeTileParams(req.query);
  if (!p) return res.status(400).json({ error: '瓦片参数无效', code: 'BAD_TILE' });

  const meta = gibsTileTemplate(p.layer);
  if (!meta) return res.status(404).json({ error: '图层不支持', code: 'LAYER_UNSUPPORTED' });

  // 本地缓存路径：data/tiles/<layer>/<date>/<z>/<x>/<y>.<ext>
  const cachePath = path.join(TILE_CACHE_DIR, p.layer, p.date, String(p.z), String(p.x), `${p.y}.${meta.ext}`);

  // 命中缓存
  if (fs.existsSync(cachePath)) {
    res.set('Content-Type', meta.ext === 'jpeg' ? 'image/jpeg' : 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    return res.sendFile(cachePath);
  }

  if (config.disableExternal) {
    return res.status(503).json({ error: '外部网络已禁用', code: 'EXTERNAL_DISABLED' });
  }

  // 转发上游 GIBS
  const url = meta.template
    .replace('{date}', p.date)
    .replace('{z}', String(p.z))
    .replace('{y}', String(p.y))
    .replace('{x}', String(p.x));
  try {
    const upstream = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: '上游瓦片不可用', code: 'TILE_UPSTREAM' });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());

    // 落盘缓存（先写临时文件再原子重命名，避免半写）
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${createHash('md5').update(`${Date.now()}-${Math.random()}`).digest('hex').slice(0, 8)}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, cachePath);

    res.set('Content-Type', meta.ext === 'jpeg' ? 'image/jpeg' : 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch (err) {
    console.error('[map tile]', err.message);
    return res.status(502).json({ error: '上游瓦片请求失败', code: 'TILE_UPSTREAM' });
  }
});

// ---------------------------------------------------------------- 全球全圆盘图代理

/**
 * GET /api/map/global?src=<encodeURIComponent(nictUrl)>
 * 代理并缓存 NICT 向日葵全圆盘图（全球视角）。
 * 命中本地缓存直接返回，否则转发上游并落盘。
 */
router.get('/global', async (req, res) => {
  const src = typeof req.query.src === 'string' ? req.query.src : '';
  // 仅允许 NICT himawari 域名，防止 SSRF
  if (!src || !/^https:\/\/himawari8\.nict\.go\.jp\//.test(src)) {
    return res.status(400).json({ error: '非法图片源', code: 'BAD_SRC' });
  }

  // 用 URL 哈希作为缓存文件名
  const cacheName = `${createHash('md5').update(src).digest('hex')}.png`;
  const cachePath = path.join(TILE_CACHE_DIR, 'global', cacheName);

  if (fs.existsSync(cachePath)) {
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=1800');
    return res.sendFile(cachePath);
  }

  if (config.disableExternal) {
    return res.status(503).json({ error: '外部网络已禁用', code: 'EXTERNAL_DISABLED' });
  }

  try {
    const upstream = await fetch(src, { signal: AbortSignal.timeout(15000) });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: '上游图片不可用', code: 'IMG_UPSTREAM' });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());

    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${createHash('md5').update(`${Date.now()}-${Math.random()}`).digest('hex').slice(0, 8)}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, cachePath);

    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=1800');
    return res.send(buf);
  } catch (err) {
    console.error('[map global]', err.message);
    return res.status(502).json({ error: '上游图片请求失败', code: 'IMG_UPSTREAM' });
  }
});

/**
 * GET /api/map/warm?layer=&date=&z=&cx=&cy=&span=
 * 批量预热：把以 (cx,cy) 为中心、±span 范围内的瓦片并行拉取并落盘缓存。
 * 前端进入云图页时调用，让瓦片提前就绪，后续 <image> 请求直接命中本地缓存。
 */
router.get('/warm', async (req, res) => {
  const layer = typeof req.query.layer === 'string' && /^[A-Za-z0-9_]+$/.test(req.query.layer) ? req.query.layer : null;
  const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : null;
  const z = Number(req.query.z);
  const cx = Number(req.query.cx);
  const cy = Number(req.query.cy);
  const span = Math.min(Number(req.query.span) || 1, 3); // 最多 ±3

  const meta = gibsTileTemplate(layer);
  if (!meta || !date || !Number.isInteger(z) || z < 0 || z > 12 || !Number.isInteger(cx) || !Number.isInteger(cy)) {
    return res.status(400).json({ error: '参数无效', code: 'BAD_WARM' });
  }
  if (config.disableExternal) {
    return res.status(503).json({ error: '外部网络已禁用', code: 'EXTERNAL_DISABLED' });
  }

  const n = Math.pow(2, z);
  const jobs = [];
  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      const tx = ((cx + dx) % n + n) % n;
      const ty = cy + dy;
      if (ty < 0 || ty >= n) continue;
      const cachePath = path.join(TILE_CACHE_DIR, layer, date, String(z), String(tx), `${ty}.${meta.ext}`);
      if (fs.existsSync(cachePath)) continue; // 已缓存跳过
      const url = meta.template
        .replace('{date}', date)
        .replace('{z}', String(z))
        .replace('{y}', String(ty))
        .replace('{x}', String(tx));
      jobs.push({ tx, ty, url, cachePath });
    }
  }

  // 并行拉取（限并发 6）
  const results = { total: jobs.length, cached: 0, failed: 0 };
  const CONCURRENCY = 6;
  let idx = 0;
  const worker = async () => {
    while (idx < jobs.length) {
      const job = jobs[idx++];
      try {
        const upstream = await fetch(job.url, { signal: AbortSignal.timeout(12000) });
        if (upstream.ok) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          fs.mkdirSync(path.dirname(job.cachePath), { recursive: true });
          const tmp = `${job.cachePath}.${createHash('md5').update(`${Date.now()}-${Math.random()}`).digest('hex').slice(0, 8)}.tmp`;
          fs.writeFileSync(tmp, buf);
          fs.renameSync(tmp, job.cachePath);
          results.cached++;
        } else {
          results.failed++;
        }
      } catch {
        results.failed++;
      }
    }
  };
  const pool = Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker);
  await Promise.all(pool);

  return res.json(results);
});

// ---------------------------------------------------------------- 国家卫星气象中心云图代理

/**
 * GET /api/map/nsmc?src=<encodeURIComponent(nsmcUrl)>
 * 代理并缓存国家卫星气象中心（NSMC）全球云图。
 * 命中本地缓存直接返回，否则转发上游并落盘。
 */
router.get('/nsmc', async (req, res) => {
  const src = typeof req.query.src === 'string' ? req.query.src : '';
  // 仅允许 img.nsmc.org.cn 域名，防止 SSRF
  if (!src || !/^https:\/\/img\.nsmc\.org\.cn\//.test(src)) {
    return res.status(400).json({ error: '非法图片源', code: 'BAD_SRC' });
  }

  // 用 URL 哈希作为缓存文件名
  const cacheName = `${createHash('md5').update(src).digest('hex')}.jpg`;
  const cachePath = path.join(TILE_CACHE_DIR, 'nsmc', cacheName);

  if (fs.existsSync(cachePath)) {
    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=1800');
    return res.sendFile(cachePath);
  }

  if (config.disableExternal) {
    return res.status(503).json({ error: '外部网络已禁用', code: 'EXTERNAL_DISABLED' });
  }

  try {
    const upstream = await fetch(src, {
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: '上游图片不可用', code: 'IMG_UPSTREAM' });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());

    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${createHash('md5').update(`${Date.now()}-${Math.random()}`).digest('hex').slice(0, 8)}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, cachePath);

    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=1800');
    return res.send(buf);
  } catch (err) {
    console.error('[map nsmc]', err.message);
    return res.status(502).json({ error: '上游图片请求失败', code: 'IMG_UPSTREAM' });
  }
});

export default router;
