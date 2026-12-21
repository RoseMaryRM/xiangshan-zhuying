<template>
  <view class="page">
    <!-- 顶部定位栏 -->
    <view class="topbar">
      <view class="loc" @tap="goCity">
        <AppIcon name="pin" :size="18" />
        <text class="loc-name">{{ store.city.name }}</text>
        <AppIcon name="chevron-right" :size="16" class="loc-arrow" />
      </view>
      <view class="top-actions">
        <view class="icon-btn" @tap="theme.toggle()">
          <AppIcon :name="theme.isDark ? 'sun' : 'moon'" :size="18" />
        </view>
        <view class="loc-btn" @tap="locate">
          <AppIcon name="crosshair" :size="15" />
          <text class="loc-btn-text">定位</text>
        </view>
      </view>
    </view>

    <!-- 加载态 -->
    <view v-if="store.loading && !store.weather" class="loading">
      <text>正在加载天气…</text>
    </view>

    <!-- 错误态 -->
    <view v-else-if="store.error && !store.weather" class="error">
      <text class="error-text">{{ store.error }}</text>
      <!-- 本机离线模式：天气直连 Open-Meteo，失败通常是手机网络问题；远程模式才提示去服务器设置 -->
      <text v-if="isLocal" class="error-tip">本机离线模式：请检查手机网络后重试</text>
      <text v-else-if="showServerTip" class="error-tip" @tap="goServerSetting">未配置服务器地址？点此前往「我的 → 服务器设置」</text>
      <button class="retry" @tap="load">重试</button>
    </view>

    <block v-else-if="store.weather">
      <!-- 当前天气卡片 -->
      <view class="cur-card">
        <view class="cur-top">
          <view class="cur-temp">{{ Math.round(cur.temperature) }}<text class="unit">°</text></view>
          <view class="cur-right">
            <AppIcon :name="weatherIcon(cur.weatherIcon)" :size="56" :stroke-width="1.3" />
            <text class="cur-text">{{ cur.weatherText }}</text>
          </view>
        </view>
        <view class="cur-meta">
          <text>体感 {{ Math.round(cur.apparentTemp) }}°</text>
          <text class="dot">/</text>
          <text>湿度 {{ cur.humidity }}%</text>
          <text class="dot">/</text>
          <text>{{ cur.windDirText }} {{ Math.round(cur.windSpeed) }} km/h</text>
        </view>
        <view class="cur-cloud">
          <view class="cloud-item">
            <text class="cloud-label">总云量</text>
            <text class="cloud-val">{{ cur.cloud }}%</text>
          </view>
          <view class="cloud-item">
            <text class="cloud-label">低云</text>
            <text class="cloud-val">{{ cur.cloudLow }}%</text>
          </view>
          <view class="cloud-item">
            <text class="cloud-label">中云</text>
            <text class="cloud-val">{{ cur.cloudMid }}%</text>
          </view>
          <view class="cloud-item">
            <text class="cloud-label">高云</text>
            <text class="cloud-val">{{ cur.cloudHigh }}%</text>
          </view>
        </view>
      </view>

      <!-- 月相卡片 -->
      <view class="moon-card" @tap="goMoon">
        <view class="icon-tile moon-tile">
          <AppIcon :name="moonIcon(today.moon.phaseKey)" :size="26" />
        </view>
        <view class="moon-info">
          <text class="moon-name">{{ today.moon.phaseName }}</text>
          <text class="moon-sub">月龄 {{ today.moon.ageDays }} 天 / 照度 {{ Math.round(today.moon.fraction * 100) }}%</text>
          <text class="moon-sub">月升 {{ hhmm(today.moon.moonrise) }} / 月落 {{ hhmm(today.moon.moonset) }}</text>
        </view>
        <AppIcon name="chevron-right" :size="16" class="chevron" />
      </view>

      <!-- 五大指数 -->
      <view class="section-head">
        <text class="section-title">拍摄 / 出行指数</text>
        <text class="section-more" @tap="goDetail">查看详情</text>
        <AppIcon name="chevron-right" :size="13" class="section-more-icon" />
      </view>
      <view class="score-grid">
        <view v-for="s in scoreList" :key="s.key" class="score-item">
          <view class="score-icon">
            <AppIcon :name="s.icon" :size="22" />
          </view>
          <text class="score-name">{{ s.name }}</text>
          <text class="score-val" :style="{ color: gradeColor(s.value) }">{{ s.value }}</text>
          <text class="score-grade" :style="{ color: gradeColor(s.value) }">{{ gradeText(s.value) }}</text>
        </view>
      </view>

      <!-- 今日建议 -->
      <view class="advice-card" v-if="today.advice && today.advice.length">
        <view class="section-title">今日建议</view>
        <view v-for="(a, i) in today.advice" :key="i" class="advice-item">
          <view class="advice-dot" />
          <text class="advice-text">{{ a }}</text>
        </view>
      </view>

      <!-- 逐小时 -->
      <view class="section-title">未来 24 小时</view>
      <scroll-view scroll-x class="hourly-scroll" :show-scrollbar="false">
        <view class="hourly-row">
          <view v-for="(h, i) in hourly24" :key="i" class="hour-item">
            <view class="hour-time">
              <AppIcon :name="h.isDay ? 'sun' : 'moon'" :size="11" :stroke-width="1.4" />
              <text>{{ h.hour }}时</text>
            </view>
            <AppIcon :name="weatherIcon(h.weatherIcon)" :size="22" class="hour-icon" />
            <text class="hour-temp">{{ Math.round(h.temperature) }}°</text>
            <text class="hour-cloud">云 {{ h.cloud }}%</text>
          </view>
        </view>
      </scroll-view>

      <!-- 7 天预报 -->
      <view class="section-title">7 天预报</view>
      <view class="daily-list">
        <view v-for="(d, i) in store.daily" :key="i" class="daily-item">
          <text class="daily-date">{{ d.isToday ? '今天' : weekday(d.date) }}</text>
          <AppIcon :name="weatherIcon(d.weatherIcon)" :size="20" class="daily-icon" />
          <text class="daily-text">{{ d.weatherText }}</text>
          <view class="daily-temp">
            <text class="temp-max">{{ Math.round(d.tempMax) }}°</text>
            <text class="temp-min">/ {{ Math.round(d.tempMin) }}°</text>
          </view>
          <AppIcon :name="moonIcon(d.moon.phaseKey)" :size="15" class="daily-moon" />
        </view>
      </view>
    </block>

    <AppTabbar active="index" />
  </view>
</template>

<script setup>
/**
 * pages/index/index.vue —— 首页（天气 + 拍摄指数）
 * 思路：
 *  - 数据全部来自 Pinia 的 weather store：onShow/onMounted 时按当前城市拉取，
 *    下拉刷新强制跳过服务端缓存（refresh=1）；
 *  - 页面只做展示：当前天气 → 云量三层 → 月相卡片 → 五大指数 → 今日建议 → 逐小时 → 逐日；
 *  - 定位按钮先走 uni.getLocation，再逆地理编码换成城市名并写回 store；
 *  - 错误态在 App / 壳端若尚未配置后端地址，额外给出「去服务器设置」的直达提示。
 */
import { computed, onMounted } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import AppTabbar from '../../components/AppTabbar.vue'
import { useWeatherStore } from '../../stores/weather'
import { useThemeStore, applyPageChrome } from '../../stores/theme'
import { SCORE_META, GRADE_TEXT, GRADE_COLOR, isLocalMode } from '../../utils/config'
import { weatherIconName, moonIconName } from '../../utils/icons'
import { isApp } from '../../utils/platform'
import { reverseGeocode } from '../../api/geo'

const store = useWeatherStore()
const theme = useThemeStore()

const cur = computed(() => store.current || {})
const today = computed(() => store.today || { moon: {}, sun: {} })
const hourly24 = computed(() => store.hourly.slice(0, 24))
// 本机离线模式（APK 未配置服务器）：天气/月相全部在手机本地计算，不依赖后端
const isLocal = isLocalMode()
// 远程模式（App / WebView 壳已填写服务器地址）：请求失败时提示去「我的 → 服务器设置」检查地址
const showServerTip = isApp && !isLocal

const scoreList = computed(() => {
  const t = today.value
  const sc = t.scores || {}
  return Object.entries(SCORE_META).map(([key, m]) => ({
    ...m,
    value: sc[key] ?? 0,
  }))
})

function gradeText(v) {
  return GRADE_TEXT[gradeOf(v)]
}
function gradeColor(v) {
  return GRADE_COLOR[gradeOf(v)]
}
function gradeOf(v) {
  if (v >= 85) return 'excellent'
  if (v >= 70) return 'good'
  if (v >= 55) return 'fair'
  if (v >= 40) return 'poor'
  return 'bad'
}
function moonIcon(key) {
  return moonIconName(key)
}
function weatherIcon(code) {
  return weatherIconName(code)
}
function hhmm(iso) {
  return iso ? iso.slice(11, 16) : '—'
}
function weekday(date) {
  const d = new Date(date + 'T00:00:00')
  return ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
}

async function load() {
  await store.loadWeather()
}

async function locate() {
  uni.getLocation({
    type: 'gcj02',
    success: async (res) => {
      try {
        const { place } = await reverseGeocode(res.latitude, res.longitude)
        store.setCity({
          name: place?.name || '当前位置',
          admin: place?.admin || '',
          latitude: res.latitude,
          longitude: res.longitude,
        })
        await store.loadWeather()
      } catch {
        uni.showToast({ title: '定位失败', icon: 'none' })
      }
    },
    fail: () => {
      uni.showToast({ title: '无法获取定位', icon: 'none' })
    },
  })
}

function goCity() {
  uni.navigateTo({ url: '/pages/city/city' })
}
function goDetail() {
  uni.navigateTo({ url: '/pages/detail/detail' })
}
function goMoon() {
  uni.switchTab({ url: '/pages/moon/moon' })
}
function goServerSetting() {
  uni.switchTab({ url: '/pages/mine/mine' })
}

onShow(() => applyPageChrome())
onMounted(load)
onPullDownRefresh(async () => {
  await store.loadWeather({ refresh: 1 })
  uni.stopPullDownRefresh()
})
</script>

<style lang="scss" scoped>
.page {
  padding: 0 24rpx 40rpx;
  padding-top: calc(var(--status-bar-height) + 20rpx);
  padding-bottom: calc(170rpx + env(safe-area-inset-bottom));
}

/* ============ 顶部栏 ============ */
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 8rpx 20rpx;
}
.loc {
  display: flex;
  align-items: center;
  color: var(--zs-text-1);
  cursor: pointer;
}
.loc-name {
  font-size: 36rpx;
  font-weight: 600;
  margin-left: 10rpx;
  color: var(--zs-text-1);
}
.loc-arrow {
  margin-left: 6rpx;
  color: var(--zs-text-3);
}
.top-actions {
  display: flex;
  align-items: center;
  gap: 16rpx;
}
.icon-btn {
  width: 60rpx;
  height: 60rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 12rpx;
  background: var(--zs-card);
  color: var(--zs-text-2);
  cursor: pointer;
}
.loc-btn {
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 12rpx;
  padding: 10rpx 22rpx;
  color: var(--zs-primary);
  cursor: pointer;
}
.loc-btn-text {
  font-size: 24rpx;
  color: var(--zs-primary);
  letter-spacing: 0.06em;
}

.loading,
.error {
  padding: 120rpx 0;
  text-align: center;
  color: var(--zs-text-3);
}
.error-text {
  display: block;
  margin-bottom: 24rpx;
  color: var(--zs-text-2);
}
.error-tip {
  display: block;
  margin-bottom: 28rpx;
  font-size: 24rpx;
  color: var(--zs-primary);
  text-decoration: underline;
}
.retry {
  width: 200rpx;
  background: var(--zs-primary);
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

/* ============ 当前天气 ============ */
.cur-card {
  background: linear-gradient(140deg, #2f6fed 0%, #1e8fe0 52%, #16b8a6 100%);
  border-radius: 20rpx;
  padding: 40rpx 36rpx;
  color: #fff;
  position: relative;
  overflow: hidden;
}
html.dark .cur-card {
  background: linear-gradient(140deg, #1b3a8f 0%, #155586 52%, #0e6b66 100%);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
.cur-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}
.cur-temp {
  font-size: 120rpx;
  font-weight: 200;
  line-height: 1;
  letter-spacing: -0.02em;
}
.unit {
  font-size: 56rpx;
}
.cur-right {
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #fff;
}
.cur-text {
  font-size: 30rpx;
  margin-top: 10rpx;
}
.cur-meta {
  margin-top: 24rpx;
  font-size: 24rpx;
  opacity: 0.92;
  letter-spacing: 0.02em;
}
.dot {
  margin: 0 12rpx;
  opacity: 0.55;
}
.cur-cloud {
  display: flex;
  margin-top: 28rpx;
  padding-top: 24rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.22);
}
.cloud-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.cloud-label {
  font-size: 22rpx;
  opacity: 0.75;
}
.cloud-val {
  font-size: 30rpx;
  font-weight: 600;
  margin-top: 4rpx;
}

/* ============ 图标容器（机能方形标签） ============ */
.icon-tile {
  width: 84rpx;
  height: 84rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-icon-bg);
  border: 1rpx solid var(--zs-line);
  border-radius: 12rpx;
  color: var(--zs-text-2);
  flex-shrink: 0;
}
.moon-tile {
  margin-right: 24rpx;
}

/* ============ 月相卡片 ============ */
.moon-card {
  display: flex;
  align-items: center;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 20rpx;
  padding: 28rpx;
  margin-top: 24rpx;
  cursor: pointer;
}
.moon-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.moon-name {
  font-size: 32rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.moon-sub {
  font-size: 24rpx;
  color: var(--zs-text-3);
  margin-top: 6rpx;
}
.chevron {
  color: var(--zs-text-3);
}

/* ============ 分区标题 ============ */
.section-title {
  font-size: 30rpx;
  font-weight: 600;
  margin: 32rpx 8rpx 20rpx;
  color: var(--zs-text-1);
  letter-spacing: 0.02em;
}
.section-head {
  display: flex;
  align-items: center;
  margin: 32rpx 8rpx 20rpx;
}
.section-head .section-title {
  flex: 1;
  margin: 0;
}
.section-more {
  font-size: 24rpx;
  color: var(--zs-primary);
}
.section-more-icon {
  color: var(--zs-primary);
  margin-left: 2rpx;
}

/* ============ 五大指数 ============ */
.score-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
}
.score-item {
  width: calc((100% - 40rpx) / 3);
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 26rpx 0 22rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.score-icon {
  width: 60rpx;
  height: 60rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--zs-icon-bg);
  border: 1rpx solid var(--zs-line);
  border-radius: 12rpx;
  color: var(--zs-text-2);
}
.score-name {
  font-size: 24rpx;
  color: var(--zs-text-2);
  margin-top: 12rpx;
}
.score-val {
  font-size: 48rpx;
  font-weight: 700;
  margin-top: 4rpx;
  line-height: 1.2;
}
.score-grade {
  font-size: 22rpx;
}

/* ============ 今日建议 ============ */
.advice-card {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 8rpx 24rpx 20rpx;
  margin-top: 24rpx;
}
.advice-card .section-title {
  margin: 16rpx 0 12rpx;
}
.advice-item {
  display: flex;
  align-items: flex-start;
  margin-bottom: 12rpx;
}
.advice-dot {
  width: 8rpx;
  height: 8rpx;
  margin-top: 14rpx;
  margin-right: 14rpx;
  background: var(--zs-accent);
  flex-shrink: 0;
}
.advice-text {
  flex: 1;
  font-size: 26rpx;
  color: var(--zs-text-2);
}

/* ============ 逐小时 ============ */
.hourly-scroll {
  white-space: nowrap;
  width: 100%;
}
.hourly-row {
  display: inline-flex;
  gap: 12rpx;
  padding-bottom: 8rpx;
}
.hour-item {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 14rpx;
  padding: 20rpx 14rpx;
  min-width: 116rpx;
}
.hour-time {
  display: flex;
  align-items: center;
  gap: 4rpx;
  font-size: 22rpx;
  color: var(--zs-text-3);
}
.hour-icon {
  margin: 12rpx 0 10rpx;
  color: var(--zs-text-1);
}
.hour-temp {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.hour-cloud {
  font-size: 20rpx;
  color: var(--zs-text-3);
}

/* ============ 7 天预报 ============ */
.daily-list {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 4rpx 24rpx;
}
.daily-item {
  display: flex;
  align-items: center;
  padding: 22rpx 0;
  border-bottom: 1rpx solid var(--zs-line);
}
.daily-item:last-child {
  border-bottom: none;
}
.daily-date {
  width: 96rpx;
  font-size: 26rpx;
  color: var(--zs-text-2);
}
.daily-icon {
  width: 60rpx;
  color: var(--zs-text-1);
}
.daily-text {
  flex: 1;
  font-size: 26rpx;
  color: var(--zs-text-2);
}
.daily-temp {
  display: flex;
  align-items: baseline;
  width: 150rpx;
  justify-content: flex-end;
}
.temp-max {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.temp-min {
  font-size: 24rpx;
  color: var(--zs-text-3);
}
.daily-moon {
  margin-left: 18rpx;
  color: var(--zs-text-2);
}
</style>
