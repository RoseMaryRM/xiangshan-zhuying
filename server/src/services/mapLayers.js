/**
 * mapLayers.js —— 卫星云图 / 天气图层服务
 *
 * 职责：
 *  1. 输出「图层列表」：每层给出名称、类型（红外/真彩/雷达）、瓦片 URL 模板、时间范围；
 *  2. NASA GIBS（全球地球观测系统图像）公开 WMTS 瓦片，无需 API Key、支持 CORS，
 *     前端可直接拼 URL 拉取；本服务负责给出最新可用日期与规范化模板；
 *  3. 中央气象台（image.nmc.cn）风云四号真彩色 / 全国雷达拼图：公开页面资源，
 *     时间点动态变化，这里做「最新时间探测」，返回可用的图片 URL。
 *
 * 合规说明：本服务仅提供「卫星云图 / 雷达」栅格叠加层，不提供任何行政区划底图；
 * 地图底图由前端采用高德 / 腾讯等合规厂商提供（见 docs 地图合规章节）。
 */
import { config } from '../config.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// ---------------------------------------------------------------- GIBS 图层定义

/**
 * NASA GIBS WMTS 瓦片模板
 * 变量：{date}（YYYY-MM-DD）、{z}/{y}/{x}
 * 中国区可用性：
 *  - Himawari_AHI_Band13_Clean_Infrared（红外云图）：Level6 层可用（本初子午线东侧覆盖东亚）
 *  - VIIRS_SNPP_CorrectedReflectance_TrueColor（真彩色）：Level9 层可用
 *  - GOES-East 仅覆盖美洲，中国区空白，不纳入
 */
const GIBS_LAYERS = [
  {
    id: 'himawari_ir',
    name: '红外云图（向日葵 8 号）',
    shortName: '红外云图',
    kind: 'infrared',
    source: 'NASA GIBS',
    region: 'china',
    tile: true,
    matrixSet: 'Level6',
    tileMatrixSet: 'GoogleMapsCompatible_Level6',
    // Himawari AHI Band13 红外（10.4µm），灰度越亮云顶越低/越冷
    urlTemplate:
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    ext: 'png',
    maxZoom: 6,
    legend: '色阶：白=冷云顶，黑=暖地表',
    timeStep: '10min',
  },
  {
    id: 'viirs_truecolor',
    name: '真彩色（VIIRS 卫星）',
    shortName: '真彩色',
    kind: 'truecolor',
    source: 'NASA GIBS',
    region: 'china',
    tile: true,
    matrixSet: 'Level9',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    urlTemplate:
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg',
    ext: 'jpeg',
    maxZoom: 9,
    // VIIRS 真彩色在 GIBS 存在数据回填延迟（可达数周），需较大回退天数；
    // 探测结果有 1 小时缓存，仅服务启动后首次请求较慢。
    probeMaxBackDays: 60,
    legend: '真实地表色彩，白天可见',
    timeStep: 'daily',
  },
];

// ---------------------------------------------------------------- GIBS 夜间灯光图层（光污染模块复用）

/**
 * NASA GIBS 夜间灯光瓦片（VIIRS Black Marble / Night Lights）
 * 供光污染模块复用：走同一套瓦片代理 + 磁盘缓存。
 * 变量：{z}/{y}/{x}；dimension 固定 default（最新可用年份）。
 */
const LIGHT_GIBS_LAYERS = {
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

/** 夜间灯光瓦片缓存目录 */
const LIGHT_TILE_CACHE_DIR = path.join(config.publicDir, 'tiles', 'light');

/**
 * 拉取并缓存某张夜间灯光瓦片（返回 Buffer）。
 * 命中本地缓存直接返回；否则转发上游 GIBS 并落盘。
 * 供光污染等级计算复用（decode 像素亮度）。
 * @param {string} layer viirs_blackmarble | viirs_nightlights
 * @param {number} z 缩放级别
 * @param {number} x 瓦片列
 * @param {number} y 瓦片行
 * @returns {Promise<Buffer>}
 */
export async function fetchAndCacheGiibsTile(layer, date, z, x, y) {
  const meta = LIGHT_GIBS_LAYERS[layer];
  if (!meta) throw new Error('unsupported light layer');
  const cachePath = path.join(LIGHT_TILE_CACHE_DIR, layer, String(z), String(x), `${y}.${meta.ext}`);

  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }

  if (config.disableExternal) throw new Error('external disabled');

  const url = meta.template.replace('{z}', String(z)).replace('{y}', String(y)).replace('{x}', String(x));
  const upstream = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
  const buf = Buffer.from(await upstream.arrayBuffer());

  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  const tmp = `${cachePath}.${createHash('md5').update(`${Date.now()}-${Math.random()}`).digest('hex').slice(0, 8)}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, cachePath);
  return buf;
}

// ---------------------------------------------------------------- 国家卫星气象中心（NSMC）图层

/**
 * 国家卫星气象中心（NSMC / 中国气象局）静止卫星全球云图
 * 官网通过 XML 数据接口（img.nsmc.org.cn/PORTAL/NSMC/XML/...）提供最新图片 URL，
 * 图片在国内 CDN（img.nsmc.org.cn/CLOUDIMAGE/...），加载快、实时性好（每小时更新）。
 *
 * 产品：
 *  - GEOS_COL_IRX 全球红外云图（10.8µm 彩色合成）
 *  - GEOS_GRA_IRX 全球红外云图（灰度）
 *  - GEOS_MOS_WVX 全球水汽云图（6.2µm）
 *  - FY4B 风云四号 B 星区域云图
 */
const NSMC_LAYERS = [
  { id: 'nsmc_geos_col', xml: 'GEOS_COL_IRX', name: '全球红外云图（彩色合成）', shortName: '全球红外·彩色', kind: 'infrared' },
  { id: 'nsmc_geos_gra', xml: 'GEOS_GRA_IRX', name: '全球红外云图（灰度）', shortName: '全球红外·灰度', kind: 'infrared' },
  { id: 'nsmc_geos_wv', xml: 'GEOS_MOS_WVX', name: '全球水汽云图', shortName: '全球水汽', kind: 'vapor' },
];

/**
 * 探测 NSMC 某产品最新图片 URL
 * 抓取 XML 接口，取第一条 <image> 的 url 与 time。
 * 返回 { url, time } 或 null
 */
async function probeNsmc(xmlName) {
  if (config.disableExternal) return null;
  try {
    const res = await fetch(`https://img.nsmc.org.cn/PORTAL/NSMC/XML/GEOS/${xmlName}.xml`, {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return null;
    const text = await res.text();
    const m = text.match(/<image\s+time="([^"]+)"[^>]*url="([^"]+)"/);
    if (!m) return null;
    let url = m[2];
    // 补全协议头（XML 里是 //img.nsmc.org.cn/...）
    if (url.startsWith('//')) url = 'https:' + url;
    return { url, time: m[1] };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- NICT 全球全圆盘图层

/**
 * NICT（日本情报通信研究机构）向日葵 8/9 号全圆盘图（全球/半球视角）
 * 国内可直连、加载快，适合「全球地图」视图；无需 API Key。
 * 通过 latest.json 获取最新时间点，再拼图片 URL。
 */
const NICT_HIMAWARI = {
  base: 'https://himawari8.nict.go.jp/img/D531106',
  latestJson: 'https://himawari8.nict.go.jp/img/D531106/latest.json',
  // 分辨率目录：thumbnail(小) / 4d / 1d 等；550 表示 550px 宽
  resolution: '1d',
  tileWidth: 550,
};

/**
 * 探测 NICT 全圆盘图最新时间点与图片 URL
 * 返回 { url, time } 或 null
 */
async function probeNictGlobal() {
  if (config.disableExternal) return null;
  try {
    const res = await fetch(NICT_HIMAWARI.latestJson, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const info = await res.json();
    const date = info.date; // 形如 "2026-12-20 09:30:00"（世界时）
    if (!date) return null;
    const [d, t] = date.split(' ');
    const [yy, mm, dd] = d.split('-');
    const hhmmss = t.replace(/:/g, '');
    const url = `${NICT_HIMAWARI.base}/${NICT_HIMAWARI.resolution}/${NICT_HIMAWARI.tileWidth}/${yy}/${mm}/${dd}/${hhmmss}_0_0.png`;
    return { url, time: info.date };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 对外

/**
 * 计算 GIBS 图层「最新可用日期」
 * GIBS 用 UTC 日期，`best` 层实时性最好；这里取今天与昨天的 UTC 日期作为候选。
 */
function gibsDates() {
  const now = new Date();
  const toUtcDate = (d) => d.toISOString().slice(0, 10);
  return {
    latest: toUtcDate(now),
    previous: toUtcDate(new Date(now.getTime() - 24 * 3600 * 1000)),
  };
}

/**
 * 探测某 GIBS 图层真实可用的最近日期（最多回退 N 天）
 * 某些产品（如 VIIRS 真彩色）有较长数据延迟，需动态回退。
 * 用一个小瓦片做 HEAD 探测（z=1, y=0, x=1 在全球范围必有数据）。
 */
async function probeGibsDate(layer, startDate, maxBackDays = 15) {
  if (config.disableExternal) return null;
  const start = new Date(startDate + 'T00:00:00Z');
  const probeZ = 1;
  const probeY = 0;
  const probeX = 1;
  const ext = layer.ext || 'png';
  for (let i = 0; i <= maxBackDays; i++) {
    const d = new Date(start.getTime() - i * 24 * 3600 * 1000);
    const date = d.toISOString().slice(0, 10);
    const url = layer.urlTemplate
      .replace('{date}', date)
      .replace('{z}', String(probeZ))
      .replace('{y}', String(probeY))
      .replace('{x}', String(probeX));
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2000) });
      if (res.ok) return date;
    } catch {
      /* 继续回退 */
    }
  }
  return null;
}

// ---------------------------------------------------------------- 缓存

/**
 * 图层列表缓存：探测（尤其真彩色回退 + 中央气象台）耗时较长，
 * 这里做内存缓存（TTL 1 小时），避免每次请求都重新探测导致前端超时。
 */
let layersCache = { expiresAt: 0, payload: null };
const LAYERS_CACHE_TTL = 60 * 60 * 1000; // 1 小时

/**
 * 生成图层列表（供前端选择）
 * @returns {Promise<{ layers: Array, dates: object, generated_at: string }>}
 */
export async function getMapLayers() {
  // 命中缓存直接返回，避免重复探测
  const now = Date.now();
  if (layersCache.payload && layersCache.expiresAt > now) {
    return layersCache.payload;
  }

  const dates = gibsDates();
  // 逐个 GIBS 图层探测真实可用日期（红外实时性好，真彩色可能滞后）
  const giibs = await Promise.all(
    GIBS_LAYERS.map(async (l) => {
      const availableDate = await probeGibsDate(l, dates.latest, l.probeMaxBackDays || 15);
      const date = availableDate || dates.previous;
      return {
        ...l,
        date,
        // 瓦片走本地代理（/api/map/tile），后端转发并缓存 GIBS 瓦片，加速前端加载
        urlTemplate: `/api/map/tile?layer=${l.id}&date=${date}&z={z}&x={x}&y={y}`,
        available: !!availableDate,
        availableDates: [dates.previous, dates.latest],
      };
    })
  );
  // NICT 向日葵全圆盘图（全球视角，备用）
  const nict = await probeNictGlobal();

  // NSMC 国家卫星气象中心全球云图（国内源，优先）
  const nsmcProbe = await Promise.all(NSMC_LAYERS.map((l) => probeNsmc(l.xml)));
  const nsmcLayers = NSMC_LAYERS.map((l, i) => {
    const p = nsmcProbe[i];
    return {
      id: l.id,
      name: l.name,
      shortName: l.shortName,
      kind: l.kind,
      source: '国家卫星气象中心',
      region: 'global',
      url: p ? `/api/map/nsmc?src=${encodeURIComponent(p.url)}` : null,
      time: p ? p.time : null,
      available: !!p,
      tile: false,
      legend: '静止卫星全球云图（10.8µm 红外 / 6.2µm 水汽）',
    };
  });

  // 中国区也提供一个 NSMC 整图源（国内 CDN，单张整图，缩放不卡顿）
  // 复用全球红外彩色图（GEOS 圆盘覆盖中国区域），前端 CSS 放大定位到中国
  const chinaNsmc = nsmcProbe[0]
    ? [
        {
          id: 'nsmc_china_ir',
          name: '红外云图（风云卫星）',
          shortName: '风云·整图',
          kind: 'infrared',
          source: '国家卫星气象中心',
          region: 'china',
          url: `/api/map/nsmc?src=${encodeURIComponent(nsmcProbe[0].url)}`,
          time: nsmcProbe[0].time,
          available: true,
          tile: false, // 整图，非瓦片
          legend: '风云静止卫星红外云图（国内源，整图）',
        },
      ]
    : [];

  const globalLayers = [
    ...nsmcLayers,
    {
      id: 'himawari_global',
      name: '向日葵全圆盘云图（全球）',
      shortName: '全球云图',
      kind: 'infrared',
      source: 'NICT 向日葵 8 号',
      region: 'global',
      url: nict ? `/api/map/global?src=${encodeURIComponent(nict.url)}` : null,
      time: nict ? nict.time : null,
      available: !!nict,
      tile: false, // 整图，非瓦片
      legend: '向日葵 8 号全圆盘红外云图（全球视角）',
    },
  ];

  const payload = {
    generated_at: new Date(now).toISOString(),
    dates,
    layers: [...giibs, ...chinaNsmc, ...globalLayers],
  };
  layersCache = { expiresAt: now + LAYERS_CACHE_TTL, payload };
  return payload;
}
