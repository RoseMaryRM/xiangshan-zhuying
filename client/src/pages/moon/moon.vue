<template>
  <view class="page">
    <view class="header">
      <text class="cur-moon">{{ moonEmoji(curKey) }}</text>
      <text class="cur-name">{{ curName }}</text>
      <text class="cur-sub">月龄 {{ curAge }} 天 · 照度 {{ curFrac }}%</text>
    </view>

    <view class="grid">
      <view
        v-for="(m, i) in items"
        :key="i"
        class="cell"
        :class="{ today: m.isToday }"
      >
        <text class="cell-emoji">{{ moonEmoji(m.phaseKey) }}</text>
        <text class="cell-date">{{ dayOfMonth(m) }}</text>
        <text class="cell-name">{{ m.phaseName }}</text>
        <text v-if="m.note" class="cell-note">{{ m.note }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useWeatherStore } from '../../stores/weather'
import { MOON_EMOJI } from '../../utils/config'

const store = useWeatherStore()
const items = ref([])

const today = computed(() => items.value.find((m) => m.isToday) || {})
const curKey = computed(() => today.value.phaseKey || 'full')
const curName = computed(() => today.value.phaseName || '')
const curAge = computed(() => today.value.ageDays ?? 0)
const curFrac = computed(() => Math.round((today.value.fraction ?? 0) * 100))

function moonEmoji(key) {
  return MOON_EMOJI[key] || '🌙'
}
function dayOfMonth(m) {
  const d = m.date ? m.date.slice(8, 10) : ''
  return Number(d)
}

onMounted(async () => {
  items.value = await store.loadMoon(30)
})
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}
.header {
  background: linear-gradient(160deg, #2f6fed, #16b8a6);
  border-radius: 24rpx;
  padding: 48rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #fff;
}
.cur-moon {
  font-size: 120rpx;
}
.cur-name {
  font-size: 40rpx;
  font-weight: 600;
  margin-top: 16rpx;
}
.cur-sub {
  font-size: 26rpx;
  opacity: 0.85;
  margin-top: 8rpx;
}

.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 24rpx;
}
.cell {
  width: calc((100% - 32rpx) / 3);
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx 0;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.cell.today {
  border: 2rpx solid #2f6fed;
  background: #eaf1ff;
}
.cell-emoji {
  font-size: 52rpx;
}
.cell-date {
  font-size: 26rpx;
  font-weight: 600;
  margin-top: 8rpx;
}
.cell-name {
  font-size: 22rpx;
  color: #8a8f99;
  margin-top: 4rpx;
}
.cell-note {
  font-size: 20rpx;
  color: #f59e0b;
  margin-top: 4rpx;
}
</style>
