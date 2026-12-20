/**
 * lightPollution.js —— 光污染 / 暗夜等级服务
 *
 * 数据源：
 *  - 地图可视化：NASA GIBS 夜间灯光瓦片（VIIRS Black Marble / Night Lights），
 *    全球公开、无 API Key、支持 CORS，复用云图模块的 GIBS 瓦片代理与磁盘缓存。
 *  - 等级估算：基于「距最近大城市距离」的光害退化模型（结果稳定、符合直觉）。
 *    说明：卫星夜间灯光存在沙漠气辉等背景噪底，不适合直接反演精确 SQM，
 *    故等级估算以距离模型为准，卫星瓦片仅用于前端地图可视化。
 *
 * 分级体系（参考天文通 darkmap.cn / 国际通行标准）：
 *  1. 波特尔暗空分类（Bortle Scale 1–9）：夜空质量刻度，SQM 估算值近似映射。
 *  2. SQM 天空亮度（Sky Quality Meter，单位 mag/arcsec²）：数值越大越暗。
 *  3. 中国暗夜环境等级（1–5 级）：国内标准，便于中文用户直观判断。
 *
 * 合规说明：仅提供「夜间灯光 / 光污染」栅格叠加与数值估算，不提供行政区划底图；
 * 底图由前端采用合规地图厂商提供（见 docs 地图合规章节）。
 */

// ---------------------------------------------------------------- GIBS 夜间灯光图层定义

/**
 * 可选的夜间灯光图层（复用 GIBS 瓦片模板，走 /api/map/tile 代理缓存）
 * 变量：{z}/{y}/{x}；Level8 分辨率适合中国区（约 600m/像素）。
 */
export const LIGHT_LAYERS = [
  {
    id: 'viirs_blackmarble',
    name: '夜间灯光（Black Marble）',
    shortName: 'Black Marble',
    kind: 'nightlights',
    source: 'NASA GIBS',
    urlTemplate:
      '/api/map/tile?layer=viirs_blackmarble&date=default&z={z}&x={x}&y={y}',
    maxZoom: 8,
    legend: 'NASA Black Marble（VIIRS）夜间灯光，亮处=城市/人工光源',
  },
  {
    id: 'viirs_nightlights',
    name: '夜间灯光（VIIRS）',
    shortName: 'VIIRS',
    kind: 'nightlights',
    source: 'NASA GIBS',
    urlTemplate:
      '/api/map/tile?layer=viirs_nightlights&date=default&z={z}&x={x}&y={y}',
    maxZoom: 8,
    legend: 'NASA VIIRS Night Lights 夜间灯光辐射亮度',
  },
];

// ---------------------------------------------------------------- 分级常量

/**
 * 波特尔等级（Bortle 1–9）与 SQM 上界对照
 * 阈值取自天文通 darkmap.cn 公开速查表（mag/arcsec²，越大越暗）：
 *   B1 ≥ 22.00  B2 21.89–21.99  B3 21.69–21.89  B4 20.49–21.69  B5 19.50–20.49
 *   B6 18.94–19.50  B7 18.38–18.94  B8 17.80–18.38  B9 < 17.80
 */
const BORTLE_META = [
  { level: 1, name: '极佳暗空', color: '#000000', sqmMin: 22.0, sqmMax: 99, nlm: '≥ 22.00', desc: '银河结构极度锐利，可投下影子，适合极限深空观测' },
  { level: 2, name: '典型真正暗空', color: '#1a1a2e', sqmMin: 21.89, sqmMax: 21.99, nlm: '21.89–21.99', desc: '银河尘埃带层次分明，M31/M33 肉眼可见' },
  { level: 3, name: '乡村暗空', color: '#2b3a67', sqmMin: 21.69, sqmMax: 21.89, nlm: '21.69–21.89', desc: '天顶银河细节丰富，高质量星野摄影性价比区间' },
  { level: 4, name: '乡村/郊区过渡', color: '#4a7a5c', sqmMin: 20.49, sqmMax: 21.69, nlm: '20.49–21.69', desc: '可见银河主干，城市周边 1–2 小时车程常见观星点' },
  { level: 5, name: '郊区天空', color: '#8aa84a', sqmMin: 19.5, sqmMax: 20.49, nlm: '19.50–20.49', desc: '银河暗淡洗白，适合星轨、行星与窄带深空摄影' },
  { level: 6, name: '明亮郊区', color: '#d9a441', sqmMin: 18.94, sqmMax: 19.5, nlm: '18.94–19.50', desc: '仅天顶隐约可见银河，适合月面/行星观测' },
  { level: 7, name: '城市边缘过渡', color: '#d97a41', sqmMin: 18.38, sqmMax: 18.94, nlm: '18.38–18.94', desc: '肉眼不可见银河，适合星座认星与月球/大行星' },
  { level: 8, name: '城市天空', color: '#c23b4d', sqmMin: 17.8, sqmMax: 18.38, nlm: '17.80–18.38', desc: '只能看到最亮恒星，适合阳台望远镜' },
  { level: 9, name: '市中心天空', color: '#e8e0f0', sqmMin: -99, sqmMax: 17.8, nlm: '< 17.80', desc: '夜空明亮泛白，多数星座难以辨认' },
];

/**
 * 中国暗夜环境等级（1–5 级），阈值取自天文通 darkmap.cn：
 *   1 级 ≥ 21.3  2 级 21.0–21.3  3 级 20.6–21.0  4 级 20.2–20.6  5 级 < 20.2
 */
const CN_LEVEL_META = [
  { level: 1, name: '优秀', sqmMin: 21.3, sqmMax: 99, desc: '几乎无光污染，适合专业天文观测与深空摄影' },
  { level: 2, name: '良好', sqmMin: 21.0, sqmMax: 21.3, desc: '轻微光污染，适合大多数业余观测与星野拍摄' },
  { level: 3, name: '一般', sqmMin: 20.6, sqmMax: 21.0, desc: '中等光污染，较暗深空天体受影响' },
  { level: 4, name: '较差', sqmMin: 20.2, sqmMax: 20.6, desc: '明显光污染，银河难以辨认' },
  { level: 5, name: '严重', sqmMin: -99, sqmMax: 20.2, desc: '严重城市光污染，不适合肉眼观星' },
];

// ---------------------------------------------------------------- 距离模型

/**
 * 中国主要城市（用于「距最近城市距离」光害退化模型）
 */
const MAJOR_CITIES = [
  ['北京', 39.9042, 116.4074], ['上海', 31.2304, 121.4737], ['广州', 23.1291, 113.2644],
  ['深圳', 22.5431, 114.0579], ['成都', 30.5728, 104.0668], ['重庆', 29.563, 106.5516],
  ['武汉', 30.5928, 114.3055], ['西安', 34.3416, 108.9398], ['杭州', 30.2741, 120.1551],
  ['南京', 32.0603, 118.7969], ['天津', 39.3434, 117.3616], ['长沙', 28.2282, 112.9388],
  ['郑州', 34.7466, 113.6254], ['沈阳', 41.8057, 123.4315], ['青岛', 36.0671, 120.3826],
  ['哈尔滨', 45.8038, 126.535], ['长春', 43.8171, 125.3235], ['大连', 38.914, 121.6147],
  ['济南', 36.6512, 117.1201], ['福州', 26.0745, 119.2965], ['昆明', 25.0389, 102.7183],
  ['贵阳', 26.647, 106.6302], ['南宁', 22.817, 108.3665], ['兰州', 36.0611, 103.8343],
  ['乌鲁木齐', 43.8256, 87.6168], ['呼和浩特', 40.8424, 111.749], ['西宁', 36.6171, 101.7782],
  ['拉萨', 29.65, 91.1], ['银川', 38.4872, 106.2309], ['海口', 20.0442, 110.1999],
  ['石家庄', 38.0428, 114.5149], ['太原', 37.8706, 112.5489], ['合肥', 31.8206, 117.2272],
  ['南昌', 28.682, 115.8579], ['香港', 22.3193, 114.1694], ['台北', 25.033, 121.5654],
];

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** 查找最近的大城市 */
function nearestCity(lat, lon) {
  let best = null;
  for (const c of MAJOR_CITIES) {
    const d = haversineKm(lat, lon, c[1], c[2]);
    if (!best || d < best.dist) best = { name: c[0], dist: d };
  }
  return best;
}

/** 距离模型：距最近大城市越近光害越强，返回估算 SQM */
function estimateSqmFromDistance(lat, lon) {
  const nearest = nearestCity(lat, lon);
  const minDist = nearest ? nearest.dist : 500;
  if (minDist >= 250) return 21.8;
  if (minDist >= 150) return 21.3;
  if (minDist >= 100) return 20.8;
  if (minDist >= 70) return 20.4;
  if (minDist >= 45) return 19.8;
  if (minDist >= 25) return 19.2;
  if (minDist >= 12) return 18.5;
  if (minDist >= 5) return 17.9;
  return 17.3;
}

// ---------------------------------------------------------------- 分类

/**
 * 由 SQM 值返回完整的等级信息（Bortle + 中国暗夜等级）
 */
export function classify(sqm) {
  const bortle = BORTLE_META.find((b) => sqm >= b.sqmMin && sqm < b.sqmMax) || BORTLE_META[8];
  const cn = CN_LEVEL_META.find((c) => sqm >= c.sqmMin && sqm < c.sqmMax) || CN_LEVEL_META[4];
  return { sqm: Math.round(sqm * 100) / 100, bortle, cn };
}

// ---------------------------------------------------------------- 瓦片坐标工具

/** 经纬度 → Web Mercator 瓦片坐标（与前端/云图模块一致） */
export function lonLatToTile(lon, lat, z) {
  const n = Math.pow(2, z);
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x: Math.floor(x), y: Math.floor(y) };
}

// ---------------------------------------------------------------- 对外

/**
 * 计算某经纬度的光污染等级信息
 * @param {number} lat 纬度（-90~90）
 * @param {number} lon 经度（-180~180）
 * @returns {Promise<Object>} { latitude, longitude, sqm, bortle:{...}, cn:{...}, source, nearestCity }
 */
export async function getLightPollutionAt(lat, lon) {
  const sqm = estimateSqmFromDistance(lat, lon);
  const nearest = nearestCity(lat, lon);
  return {
    latitude: lat,
    longitude: lon,
    ...classify(sqm),
    source: 'model',
    nearestCity: nearest ? { name: nearest.name, distanceKm: Math.round(nearest.dist) } : null,
  };
}
