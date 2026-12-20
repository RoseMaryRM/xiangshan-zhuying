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
    matrixSet: 'Level9',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    urlTemplate:
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg',
    ext: 'jpeg',
    maxZoom: 9,
    // VIIRS 真彩色在 GIBS 存在数据回填延迟（可达数周），探测回退天数设大
    probeMaxBackDays: 90,
    legend: '真实地表色彩，白天可见',
    timeStep: 'daily',
  },
];

// ---------------------------------------------------------------- 中央气象台图层

/**
 * 风云四号 B 星真彩色（15 分钟一张）与全国雷达拼图（6 分钟一张）
 * 公开页面会滚动更新文件名时间戳，这里探测「最近可用时间点」。
 */
function nmcLayers() {
  return [
    {
      id: 'fy4_truecolor',
      name: '风云四号真彩色',
      shortName: '真彩（风云）',
      kind: 'truecolor',
      source: '中央气象台',
      probe: 'fy4',
    },
    {
      id: 'radar_mosaic',
      name: '全国雷达拼图',
      shortName: '雷达拼图',
      kind: 'radar',
      source: '中央气象台',
      probe: 'radar',
    },
  ];
}

// ---------------------------------------------------------------- 时间探测

/**
 * 探测中央气象台图片的「最近可用时间点」
 * 策略：按分钟粒度向前回退尝试，命中 200 即返回。
 * 探测失败时返回 null（前端展示「暂不可用」），不影响其他图层。
 */
async function probeNmc(prefix, { base, pattern, minBackMin = 0, maxBackMin = 120, stepMin = 6, ext = '.jpg' }) {
  if (config.disableExternal) return null;
  const now = Date.now();
  const candidate = (backMin) => {
    const d = new Date(now - backMin * 60000);
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00000`;
    const folder = `${stamp.slice(0, 8)}`;
    const file = pattern.replace('{stamp}', stamp).replace('{folder}', folder);
    return `${base}/${prefix}/${file}`;
  };
  for (let back = minBackMin; back <= maxBackMin; back += stepMin) {
    const url = candidate(back);
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
      if (res.ok) return url;
    } catch {
      /* 继续回退 */
    }
  }
  return null;
}

/**
 * 探测风云四号真彩色与雷达拼图的最新可用图片
 */
export async function probeNmcLayers() {
  const results = {};
  // 风云四号：15 分钟粒度，文件名形如 FY4B_...JPG（不同日期/通道路径差异较大，这里用通用探测）
  // 雷达拼图：6 分钟粒度
  // 说明：中央气象台公开资源路径会不定期调整，这里给出探测入口；
  // 探测失败不抛错，前端按「暂不可用」展示。
  try {
    results.radar = await probeNmc('RADA', {
      base: 'https://image.nmc.cn/product',
      pattern: '{folder}/RADA/{stamp}.jpg',
      stepMin: 6,
      maxBackMin: 60,
    });
  } catch {
    results.radar = null;
  }
  try {
    results.fy4 = await probeNmc('FY4B', {
      base: 'https://image.nmc.cn/product',
      pattern: '{folder}/FY4B/{stamp}.jpg',
      stepMin: 15,
      maxBackMin: 90,
    });
  } catch {
    results.fy4 = null;
  }
  return results;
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
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      if (res.ok) return date;
    } catch {
      /* 继续回退 */
    }
  }
  return null;
}

/**
 * 生成图层列表（供前端选择）
 * @returns {Promise<{ layers: Array, dates: object, generated_at: string }>}
 */
export async function getMapLayers() {
  const dates = gibsDates();
  // 逐个 GIBS 图层探测真实可用日期（红外实时性好，真彩色可能滞后）
  const giibs = await Promise.all(
    GIBS_LAYERS.map(async (l) => {
      const availableDate = await probeGibsDate(l, dates.latest, l.probeMaxBackDays || 15);
      const date = availableDate || dates.previous;
      return {
        ...l,
        date,
        urlTemplate: l.urlTemplate.replace('{date}', date),
        available: !!availableDate,
        availableDates: [dates.previous, dates.latest],
      };
    })
  );
  const nmcProbe = await probeNmcLayers();
  const nmc = nmcLayers().map((l) => {
    const url = l.probe === 'radar' ? nmcProbe.radar : nmcProbe.fy4;
    return {
      id: l.id,
      name: l.name,
      shortName: l.shortName,
      kind: l.kind,
      source: l.source,
      url,
      available: !!url,
      tile: false, // 整图叠加，非瓦片
    };
  });

  return {
    generated_at: new Date().toISOString(),
    dates,
    layers: [...giibs, ...nmc],
  };
}
