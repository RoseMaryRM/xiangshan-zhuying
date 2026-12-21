/**
 * local/engine/score.js —— 摄影 / 出行指数模型（纯函数）
 * 说明：与 server/src/services/score.js 保持一致，供本机离线模式使用。
 */
/**
 * score.js —— 摄影 / 出行指数模型（0~100 分，纯函数，便于单元测试与论文建模说明）
 *
 * 输入 h 为“逐小时融合数据”，字段：
 *   cloud, cloudLow, cloudMid, cloudHigh   总云量 / 低云 / 中云 / 高云（%）
 *   precipProb, precip                     降水概率（%）/ 降水量（mm）
 *   visibilityKm, windSpeed, windGust      能见度（km）/ 风速 / 阵风（km/h）
 *   apparentTemp, humidity, uv             体感温度（℃）/ 相对湿度（%）/ 紫外线指数
 *   weatherCode                            WMO 天气代码
 *   sun.altitude, moon.altitude, moon.fraction
 *   lightPhase                             day | golden | blue | twilight | night
 *
 * 五个指数：
 *   photo  综合摄影指数：天气舒适度 + 光线时段加成
 *   stars  星空 / 银河指数：天文黑夜 + 云量（分层加权）+ 能见度 + 月光干扰 + 湿度
 *   glow   朝霞 / 晚霞指数：日出日落前后窗口 + 中高云结构 + 低云遮挡 + 能见度
 *   moon   赏月 / 拍月指数：月亮在地平线上 + 云量 + 月相照度 + 月高度
 *   travel 出行指数：降水、体感温度、阵风、紫外线、能见度、恶劣天气
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v) => Math.round(v);

/** 分数 → 等级（前端按同一阈值显示） */
export function gradeOf(score) {
  if (score >= 85) return { level: 'excellent', text: '极佳' };
  if (score >= 70) return { level: 'good', text: '较佳' };
  if (score >= 55) return { level: 'fair', text: '一般' };
  if (score >= 40) return { level: 'poor', text: '较差' };
  return { level: 'bad', text: '不宜' };
}

/** 综合摄影指数 */
export function photoScore(h) {
  let s = 100;
  s -= Math.max(0, h.cloud - 65) * 1.7; // 阴天压低画面反差
  s -= h.precipProb * 0.85;
  s -= Math.min(25, h.precip * 8);
  if (h.visibilityKm < 12) s -= (12 - h.visibilityKm) * 3;
  if (h.windGust > 28) s -= (h.windGust - 28) * 1.1;
  const t = h.apparentTemp;
  if (t < 5) s -= (5 - t) * 2.0;
  else if (t > 30) s -= (t - 30) * 2.0;
  if (h.humidity >= 95) s -= (h.humidity - 95) * 2;
  // 光线时段加成：黄金时刻 / 蓝调时刻是出片黄金期，天文黑夜适合星空题材
  if (h.lightPhase === 'golden') s += 8;
  else if (h.lightPhase === 'blue') s += 5;
  else if (h.lightPhase === 'night') s += 4;
  return round(clamp(s, 0, 100));
}

/** 星空 / 银河指数（仅在天文薄暮与黑夜有意义） */
export function starsScore(h) {
  const alt = h.sun.altitude;
  if (alt > -6) return 0; // 太阳未落到 -6° 以下，天还没黑
  const darkness = clamp((-alt - 6) / 10, 0, 1); // -6° → 0，-16° → 1
  const effCloud = 0.5 * h.cloudLow + 0.3 * h.cloudMid + 0.2 * h.cloudHigh;
  const clarity = clamp(1 - effCloud / 100, 0, 1);
  const visFactor = clamp(h.visibilityKm / 22, 0.25, 1);
  const moonUp = Math.max(0, Math.sin((h.moon.altitude * Math.PI) / 180));
  const moonPenalty = clamp(h.moon.fraction * (0.3 + 0.7 * moonUp), 0, 1);
  const moonFactor = 1 - 0.72 * moonPenalty; // 满月高悬时天光被明显压暗
  let s = 100 * Math.pow(clarity, 1.55) * visFactor * moonFactor;
  s *= 0.5 + 0.5 * darkness;
  s -= h.precipProb * 0.5;
  if (h.humidity >= 92) s -= (h.humidity - 92) * 1.2; // 高湿易结露、起雾
  return round(clamp(s, 0, 100));
}

/** 朝霞 / 晚霞指数（只在太阳高度 -6°~12° 的时段有意义） */
export function glowScore(h) {
  const alt = h.sun.altitude;
  if (alt < -6 || alt > 12) return 0;
  const midIdeal = 100 - Math.abs(h.cloudMid - 50) * 2.0; // 中云 30~70% 最佳
  const highIdeal = 100 - Math.abs(h.cloudHigh - 45) * 1.8; // 高云提供烧云素材
  let s = 30 + 0.34 * Math.max(0, midIdeal) + 0.24 * Math.max(0, highIdeal);
  s -= Math.max(0, h.cloudLow - 35) * 1.9; // 低云遮挡地平线光线
  s -= Math.max(0, h.cloud - 92) * 2.5; // 接近全阴
  s -= h.precipProb * 0.55;
  s *= clamp(h.visibilityKm / 18, 0.45, 1);
  return round(clamp(s, 0, 100));
}

/** 赏月 / 拍月指数 */
export function moonScore(h) {
  const alt = h.moon.altitude;
  if (alt < -2) return 0; // 月亮在地平线以下
  const effCloud = 0.45 * h.cloudLow + 0.3 * h.cloudMid + 0.25 * h.cloudHigh;
  const clarity = clamp(1 - effCloud / 100, 0, 1);
  const altFactor = 0.68 + 0.32 * clamp(alt / 25, 0, 1);
  const visFactor = clamp(h.visibilityKm / 18, 0.35, 1);
  const phaseFactor = 0.45 + 0.55 * h.moon.fraction; // 满月最佳，新月不具观赏性
  let s = 100 * Math.pow(clarity, 1.35) * altFactor * visFactor * phaseFactor;
  s -= h.precipProb * 0.5;
  return round(clamp(s, 0, 100));
}

/** 出行指数 */
export function travelScore(h) {
  let s = 100;
  s -= h.precipProb * 1.05;
  s -= Math.min(30, h.precip * 12);
  const t = h.apparentTemp;
  if (t < 12) s -= (12 - t) * 2.2;
  else if (t > 28) s -= (t - 28) * 2.2;
  if (h.windGust > 30) s -= (h.windGust - 30) * 1.4;
  if (h.uv >= 8) s -= (h.uv - 7) * 3.5;
  if (h.visibilityKm < 8) s -= (8 - h.visibilityKm) * 4;
  if ([95, 96, 99, 65, 67, 75, 82].includes(h.weatherCode)) s -= 12;
  return round(clamp(s, 0, 100));
}

/** 一次性计算五个指数 */
export function computeHourScores(h) {
  return {
    photo: photoScore(h),
    stars: starsScore(h),
    glow: glowScore(h),
    moon: moonScore(h),
    travel: travelScore(h),
  };
}
