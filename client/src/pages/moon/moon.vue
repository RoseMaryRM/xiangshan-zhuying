<template>
  <view class="page">
    <view class="header">
      <AppIcon :name="moonIcon(curKey)" :size="76" :stroke-width="1.3" class="cur-moon" />
      <text class="cur-name">{{ curName }}</text>
      <text class="cur-date">{{ curDate }}</text>
      <text class="cur-sub">月龄 {{ curAge }} 天 / 照度 {{ curFrac }}%</text>
    </view>

    <view class="grid">
      <view
        v-for="(m, i) in items"
        :key="i"
        class="cell"
        :class="{ today: m.isToday }"
      >
        <AppIcon :name="moonIcon(m.phaseKey)" :size="30" :stroke-width="1.4" class="cell-icon" />
        <text class="cell-date">{{ formatDate(m.date) }}</text>
        <text class="cell-name">{{ m.phaseName }}</text>
        <text v-if="m.note" class="cell-note">{{ m.note }}</text>
      </view>
    </view>

    <AppTabbar active="moon" />
  </view>
</template>

<script setup>
/**
 * pages/moon/moon.vue —— 月相日历
 * 思路：
 *  - 进入页面调用 store.loadMoon(30) 拉取未来 30 天月相（后端用 astronomy-engine 计算，离线也能出结果）；
 *  - 顶部卡片突出「今天」的月相名称、日期、月龄与照度；
 *  - 下方三列网格逐日展示：月相图标 + 年月日 + 月相名 + 特殊天象标记（超级月亮 / 微月 / 满月 / 新月）；
 *  - 日期统一格式化为「YYYY年M月D日」，避免只显示日号造成跨月歧义。
 */
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import AppTabbar from '../../components/AppTabbar.vue'
import { useWeatherStore } from '../../stores/weather'
import { applyPageChrome } from '../../stores/theme'
import { moonIconName } from '../../utils/icons'

const store = useWeatherStore()
const items = ref([])

const today = computed(() => items.value.find((m) => m.isToday) || {})
const curKey = computed(() => today.value.phaseKey || 'full')
const curName = computed(() => today.value.phaseName || '')
const curDate = computed(() => formatDate(today.value.date))
const curAge = computed(() => today.value.ageDays ?? 0)
const curFrac = computed(() => Math.round((today.value.fraction ?? 0) * 100))

function moonIcon(key) {
  return moonIconName(key)
}
function formatDate(dateStr) {
  const parts = String(dateStr || '').slice(0, 10).split('-')
  if (parts.length !== 3 || parts.some((p) => !p)) return String(dateStr || '')
  const [y, m, d] = parts
  return `${y}年${Number(m)}月${Number(d)}日`
}

onShow(() => applyPageChrome())
onMounted(async () => {
  items.value = await store.loadMoon(30)
})
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
  padding-bottom: calc(170rpx + env(safe-area-inset-bottom));
}
.header {
  background: linear-gradient(140deg, #2f6fed 0%, #1e8fe0 52%, #16b8a6 100%);
  border-radius: 20rpx;
  padding: 48rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #fff;
}
html.dark .header {
  background: linear-gradient(140deg, #1b3a8f 0%, #155586 52%, #0e6b66 100%);
  border: 1rpx solid rgba(255, 255, 255, 0.08);
}
.cur-moon {
  display: flex;
}
.cur-name {
  font-size: 40rpx;
  font-weight: 600;
  margin-top: 20rpx;
  color: #fff;
}
.cur-date {
  font-size: 24rpx;
  opacity: 0.8;
  margin-top: 6rpx;
  letter-spacing: 1rpx;
}
.cur-sub {
  font-size: 26rpx;
  opacity: 0.85;
  margin-top: 8rpx;
}

.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
  margin-top: 24rpx;
}
.cell {
  width: calc((100% - 28rpx) / 3);
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 14rpx;
  padding: 26rpx 4rpx 22rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: var(--zs-text-1);
}
.cell.today {
  border: 2rpx solid var(--zs-primary);
  background: var(--zs-primary-soft);
}
.cell-icon {
  color: var(--zs-text-1);
}
.cell.today .cell-icon {
  color: var(--zs-primary);
}
.cell-date {
  font-size: 22rpx;
  font-weight: 600;
  margin-top: 14rpx;
  white-space: nowrap;
}
.cell-name {
  font-size: 22rpx;
  color: var(--zs-text-3);
  margin-top: 4rpx;
}
.cell-note {
  font-size: 20rpx;
  color: var(--zs-warn);
  margin-top: 4rpx;
}
</style>
