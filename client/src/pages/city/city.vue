<template>
  <view class="page">
    <view class="search-box">
      <AppIcon name="search" :size="17" class="search-icon" />
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索城市"
        placeholder-class="search-ph"
        confirm-type="search"
        @confirm="doSearch"
        @input="onInput"
      />
    </view>

    <view class="list">
      <view
        v-for="(c, i) in list"
        :key="i"
        class="city-item"
        @tap="choose(c)"
      >
        <text class="city-name">{{ c.name }}</text>
        <text class="city-admin">{{ c.admin }}</text>
      </view>
    </view>

    <view v-if="!list.length && !loading" class="empty">
      <text>未找到相关城市</text>
    </view>
  </view>
</template>

<script setup>
/**
 * pages/city/city.vue —— 城市选择 / 搜索
 * 思路：
 *  - 热门城市由后端 /api/geo 提供（离线兜底），输入关键词时走搜索接口（Open-Meteo Geocoding 代理）；
 *  - 选中城市后写入 weather store（同时持久化 zs_city），返回首页会自动按新坐标重新拉天气。
 */
import { ref, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import { fetchCities, searchCity } from '../../api/geo'
import { useWeatherStore } from '../../stores/weather'
import { applyPageChrome } from '../../stores/theme'

const store = useWeatherStore()
const list = ref([])
const keyword = ref('')
const loading = ref(false)
let timer = null

async function loadCities() {
  loading.value = true
  try {
    const res = await fetchCities()
    list.value = res.items || []
  } finally {
    loading.value = false
  }
}

function onInput() {
  clearTimeout(timer)
  timer = setTimeout(doSearch, 300)
}

async function doSearch() {
  const q = keyword.value.trim()
  if (!q) {
    loadCities()
    return
  }
  loading.value = true
  try {
    const res = await searchCity(q)
    list.value = res.items || []
  } finally {
    loading.value = false
  }
}

async function choose(c) {
  store.setCity({
    name: c.name,
    admin: c.admin || '',
    latitude: c.latitude,
    longitude: c.longitude,
  })
  uni.showLoading({ title: '加载中' })
  await store.loadWeather()
  uni.hideLoading()
  uni.navigateBack()
}

onShow(() => applyPageChrome())
onMounted(loadCities)
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}
.search-box {
  display: flex;
  align-items: center;
  gap: 12rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 12rpx;
  padding: 6rpx 26rpx;
  margin-bottom: 24rpx;
}
.search-icon {
  color: var(--zs-text-3);
}
/* uni-app H5 的 uni-input 自带白色背景，夜晚模式需要去掉 */
.search-box :deep(uni-input) {
  background-color: transparent;
}
.search-input {
  flex: 1;
  height: 72rpx;
  font-size: 28rpx;
  color: var(--zs-text-1);
  background-color: transparent;
}
.search-ph {
  color: var(--zs-text-3);
}
.list {
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  overflow: hidden;
}
.city-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 32rpx;
  border-bottom: 1rpx solid var(--zs-line);
  cursor: pointer;
}
.city-item:last-child {
  border-bottom: none;
}
.city-name {
  font-size: 30rpx;
  font-weight: 500;
  color: var(--zs-text-1);
}
.city-admin {
  font-size: 24rpx;
  color: var(--zs-text-3);
}
.empty {
  padding: 80rpx 0;
  text-align: center;
  color: var(--zs-text-3);
}
</style>
