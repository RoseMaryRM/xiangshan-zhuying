<template>
  <view class="page">
    <!-- 顶部：位置 + 日期切换 -->
    <view class="header">
      <view class="loc-row">
        <text class="loc-name">{{ store.city.name }}</text>
        <text class="loc-sub">{{ store.location?.timezone || '' }}</text>
      </view>
    </view>

    <block v-if="store.loading && !store.weather">
      <view class="loading">正在加载…</view>
    </block>

    <block v-else-if="today">
      <!-- 今日最佳拍摄窗口 -->
      <view class="section-title">今日最佳拍摄窗口</view>
      <view class="window-card" v-if="bestWindows.length">
        <view
          v-for="(w, i) in bestWindows"
          :key="i"
          class="window-item"
          :class="{ top: i === 0 }"
        >
          <view class="win-top">
            <text class="win-label">{{ w.label }}</text>
            <text class="win-score" :style="{ color: gradeColor(w.score) }">{{ w.score }}分 · {{ w.grade }}</text>
          </view>
          <text class="win-time">{{ hhmm(w.start) }} – {{ hhmm(w.end) }}</text>
        </view>
      </view>
      <view v-else class="empty">今日暂无高分的拍摄窗口</view>

      <!-- 太阳 / 月亮时刻 -->
      <view class="section-title">天文时刻</view>
      <view class="astro-card">
        <view class="astro-row">
          <text class="astro-key">日出</text>
          <text class="astro-val">{{ hhmm(today.sun.sunrise) }}</text>
          <text class="astro-key">日落</text>
          <text class="astro-val">{{ hhmm(today.sun.sunset) }}</text>
        </view>
        <view class="astro-row">
          <text class="astro-key">黄金时刻</text>
          <text class="astro-val">{{ hhmm(today.sun.goldenHourEnd) }}</text>
          <text class="astro-key">蓝调结束</text>
          <text class="astro-val">{{ hhmm(today.sun.dusk) }}</text>
        </view>
        <view class="astro-row">
          <text class="astro-key">月升</text>
          <text class="astro-val">{{ hhmm(today.moon.moonrise) }}</text>
          <text class="astro-key">月落</text>
          <text class="astro-val">{{ hhmm(today.moon.moonset) }}</text>
        </view>
      </view>

      <!-- 未来 168 小时时间轴 -->
      <view class="section-title">未来 168 小时 · 逐时预测</view>
      <scroll-view scroll-x class="timeline-scroll" :show-scrollbar="false">
        <view class="timeline">
          <view
            v-for="(h, i) in timelineHours"
            :key="i"
            class="tl-col"
            :class="{ peak: isPeakHour(h) }"
          >
            <text class="tl-date">{{ shortDate(h) }}</text>
            <text class="tl-hour">{{ h.hour }}时</text>
            <text class="tl-icon">{{ weatherIcon(h.weatherIcon) }}</text>
            <text class="tl-temp">{{ Math.round(h.temperature) }}°</text>
            <text class="tl-cloud">云{{ h.cloud }}%</text>
            <text class="tl-moon">{{ moonEmoji(h.moon.phaseKey) }}</text>
            <view class="tl-score">
              <text class="tl-score-num" :style="{ color: gradeColor(h.scores.photo) }">{{ h.scores.photo }}</text>
            </view>
            <text v-if="h.tags && h.tags.length" class="tl-tag">{{ h.tags[0] }}</text>
          </view>
        </view>
      </scroll-view>

      <!-- 指数说明 -->
      <view class="section-title">指数说明</view>
      <view class="legend-card">
        <view class="legend-row">
          <text class="lg-dot" style="background:#16b8a6"></text>
          <text class="lg-text">综合摄影指数（逐时）— 数值越高越适合拍摄</text>
        </view>
        <view class="legend-row">
          <text class="lg-dot" style="background:#f59e0b"></text>
          <text class="lg-text">高亮列 = 今日最佳窗口（黄金/蓝调/星空/赏月）</text>
        </view>
      </view>
    </block>
  </view>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useWeatherStore } from '../../stores/weather'
import { GRADE_COLOR, MOON_EMOJI } from '../../utils/config'

const store = useWeatherStore()

const today = computed(() => store.today)

// 今日四个窗口，按分数排序
const bestWindows = computed(() => {
  const t = today.value
  if (!t || !t.windows) return []
  const ws = t.windows
  const list = []
  if (ws.sunrise) list.push({ ...ws.sunrise, label: '朝霞 / 日出' })
  if (ws.sunset) list.push({ ...ws.sunset, label: '晚霞 / 日落' })
  if (ws.stars) list.push({ ...ws.stars, label: '星空 / 银河' })
  if (ws.moon) list.push({ ...ws.moon, label: '赏月 / 拍月' })
  return list.sort((a, b) => b.score - a.score)
})

// 时间轴：取全部 168 小时（可做分页，这里先取 96 小时避免过宽）
const timelineHours = computed(() => store.hourly.slice(0, 96))

// 高亮"今日最佳窗口"内的小时
const peakHoursSet = computed(() => {
  const set = new Set()
  const t = today.value
  if (!t || !t.windows) return set
  const ws = t.windows
  ;[ws.sunrise, ws.sunset, ws.stars, ws.moon].forEach((w) => {
    if (!w || !w.startMs || !w.endMs) return
    store.hourly.forEach((h) => {
      if (h.ts >= w.startMs && h.ts < w.endMs) set.add(h.time)
    })
  })
  return set
})

function isPeakHour(h) {
  return peakHoursSet.value.has(h.time)
}

function gradeColor(v) {
  if (v >= 85) return GRADE_COLOR.excellent
  if (v >= 70) return GRADE_COLOR.good
  if (v >= 55) return GRADE_COLOR.fair
  if (v >= 40) return GRADE_COLOR.poor
  return GRADE_COLOR.bad
}

function hhmm(iso) {
  return iso ? iso.slice(11, 16) : '—'
}
function shortDate(h) {
  return h.date ? h.date.slice(5) : ''
}
function moonEmoji(key) {
  return MOON_EMOJI[key] || '🌙'
}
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

onMounted(async () => {
  if (!store.weather) await store.loadWeather()
})
</script>

<style lang="scss" scoped>
.page {
  padding: 0 24rpx 40rpx;
  padding-top: 20rpx;
}

.header {
  padding: 16rpx 8rpx 8rpx;
}
.loc-row {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
}
.loc-name {
  font-size: 40rpx;
  font-weight: 700;
}
.loc-sub {
  font-size: 24rpx;
  color: #8a8f99;
}

.loading {
  padding: 120rpx 0;
  text-align: center;
  color: #8a8f99;
}
.empty {
  padding: 40rpx;
  text-align: center;
  color: #8a8f99;
  background: #fff;
  border-radius: 20rpx;
}

.section-title {
  font-size: 30rpx;
  font-weight: 600;
  margin: 32rpx 8rpx 20rpx;
}

.window-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 8rpx 24rpx;
}
.window-item {
  padding: 20rpx 0;
  border-bottom: 1rpx solid #f2f3f5;
}
.window-item:last-child {
  border-bottom: none;
}
.window-item.top {
  background: #f0f7f6;
  border-radius: 12rpx;
  margin: 8rpx 0;
  padding: 20rpx 16rpx;
}
.win-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.win-label {
  font-size: 28rpx;
  font-weight: 600;
}
.win-score {
  font-size: 24rpx;
  font-weight: 600;
}
.win-time {
  display: block;
  font-size: 30rpx;
  color: #2f6fed;
  font-weight: 600;
  margin-top: 8rpx;
}

.astro-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 8rpx 24rpx;
}
.astro-row {
  display: flex;
  align-items: center;
  padding: 20rpx 0;
  border-bottom: 1rpx solid #f2f3f5;
}
.astro-row:last-child {
  border-bottom: none;
}
.astro-key {
  width: 180rpx;
  font-size: 26rpx;
  color: #8a8f99;
}
.astro-val {
  flex: 1;
  font-size: 28rpx;
  font-weight: 600;
}

.timeline-scroll {
  white-space: nowrap;
  width: 100%;
}
.timeline {
  display: inline-flex;
  gap: 12rpx;
  padding-bottom: 8rpx;
}
.tl-col {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  background: #fff;
  border-radius: 16rpx;
  padding: 16rpx 12rpx;
  min-width: 100rpx;
  position: relative;
}
.tl-col.peak {
  background: #fff7e6;
  border: 2rpx solid #f59e0b;
}
.tl-date {
  font-size: 18rpx;
  color: #8a8f99;
}
.tl-hour {
  font-size: 22rpx;
  color: #4b5563;
  margin-top: 4rpx;
}
.tl-icon {
  font-size: 32rpx;
  margin: 8rpx 0;
}
.tl-temp {
  font-size: 26rpx;
  font-weight: 600;
}
.tl-cloud {
  font-size: 18rpx;
  color: #8a8f99;
}
.tl-moon {
  font-size: 24rpx;
  margin-top: 4rpx;
}
.tl-score {
  margin-top: 6rpx;
}
.tl-score-num {
  font-size: 28rpx;
  font-weight: 700;
}
.tl-tag {
  font-size: 18rpx;
  color: #f59e0b;
  margin-top: 4rpx;
}

.legend-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 20rpx 24rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.legend-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}
.lg-dot {
  width: 20rpx;
  height: 20rpx;
  border-radius: 50%;
  flex-shrink: 0;
}
.lg-text {
  font-size: 24rpx;
  color: #4b5563;
}
</style>
