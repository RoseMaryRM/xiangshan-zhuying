<template>
  <view class="page">
    <view class="search-box">
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索城市"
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
import { ref, onMounted } from 'vue'
import { fetchCities, searchCity } from '../../api/geo'
import { useWeatherStore } from '../../stores/weather'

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

onMounted(loadCities)
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}
.search-box {
  background: #fff;
  border-radius: 40rpx;
  padding: 8rpx 32rpx;
  margin-bottom: 24rpx;
}
.search-input {
  height: 72rpx;
  font-size: 28rpx;
}
.list {
  background: #fff;
  border-radius: 20rpx;
  overflow: hidden;
}
.city-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 32rpx;
  border-bottom: 1rpx solid #f2f3f5;
}
.city-item:last-child {
  border-bottom: none;
}
.city-name {
  font-size: 30rpx;
  font-weight: 500;
}
.city-admin {
  font-size: 24rpx;
  color: #8a8f99;
}
.empty {
  padding: 80rpx 0;
  text-align: center;
  color: #8a8f99;
}
</style>
