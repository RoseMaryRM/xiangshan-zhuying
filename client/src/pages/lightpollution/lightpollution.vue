<template>
  <view class="page">
    <!-- 顶部定位栏 -->
    <view class="loc-bar">
      <view class="loc-info" @tap="locate">
        <text class="loc-icon">📍</text>
        <view class="loc-text">
          <text class="loc-name">{{ locName }}</text>
          <text class="loc-coord">{{ coordText }}</text>
        </view>
        <text class="loc-refresh">定位</text>
      </view>
    </view>

    <!-- 等级结果卡片 -->
    <view v-if="level" class="level-card" :style="{ borderColor: level.bortle.color }">
      <view class="level-head">
        <view class="level-badge" :style="{ background: level.bortle.color }">
          <text class="level-badge-text">{{ level.bortle.level }}</text>
        </view>
        <view class="level-main">
          <text class="level-name">波特尔 {{ level.bortle.name }}</text>
          <text class="level-sqm">SQM {{ level.sqm }} mag/arcsec²</text>
        </view>
        <view class="level-cn">
          <text class="level-cn-tag">国标 {{ level.cn.level }} 级</text>
          <text class="level-cn-name">{{ level.cn.name }}</text>
        </view>
      </view>
      <text class="level-desc">{{ level.bortle.desc }}</text>
      <view v-if="level.nearestCity" class="level-nearest">
        <text class="nearest-text">距最近大城市「{{ level.nearestCity.name }}」约 {{ level.nearestCity.distanceKm }} km</text>
      </view>
    </view>

    <!-- 图层切换 -->
    <scroll-view scroll-x class="layer-bar" :show-scrollbar="false">
      <view class="layer-row">
        <view
          v-for="l in layers"
          :key="l.id"
          class="layer-chip"
          :class="{ active: activeId === l.id }"
          @tap="selectLayer(l)"
        >
          <text class="chip-text">{{ l.shortName }}</text>
        </view>
      </view>
    </scroll-view>

    <!-- 地图 -->
    <view
      class="map-wrap"
      @touchstart="gesture.touchstart"
      @touchmove="gesture.touchmove"
      @touchend="gesture.touchend"
      @touchcancel="gesture.touchend"
      @mousedown="gesture.mousedown"
      @mousemove="gesture.mousemove"
      @mouseup="gesture.mouseup"
      @mouseleave="gesture.mouseleave"
      @wheel="gesture.wheel"
    >
      <view v-if="loading" class="map-tip">正在加载夜间灯光图…</view>
      <view v-else class="tile-grid" :style="{ width: gridSize + 'px', height: gridSize + 'px' }">
        <image
          v-for="t in tiles"
          :key="t.key"
          class="tile"
          :src="t.url"
          :style="{ left: t.left + 'px', top: t.top + 'px', width: TILE + 'px', height: TILE + 'px' }"
          mode="aspectFill"
        />
        <!-- 中心十字标记 -->
        <view class="center-marker" :style="markerStyle">
          <view class="marker-dot" />
        </view>
      </view>
      <view class="legend">
        <text class="legend-text">{{ activeLayer.legend || 'NASA VIIRS 夜间灯光' }}</text>
      </view>
      <view class="gesture-hint">
        <text class="gesture-hint-text">拖动平移 · 键盘 1 放大 / 2 缩小</text>
      </view>
    </view>

    <!-- 缩放控制 -->
    <view class="zoom-bar">
      <button class="zoom-btn" @tap="zoomOut">−</button>
      <text class="zoom-level">z{{ zoom }}</text>
      <button class="zoom-btn" @tap="zoomIn">＋</button>
      <button class="zoom-btn reset" @tap="reset">复位</button>
    </view>

    <!-- Bortle 色阶图例 -->
    <view class="scale-card">
      <text class="scale-title">波特尔暗空分级（Bortle 1–9）</text>
      <view class="scale-bar">
        <view
          v-for="b in bortleScale"
          :key="b.level"
          class="scale-seg"
          :style="{ background: b.color }"
        >
          <text class="scale-num">{{ b.level }}</text>
        </view>
      </view>
      <view class="scale-labels">
        <text class="scale-label">1 极佳暗空</text>
        <text class="scale-label">9 市中心</text>
      </view>
      <text class="scale-note">数值越大光污染越强 · 观星建议选择 4 级及以下区域</text>
    </view>

    <view class="tip-note">
      <text>夜间灯光数据来自 NASA GIBS（VIIRS Black Marble）；等级估算为参考值，实际观星请结合云量、月相与天气综合判断。</text>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { fetchLightLayers, fetchLightLevel } from '../../api/lightPollution'
import { reverseGeocode } from '../../api/geo'
import { useWeatherStore } from '../../stores/weather'
import { createMapGesture } from '../../utils/mapGesture'

const TILE = 256
const SPAN = 1 // 3×3 瓦片

const store = useWeatherStore()

const layers = ref([])
const activeId = ref('viirs_blackmarble')
const loading = ref(false)
const zoom = ref(4) // 默认 z=4（全国视野）
const center = ref({ lon: 105, lat: 35 }) // 默认中国中心

const level = ref(null)
const locName = ref('')
const coordText = ref('')

const activeLayer = computed(() => layers.value.find((l) => l.id === activeId.value) || layers.value[0] || {})
const gridSize = computed(() => (SPAN * 2 + 1) * TILE)

// Bortle 色阶（1~9，从暗到亮）
const bortleScale = [
  { level: 1, color: '#000000' },
  { level: 2, color: '#1a1a2e' },
  { level: 3, color: '#2b3a67' },
  { level: 4, color: '#4a7a5c' },
  { level: 5, color: '#8aa84a' },
  { level: 6, color: '#d9a441' },
  { level: 7, color: '#d97a41' },
  { level: 8, color: '#c23b4d' },
  { level: 9, color: '#e8e0f0' },
]

// 瓦片网格（中心 ±SPAN，3×3）
const tiles = computed(() => {
  const l = activeLayer.value
  if (!l || !l.urlTemplate) return []
  const z = zoom.value
  const n = Math.pow(2, z)
  const { x, y } = lonLatToTile(center.value.lon, center.value.lat, z)
  const out = []
  for (let dy = -SPAN; dy <= SPAN; dy++) {
    for (let dx = -SPAN; dx <= SPAN; dx++) {
      const tx = ((x + dx) % n + n) % n
      const ty = y + dy
      if (ty < 0 || ty >= n) continue
      out.push({
        key: `${z}-${tx}-${ty}`,
        url: l.urlTemplate.replace('{z}', z).replace('{x}', tx).replace('{y}', ty),
        left: (dx + SPAN) * TILE,
        top: (dy + SPAN) * TILE,
      })
    }
  }
  return out
})

// 中心十字标记（位于网格中心）
const markerStyle = computed(() => ({
  left: SPAN * TILE + TILE / 2 - 10 + 'px',
  top: SPAN * TILE + TILE / 2 - 10 + 'px',
}))

function lonLatToTile(lon, lat, z) {
  const n = Math.pow(2, z)
  const x = ((lon + 180) / 360) * n
  const latRad = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  return { x: Math.floor(x), y: Math.floor(y) }
}

function selectLayer(l) {
  activeId.value = l.id
}

function zoomIn() {
  if (zoom.value < 8) {
    zoom.value++
  }
}
function zoomOut() {
  if (zoom.value > 2) {
    zoom.value--
  }
}
function reset() {
  zoom.value = 4
  center.value = { lon: 105, lat: 35 }
}

// ---------------------------------------------------------------- 手势缩放 / 拖动

// 当前地图容器尺寸（用于像素→经纬度换算；rpx 转 px 约 0.5，750rpx 设计稿）
const MAP_WIDTH_PX = 351 // 约 702rpx 内容区宽（屏幕 750rpx 减去 48rpx padding）
const MAP_HEIGHT_PX = 320 // 约 640rpx 高

/** 拖动平移：把屏幕像素位移换算成经纬度偏移 */
function onPan(dx, dy) {
  const z = zoom.value
  // 世界像素尺寸（Web Mercator，256 基础）
  const worldPx = 256 * Math.pow(2, z)
  // 每像素对应的经纬度：经度方向 360° 铺满 worldPx；纬度方向按墨卡托缩放
  const dLon = -(dx / worldPx) * 360
  // 纬度：近似按经度等比例（当前视野内足够精确）
  const dLat = (dy / worldPx) * 360 * Math.cos((center.value.lat * Math.PI) / 180)
  center.value = {
    lon: center.value.lon + dLon,
    lat: Math.max(-85, Math.min(85, center.value.lat + dLat)),
  }
}

/** 缩放：滚轮/捏合直接缩放（滚轮 factor=0.9/1.1，捏合 factor=连续比例） */
function onZoom(factor, _pt) {
  if (factor > 1) {
    // 放大
    if (zoom.value < 8) zoom.value++
  } else if (factor < 1) {
    // 缩小
    if (zoom.value > 2) zoom.value--
  }
}

const gesture = createMapGesture({ onPan, onZoom })

/** 经纬度定位（复用 uni.getLocation） */
function locate() {
  uni.getLocation({
    type: 'gcj02',
    success: async (res) => {
      const lat = res.latitude
      const lon = res.longitude
      center.value = { lon, lat }
      zoom.value = 6 // 定位后放大到城市级
      coordText.value = `${lon.toFixed(4)}, ${lat.toFixed(4)}`
      try {
        const { place } = await reverseGeocode(lat, lon)
        locName.value = place?.name || '当前位置'
      } catch {
        locName.value = '当前位置'
      }
      await queryLevel(lat, lon)
    },
    fail: () => {
      uni.showToast({ title: '无法获取定位，请检查定位权限', icon: 'none' })
    },
  })
}

/** 查询某点光污染等级 */
async function queryLevel(lat, lon) {
  try {
    const data = await fetchLightLevel(lat, lon)
    level.value = data
  } catch (e) {
    uni.showToast({ title: e.message || '等级查询失败', icon: 'none' })
  }
}

async function load() {
  loading.value = true
  // 默认使用当前 store 城市坐标（若已定位过）
  if (store.city && store.city.latitude) {
    center.value = { lon: store.city.longitude, lat: store.city.latitude }
    locName.value = store.city.name || ''
    coordText.value = `${store.city.longitude.toFixed(4)}, ${store.city.latitude.toFixed(4)}`
    queryLevel(store.city.latitude, store.city.longitude)
  } else {
    queryLevel(35, 105)
  }
  try {
    const res = await fetchLightLayers()
    layers.value = res.layers || []
  } catch {
    /* 图层加载失败时使用默认图层 */
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()
  // 键盘缩放：1 放大、2 缩小（桌面端）
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', gesture.keydown)
  }
})

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', gesture.keydown)
  }
})
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}

/* 定位栏 */
.loc-bar {
  margin-bottom: 20rpx;
}
.loc-info {
  display: flex;
  align-items: center;
  gap: 16rpx;
  background: #fff;
  border: 1rpx solid #eceef1;
  border-radius: 16rpx;
  padding: 20rpx 24rpx;
}
.loc-icon {
  font-size: 36rpx;
}
.loc-text {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.loc-name {
  font-size: 30rpx;
  font-weight: 600;
  color: #1f2430;
}
.loc-coord {
  font-size: 22rpx;
  color: #8a8f99;
  margin-top: 4rpx;
}
.loc-refresh {
  font-size: 24rpx;
  color: #2f6fed;
  font-weight: 600;
}

/* 等级卡片 */
.level-card {
  background: #fff;
  border: 2rpx solid #eceef1;
  border-left-width: 8rpx;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}
.level-head {
  display: flex;
  align-items: center;
  gap: 20rpx;
}
.level-badge {
  width: 72rpx;
  height: 72rpx;
  border-radius: 16rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}
.level-badge-text {
  font-size: 40rpx;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 1rpx 3rpx rgba(0, 0, 0, 0.5);
}
.level-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.level-name {
  font-size: 32rpx;
  font-weight: 700;
  color: #1f2430;
}
.level-sqm {
  font-size: 24rpx;
  color: #4b5563;
  margin-top: 4rpx;
}
.level-cn {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4rpx;
}
.level-cn-tag {
  font-size: 22rpx;
  color: #2f6fed;
  font-weight: 600;
}
.level-cn-name {
  font-size: 26rpx;
  color: #1f2430;
  font-weight: 600;
}
.level-desc {
  font-size: 24rpx;
  color: #4b5563;
  line-height: 1.6;
  margin-top: 16rpx;
  display: block;
}
.level-nearest {
  margin-top: 12rpx;
  padding: 12rpx 16rpx;
  background: #f0f4ff;
  border-radius: 12rpx;
}
.nearest-text {
  font-size: 22rpx;
  color: #4b5563;
}

/* 图层栏 */
.layer-bar {
  white-space: nowrap;
  width: 100%;
  margin-bottom: 16rpx;
}
.layer-row {
  display: inline-flex;
  gap: 16rpx;
}
.layer-chip {
  display: inline-flex;
  align-items: center;
  background: #fff;
  border: 1rpx solid #eceef1;
  border-radius: 32rpx;
  padding: 12rpx 28rpx;
}
.layer-chip.active {
  background: #2f6fed;
  border-color: #2f6fed;
}
.layer-chip.active .chip-text {
  color: #fff;
}
.chip-text {
  font-size: 26rpx;
}

/* 地图 */
.map-wrap {
  position: relative;
  height: 640rpx;
  background: #0a0c14;
  border-radius: 24rpx;
  overflow: hidden;
  cursor: grab;
}
.map-wrap:active {
  cursor: grabbing;
}
.gesture-hint {
  position: absolute;
  top: 16rpx;
  right: 16rpx;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 20rpx;
  padding: 6rpx 16rpx;
}
.gesture-hint-text {
  color: #aab2cc;
  font-size: 20rpx;
}
.map-tip {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #8a8f99;
  font-size: 28rpx;
}
.tile-grid {
  position: absolute;
  left: 50%;
  top: 50%;
  margin-left: -256px;
  margin-top: -256px;
}
.tile {
  position: absolute;
}
.center-marker {
  position: absolute;
  width: 20px;
  height: 20px;
  z-index: 10;
}
.marker-dot {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ff4d4f;
  border: 3px solid #fff;
  box-shadow: 0 0 8px rgba(255, 77, 79, 0.8);
  box-sizing: border-box;
}
.legend {
  position: absolute;
  left: 16rpx;
  bottom: 16rpx;
  background: rgba(0, 0, 0, 0.6);
  border-radius: 12rpx;
  padding: 8rpx 16rpx;
}
.legend-text {
  color: #e9ecf5;
  font-size: 20rpx;
}

/* 缩放栏 */
.zoom-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20rpx;
  margin-top: 20rpx;
}
.zoom-btn {
  width: 80rpx;
  height: 80rpx;
  border-radius: 50%;
  background: #fff;
  border: 1rpx solid #eceef1;
  font-size: 36rpx;
  line-height: 80rpx;
  padding: 0;
  color: #2f6fed;
}
.zoom-btn.reset {
  width: auto;
  border-radius: 40rpx;
  padding: 0 32rpx;
  font-size: 26rpx;
}
.zoom-level {
  font-size: 30rpx;
  font-weight: 600;
  min-width: 48rpx;
  text-align: center;
}

/* 色阶图例 */
.scale-card {
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-top: 24rpx;
}
.scale-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #1f2430;
  display: block;
  margin-bottom: 16rpx;
}
.scale-bar {
  display: flex;
  height: 48rpx;
  border-radius: 12rpx;
  overflow: hidden;
}
.scale-seg {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.scale-num {
  font-size: 22rpx;
  color: #fff;
  font-weight: 600;
  text-shadow: 0 1rpx 2rpx rgba(0, 0, 0, 0.7);
}
.scale-labels {
  display: flex;
  justify-content: space-between;
  margin-top: 8rpx;
}
.scale-label {
  font-size: 22rpx;
  color: #8a8f99;
}
.scale-note {
  font-size: 22rpx;
  color: #8a8f99;
  margin-top: 12rpx;
  display: block;
}

/* 提示 */
.tip-note {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 20rpx 24rpx;
  background: #f0f4ff;
  border-radius: 16rpx;
  font-size: 22rpx;
  color: #4b5563;
  margin-top: 24rpx;
}
</style>
