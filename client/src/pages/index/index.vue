<template>
  <view class="page">
    <!-- 顶部定位栏 -->
    <view class="topbar">
      <view class="loc" @tap="goCity">
        <text class="loc-icon">📍</text>
        <text class="loc-name">{{ store.city.name }}</text>
        <text class="loc-arrow">›</text>
      </view>
      <view class="loc-btn" @tap="locate">
        <text class="loc-btn-text">定位</text>
      </view>
    </view>

    <!-- 加载态 -->
    <view v-if="store.loading && !store.weather" class="loading">
      <text>正在加载天气…</text>
    </view>

    <!-- 错误态 -->
    <view v-else-if="store.error && !store.weather" class="error">
      <text class="error-text">{{ store.error }}</text>
      <button class="retry" @tap="load">重试</button>
    </view>

    <block v-else-if="store.weather">
      <!-- 当前天气卡片 -->
      <view class="cur-card">
        <view class="cur-top">
          <view class="cur-temp">{{ Math.round(cur.temperature) }}<text class="unit">°</text></view>
          <view class="cur-right">
            <text class="cur-icon">{{ weatherIcon(cur.weatherIcon) }}</text>
            <text class="cur-text">{{ cur.weatherText }}</text>
          </view>
        </view>
        <view class="cur-meta">
          <text>体感 {{ Math.round(cur.apparentTemp) }}°</text>
          <text class="dot">·</text>
          <text>湿度 {{ cur.humidity }}%</text>
          <text class="dot">·</text>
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
        <text class="moon-emoji">{{ moonEmoji(today.moon.phaseKey) }}</text>
        <view class="moon-info">
          <text class="moon-name">{{ today.moon.phaseName }}</text>
          <text class="moon-sub">月龄 {{ today.moon.ageDays }} 天 · 照度 {{ Math.round(today.moon.fraction * 100) }}%</text>
          <text class="moon-sub">月升 {{ hhmm(today.moon.moonrise) }} · 月落 {{ hhmm(today.moon.moonset) }}</text>
        </view>
        <text class="arrow">›</text>
      </view>

      <!-- 五大指数 -->
      <view class="section-head">
        <text class="section-title">拍摄 · 出行指数</text>
        <text class="section-more" @tap="goDetail">查看详情 ›</text>
      </view>
      <view class="score-grid">
        <view v-for="s in scoreList" :key="s.key" class="score-item">
          <text class="score-icon">{{ s.icon }}</text>
          <text class="score-name">{{ s.name }}</text>
          <text class="score-val" :style="{ color: gradeColor(s.value) }">{{ s.value }}</text>
          <text class="score-grade" :style="{ color: gradeColor(s.value) }">{{ gradeText(s.value) }}</text>
        </view>
      </view>

      <!-- 今日建议 -->
      <view class="advice-card" v-if="today.advice && today.advice.length">
        <view class="section-title">今日建议</view>
        <view v-for="(a, i) in today.advice" :key="i" class="advice-item">
          <text class="advice-dot">•</text>
          <text class="advice-text">{{ a }}</text>
        </view>
      </view>

      <!-- 逐小时 -->
      <view class="section-title">未来 24 小时</view>
      <scroll-view scroll-x class="hourly-scroll" :show-scrollbar="false">
        <view class="hourly-row">
          <view v-for="(h, i) in hourly24" :key="i" class="hour-item">
            <text class="hour-time">{{ h.isDay ? '☀' : '☾' }} {{ h.hour }}时</text>
            <text class="hour-icon">{{ weatherIcon(h.weatherIcon) }}</text>
            <text class="hour-temp">{{ Math.round(h.temperature) }}°</text>
            <text class="hour-cloud">云{{ h.cloud }}%</text>
          </view>
        </view>
      </scroll-view>

      <!-- 7 天预报 -->
      <view class="section-title">7 天预报</view>
      <view class="daily-list">
        <view v-for="(d, i) in store.daily" :key="i" class="daily-item">
          <text class="daily-date">{{ d.isToday ? '今天' : weekday(d.date) }}</text>
          <text class="daily-icon">{{ weatherIcon(d.weatherIcon) }}</text>
          <text class="daily-text">{{ d.weatherText }}</text>
          <view class="daily-temp">
            <text class="temp-max">{{ Math.round(d.tempMax) }}°</text>
            <text class="temp-min">/ {{ Math.round(d.tempMin) }}°</text>
          </view>
          <text class="daily-moon">{{ moonEmoji(d.moon.phaseKey) }}</text>
        </view>
      </view>
    </block>
  </view>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { onPullDownRefresh } from '@dcloudio/uni-app'
import { useWeatherStore } from '../../stores/weather'
import { SCORE_META, GRADE_TEXT, GRADE_COLOR, MOON_EMOJI } from '../../utils/config'
import { reverseGeocode } from '../../api/geo'

const store = useWeatherStore()

const cur = computed(() => store.current || {})
const today = computed(() => store.today || { moon: {}, sun: {} })
const hourly24 = computed(() => store.hourly.slice(0, 24))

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
function moonEmoji(key) {
  return MOON_EMOJI[key] || '🌙'
}
// 后端返回英文图标键（clear/overcast/rain…），映射为 emoji
const ICON_EMOJI = {
  clear: '☀️',
  'mainly-clear': '🌤️',
  'partly-cloudy': '⛅',
  overcast: '☁️',
  fog: '🌫️',
  drizzle: '🌦️',
  rain: '🌧️',
  snow: '🌨️',
  thunder: '⛈️',
  unknown: '🌡️',
}
function weatherIcon(code) {
  return ICON_EMOJI[code] || '🌤️'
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
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 8rpx 20rpx;
}
.loc {
  display: flex;
  align-items: center;
}
.loc-icon {
  font-size: 32rpx;
  margin-right: 8rpx;
}
.loc-name {
  font-size: 36rpx;
  font-weight: 600;
}
.loc-arrow {
  margin-left: 4rpx;
  color: #8a8f99;
  font-size: 32rpx;
}
.loc-btn {
  background: #fff;
  border: 1rpx solid #eceef1;
  border-radius: 32rpx;
  padding: 8rpx 28rpx;
}
.loc-btn-text {
  font-size: 26rpx;
  color: #2f6fed;
}

.loading,
.error {
  padding: 120rpx 0;
  text-align: center;
  color: #8a8f99;
}
.error-text {
  display: block;
  margin-bottom: 24rpx;
  color: #4b5563;
}
.retry {
  width: 200rpx;
  background: #2f6fed;
  color: #fff;
  font-size: 28rpx;
  border-radius: 40rpx;
}

.cur-card {
  background: linear-gradient(160deg, #2f6fed, #16b8a6);
  border-radius: 28rpx;
  padding: 40rpx 36rpx;
  color: #fff;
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
}
.unit {
  font-size: 56rpx;
}
.cur-right {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.cur-icon {
  font-size: 72rpx;
}
.cur-text {
  font-size: 30rpx;
  margin-top: 8rpx;
}
.cur-meta {
  margin-top: 24rpx;
  font-size: 26rpx;
  opacity: 0.92;
}
.dot {
  margin: 0 12rpx;
  opacity: 0.6;
}
.cur-cloud {
  display: flex;
  margin-top: 28rpx;
  padding-top: 24rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.25);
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

.moon-card {
  display: flex;
  align-items: center;
  background: #fff;
  border-radius: 24rpx;
  padding: 28rpx;
  margin-top: 24rpx;
}
.moon-emoji {
  font-size: 72rpx;
  margin-right: 24rpx;
}
.moon-info {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.moon-name {
  font-size: 32rpx;
  font-weight: 600;
}
.moon-sub {
  font-size: 24rpx;
  color: #8a8f99;
  margin-top: 6rpx;
}
.arrow {
  color: #c0c4cc;
  font-size: 36rpx;
}

.section-title {
  font-size: 30rpx;
  font-weight: 600;
  margin: 32rpx 8rpx 20rpx;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 32rpx 8rpx 20rpx;
}
.section-head .section-title {
  margin: 0;
}
.section-more {
  font-size: 24rpx;
  color: #2f6fed;
}

.score-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
}
.score-item {
  width: calc((100% - 40rpx) / 3);
  background: #fff;
  border-radius: 20rpx;
  padding: 24rpx 0;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.score-icon {
  font-size: 40rpx;
}
.score-name {
  font-size: 24rpx;
  color: #4b5563;
  margin-top: 8rpx;
}
.score-val {
  font-size: 48rpx;
  font-weight: 700;
  margin-top: 4rpx;
}
.score-grade {
  font-size: 22rpx;
}

.advice-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 8rpx 24rpx 20rpx;
}
.advice-item {
  display: flex;
  margin-bottom: 12rpx;
}
.advice-dot {
  color: #16b8a6;
  margin-right: 12rpx;
}
.advice-text {
  flex: 1;
  font-size: 26rpx;
  color: #4b5563;
}

.hourly-scroll {
  white-space: nowrap;
  width: 100%;
}
.hourly-row {
  display: inline-flex;
  gap: 16rpx;
  padding-bottom: 8rpx;
}
.hour-item {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  background: #fff;
  border-radius: 16rpx;
  padding: 20rpx 16rpx;
  min-width: 120rpx;
}
.hour-time {
  font-size: 22rpx;
  color: #8a8f99;
}
.hour-icon {
  font-size: 36rpx;
  margin: 10rpx 0;
}
.hour-temp {
  font-size: 28rpx;
  font-weight: 600;
}
.hour-cloud {
  font-size: 20rpx;
  color: #8a8f99;
}

.daily-list {
  background: #fff;
  border-radius: 20rpx;
  padding: 8rpx 24rpx;
}
.daily-item {
  display: flex;
  align-items: center;
  padding: 20rpx 0;
  border-bottom: 1rpx solid #f2f3f5;
}
.daily-item:last-child {
  border-bottom: none;
}
.daily-date {
  width: 100rpx;
  font-size: 26rpx;
  color: #4b5563;
}
.daily-icon {
  font-size: 32rpx;
  width: 60rpx;
  text-align: center;
}
.daily-text {
  flex: 1;
  font-size: 26rpx;
  color: #4b5563;
}
.daily-temp {
  display: flex;
  align-items: baseline;
  width: 160rpx;
  justify-content: flex-end;
}
.temp-max {
  font-size: 28rpx;
  font-weight: 600;
}
.temp-min {
  font-size: 24rpx;
  color: #8a8f99;
}
.daily-moon {
  font-size: 30rpx;
  margin-left: 16rpx;
}
</style>
