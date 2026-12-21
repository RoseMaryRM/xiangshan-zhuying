<template>
  <view class="page">
    <!-- 顶部：位置 + 日期切换 -->
    <view class="header">
      <view class="loc-row">
        <AppIcon name="pin" :size="18" />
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
          <AppIcon name="sunrise" :size="16" class="astro-icon" />
          <text class="astro-key">日出</text>
          <text class="astro-val">{{ hhmm(today.sun.sunrise) }}</text>
          <text class="astro-key">日落</text>
          <text class="astro-val">{{ hhmm(today.sun.sunset) }}</text>
        </view>
        <view class="astro-row">
          <AppIcon name="sun" :size="16" class="astro-icon" />
          <text class="astro-key">黄金时刻</text>
          <text class="astro-val">{{ hhmm(today.sun.goldenHourEnd) }}</text>
          <text class="astro-key">蓝调结束</text>
          <text class="astro-val">{{ hhmm(today.sun.dusk) }}</text>
        </view>
        <view class="astro-row">
          <AppIcon name="moon" :size="16" class="astro-icon" />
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
            <AppIcon :name="weatherIcon(h.weatherIcon)" :size="20" class="tl-icon" />
            <text class="tl-temp">{{ Math.round(h.temperature) }}°</text>
            <text class="tl-cloud">云 {{ h.cloud }}%</text>
            <AppIcon :name="moonIcon(h.moon.phaseKey)" :size="13" class="tl-moon" />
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
/**
 * pages/detail/detail.vue —— 天气详情与拍摄窗口
 * 思路：
 *  - 直接复用首页已加载的 weather store，不重复请求；
 *  - 顶部按天切换（今天 / 明天…），展示日月升落、五大指数分项；
 *  - 按「朝霞 / 晚霞 / 星空 / 赏月」把逐小时数据切成推荐拍摄窗口，给出起止时间与评分，
 *    帮助用户把「天时」直接转化成可执行的拍摄安排。
 */
import { computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import { useWeatherStore } from '../../stores/weather'
import { applyPageChrome } from '../../stores/theme'
import { GRADE_COLOR } from '../../utils/config'
import { weatherIconName, moonIconName } from '../../utils/icons'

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
function moonIcon(key) {
  return moonIconName(key)
}
function weatherIcon(code) {
  return weatherIconName(code)
}

onShow(() => applyPageChrome())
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
  align-items: center;
  gap: 10rpx;
  color: var(--zs-text-2);
}
.loc-name {
  font-size: 40rpx;
  font-weight: 700;
  color: var(--zs-text-1);
}
.loc-sub {
  font-size: 24rpx;
  color: var(--zs-text-3);
}

.loading {
  padding: 120rpx 0;
  text-align: center;
  color: var(--zs-text-3);
}
.empty {
  padding: 40rpx;
  text-align: center;
  color: var(--zs-text-3);
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
}

.section-title {
  font-size: 30rpx;
  font-weight: 600;
  margin: 32rpx 8rpx 20rpx;
  color: var(--zs-text-1);
  letter-spacing: 0.02em;
}

.window-card {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 4rpx 24rpx;
}
.window-item {
  padding: 22rpx 0;
  border-bottom: 1rpx solid var(--zs-line);
}
.window-item:last-child {
  border-bottom: none;
}
.window-item.top {
  background: var(--zs-accent-soft);
  border-radius: 10rpx;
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
  color: var(--zs-text-1);
}
.win-score {
  font-size: 24rpx;
  font-weight: 600;
}
.win-time {
  display: block;
  font-size: 30rpx;
  color: var(--zs-primary);
  font-weight: 600;
  margin-top: 8rpx;
}

.astro-card {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  padding: 4rpx 24rpx;
}
.astro-row {
  display: flex;
  align-items: center;
  padding: 20rpx 0;
  border-bottom: 1rpx solid var(--zs-line);
}
.astro-row:last-child {
  border-bottom: none;
}
.astro-icon {
  width: 40rpx;
  color: var(--zs-text-2);
}
.astro-key {
  width: 130rpx;
  font-size: 26rpx;
  color: var(--zs-text-3);
}
.astro-val {
  flex: 1;
  font-size: 28rpx;
  font-weight: 600;
  color: var(--zs-text-1);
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
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 14rpx;
  padding: 16rpx 12rpx;
  min-width: 102rpx;
  position: relative;
}
.tl-col.peak {
  background: var(--zs-warn-soft);
  border: 2rpx solid var(--zs-warn);
}
.tl-date {
  font-size: 18rpx;
  color: var(--zs-text-3);
}
.tl-hour {
  font-size: 22rpx;
  color: var(--zs-text-2);
  margin-top: 4rpx;
}
.tl-icon {
  margin: 10rpx 0 8rpx;
  color: var(--zs-text-1);
}
.tl-temp {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--zs-text-1);
}
.tl-cloud {
  font-size: 18rpx;
  color: var(--zs-text-3);
}
.tl-moon {
  margin-top: 6rpx;
  color: var(--zs-text-2);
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
  color: var(--zs-warn);
  margin-top: 4rpx;
}

.legend-card {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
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
  width: 16rpx;
  height: 16rpx;
  flex-shrink: 0;
}
.lg-text {
  font-size: 24rpx;
  color: var(--zs-text-2);
}
</style>
