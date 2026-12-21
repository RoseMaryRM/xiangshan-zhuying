/**
 * local/engine/geo.js —— 本机离线模式的城市搜索与逆地理
 * 说明：与 server/src/services/geo.js 保持一致；Open-Meteo Geocoding 与 BigDataCloud 均允许跨域直连。
 */
/**
 * geo.js —— 城市搜索（内置常用城市 + Open-Meteo Geocoding）与坐标逆地理
 */
import { config } from '../config.js';

/** 内置常用城市：无网络时也能完成城市选择，同时作为搜索的优先结果 */
export const POPULAR_CITIES = [
  ['北京', '北京市', 39.9042, 116.4074, 'beijing'],
  ['上海', '上海市', 31.2304, 121.4737, 'shanghai'],
  ['广州', '广东省', 23.1291, 113.2644, 'guangzhou'],
  ['深圳', '广东省', 22.5431, 114.0579, 'shenzhen'],
  ['成都', '四川省', 30.5728, 104.0668, 'chengdu'],
  ['杭州', '浙江省', 30.2741, 120.1551, 'hangzhou'],
  ['西安', '陕西省', 34.3416, 108.9398, 'xian'],
  ['重庆', '重庆市', 29.563, 106.5516, 'chongqing'],
  ['南京', '江苏省', 32.0603, 118.7969, 'nanjing'],
  ['武汉', '湖北省', 30.5928, 114.3055, 'wuhan'],
  ['长沙', '湖南省', 28.2282, 112.9388, 'changsha'],
  ['青岛', '山东省', 36.0671, 120.3826, 'qingdao'],
  ['厦门', '福建省', 24.4798, 118.0894, 'xiamen'],
  ['昆明', '云南省', 25.0389, 102.7183, 'kunming'],
  ['哈尔滨', '黑龙江省', 45.8038, 126.535, 'harbin'],
  ['长春', '吉林省', 43.8171, 125.3235, 'changchun'],
  ['沈阳', '辽宁省', 41.8057, 123.4315, 'shenyang'],
  ['大连', '辽宁省', 38.914, 121.6147, 'dalian'],
  ['天津', '天津市', 39.3434, 117.3616, 'tianjin'],
  ['郑州', '河南省', 34.7466, 113.6254, 'zhengzhou'],
  ['济南', '山东省', 36.6512, 117.1201, 'jinan'],
  ['福州', '福建省', 26.0745, 119.2965, 'fuzhou'],
  ['南宁', '广西壮族自治区', 22.817, 108.3665, 'nanning'],
  ['贵阳', '贵州省', 26.647, 106.6302, 'guiyang'],
  ['拉萨', '西藏自治区', 29.65, 91.1, 'lhasa'],
  ['兰州', '甘肃省', 36.0611, 103.8343, 'lanzhou'],
  ['乌鲁木齐', '新疆维吾尔自治区', 43.8256, 87.6168, 'urumqi'],
  ['呼和浩特', '内蒙古自治区', 40.8424, 111.749, 'hohhot'],
  ['西宁', '青海省', 36.6171, 101.7782, 'xining'],
  ['三亚', '海南省', 18.2528, 109.5119, 'sanya'],
  ['桂林', '广西壮族自治区', 25.2736, 110.29, 'guilin'],
  ['丽江', '云南省', 26.8721, 100.2299, 'lijiang'],
  ['香格里拉', '云南省', 27.8297, 99.7065, 'shangrila'],
  ['黄山', '安徽省', 30.133, 118.1655, 'huangshan'],
  ['敦煌', '甘肃省', 40.1421, 94.6619, 'dunhuang'],
  ['喀什', '新疆维吾尔自治区', 39.4677, 75.9938, 'kashi'],
  ['香港', '香港特别行政区', 22.3193, 114.1694, 'hongkong'],
  ['澳门', '澳门特别行政区', 22.1987, 113.5439, 'macau'],
  ['台北', '台湾省', 25.033, 121.5654, 'taipei'],
].map(([name, admin, latitude, longitude, slug]) => ({
  id: `city_${slug}`,
  name,
  admin,
  country: '中国',
  latitude,
  longitude,
  source: 'builtin',
}));

const searchCache = new Map(); // q → { expiresAt, items }
const reverseCache = new Map();
const CACHE_TTL = 24 * 3600 * 1000;

function matches(city, q) {
  const k = q.trim().toLowerCase();
  if (!k) return true;
  return (
    city.name.toLowerCase().includes(k) ||
    city.admin.toLowerCase().includes(k) ||
    city.id.toLowerCase().includes(k)
  );
}

async function fetchJson(url, timeoutMs = 6000) {
  if (config.disableExternal) throw new Error('disabled');
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'ZhuGuang/1.0 (photography weather assistant)' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 城市搜索：内置城市优先，随后合并 Open-Meteo Geocoding 的全球结果
 * @returns {Promise<Array>} [{ id, name, admin, country, latitude, longitude, source }]
 */
export async function searchCities(query) {
  const q = String(query || '').trim();
  const builtin = POPULAR_CITIES.filter((c) => matches(c, q)).slice(0, 10);
  if (!q) return builtin;

  const key = q.toLowerCase();
  const hit = searchCache.get(key);
  let remote = [];
  if (hit && hit.expiresAt > Date.now()) {
    remote = hit.items;
  } else {
    try {
      const url = `${config.geocodingBase}/v1/search?name=${encodeURIComponent(q)}&count=8&language=zh&format=json`;
      const data = await fetchJson(url);
      remote = (data.results || [])
        .filter((r) => r.latitude != null && r.longitude != null)
        .map((r) => ({
          id: `geo_${r.id}`,
          name: r.name,
          admin: r.admin1 || '',
          country: r.country || '',
          latitude: Number(r.latitude),
          longitude: Number(r.longitude),
          timezone: r.timezone || '',
          source: 'open-meteo',
        }));
      searchCache.set(key, { expiresAt: Date.now() + CACHE_TTL, items: remote });
    } catch {
      remote = []; // 离线时只用内置城市
    }
  }

  const seen = new Set();
  const merged = [];
  for (const item of [...builtin, ...remote]) {
    const k = `${item.name}|${Number(item.latitude).toFixed(2)}|${Number(item.longitude).toFixed(2)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(item);
  }
  return merged.slice(0, 10);
}

/** 坐标逆地理：返回最近的城镇 / 城市名（失败时回退为“我的位置”） */
export async function reverseGeocode(lat, lon) {
  const key = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
  const hit = reverseCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;

  const fallback = { name: '我的位置', admin: '', country: '', city: '' };
  try {
    const url = `${config.reverseGeoBase}?latitude=${lat}&longitude=${lon}&localityLanguage=zh`;
    const data = await fetchJson(url, 5000);
    const value = {
      name: data.city || data.locality || data.principalSubdivision || '我的位置',
      city: data.city || '',
      admin: data.principalSubdivision || '',
      country: data.countryName || '',
    };
    reverseCache.set(key, { expiresAt: Date.now() + CACHE_TTL, value });
    return value;
  } catch {
    return fallback;
  }
}
