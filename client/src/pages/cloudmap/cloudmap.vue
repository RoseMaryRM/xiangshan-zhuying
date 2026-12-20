<template>
  <view class="page">
    <!-- 图层选择 -->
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
          <text v-if="l.available === false" class="chip-badge">暂无</text>
        </view>
      </view>
    </scroll-view>

    <!-- 说明条 -->
    <view class="info-bar">
      <text class="info-text">{{ activeLayer.name }} · {{ activeLayer.source }}</text>
      <text v-if="activeLayer.date" class="info-date">{{ activeLayer.date }}</text>
    </view>

    <!-- 云图展示区 -->
    <view class="map-wrap">
      <view v-if="loading" class="map-tip">正在加载云图…</view>

      <view v-else-if="!activeLayer.available" class="map-tip">
        <text class="tip-title">该图层当前暂无数据</text>
        <text class="tip-sub">{{ activeLayer.legend || '请尝试其他图层' }}</text>
      </view>

      <view v-else class="tile-grid">
        <image
          v-for="t in tiles"
          :key="t.key"
          class="tile"
          :src="t.url"
          :style="{ left: t.left + 'px', top: t.top + 'px', width: TILE + 'px', height: TILE + 'px' }"
          mode="aspectFill"
          @error="onTileError"
        />
      </view>

      <!-- 图例 -->
      <view class="legend">
        <text class="legend-text">{{ activeLayer.legend }}</text>
      </view>
    </view>

    <!-- 缩放控制 -->
    <view class="zoom-bar">
      <button class="zoom-btn" @tap="zoomOut">−</button>
      <text class="zoom-level">{{ zoom }}</text>
      <button class="zoom-btn" @tap="zoomIn">＋</button>
      <button class="zoom-btn reset" @tap="resetView">复位</button>
    </view>

    <view class="tip-note">
      <text>云图数据来自 NASA GIBS / 中央气象台，底图请以高德/腾讯等合规地图为准。</text>
      <text>提示：红外云图越白代表云顶越冷越高（利于判断云层分布）。</text>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { fetchMapLayers } from '../../api/weather'

const TILE = 256

const layers = ref([])
const activeId = ref('himawari_ir')
const loading = ref(false)
const zoom = ref(3)
const center = ref({ lon: 105, lat: 35 }) // 默认中国中心

const activeLayer = computed(
  () => layers.value.find((l) => l.id === activeId.value) || layers.value[0] || {}
)

// 计算瓦片网格（中心 ±2 块，共 5×5）
const tiles = computed(() => {
  const l = activeLayer.value
  if (!l || !l.urlTemplate || l.available === false) return []
  const z = zoom.value
  const n = Math.pow(2, z)
  const { x, y } = lonLatToTile(center.value.lon, center.value.lat, z)
  const out = []
  const span = 2
  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      const tx = x + dx
      const ty = y + dy
      if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue
      out.push({
        key: `${z}-${tx}-${ty}`,
        url: l.urlTemplate.replace('{z}', z).replace('{x}', tx).replace('{y}', ty),
        left: (dx + span) * TILE,
        top: (dy + span) * TILE,
      })
    }
  }
  return out
})

function lonLatToTile(lon, lat, z) {
  const n = Math.pow(2, z)
  const x = ((lon + 180) / 360) * n
  const latRad = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  return { x: Math.floor(x), y: Math.floor(y) }
}

function selectLayer(l) {
  if (l.available === false) {
    uni.showToast({ title: '该图层暂无数据', icon: 'none' })
    return
  }
  activeId.value = l.id
}

function zoomIn() {
  if (zoom.value < 7) zoom.value++
}
function zoomOut() {
  if (zoom.value > 1) zoom.value--
}
function resetView() {
  zoom.value = 3
  center.value = { lon: 105, lat: 35 }
}

function onTileError() {
  // 单个瓦片失败静默忽略
}

async function loadLayers() {
  loading.value = true
  try {
    const res = await fetchMapLayers()
    layers.value = res.layers || []
    const first = layers.value.find((l) => l.available !== false)
    if (first) activeId.value = first.id
  } catch (e) {
    uni.showToast({ title: e.message || '云图加载失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

onMounted(loadLayers)
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
}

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
  gap: 8rpx;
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
.chip-badge {
  font-size: 20rpx;
  color: #f59e0b;
}

.info-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8rpx 8rpx 16rpx;
}
.info-text {
  font-size: 24rpx;
  color: #4b5563;
}
.info-date {
  font-size: 24rpx;
  color: #2f6fed;
  font-weight: 600;
}

.map-wrap {
  position: relative;
  height: 720rpx;
  background: #10141f;
  border-radius: 24rpx;
  overflow: hidden;
}
.map-tip {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8a8f99;
  gap: 12rpx;
}
.tip-title {
  font-size: 30rpx;
  color: #e9ecf5;
}
.tip-sub {
  font-size: 24rpx;
}

.tile-grid {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 1280px;
  height: 1280px;
}
.tile {
  position: absolute;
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

.zoom-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20rpx;
  margin-top: 24rpx;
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

.tip-note {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin-top: 24rpx;
  padding: 20rpx 24rpx;
  background: #f0f4ff;
  border-radius: 16rpx;
  font-size: 22rpx;
  color: #4b5563;
}
</style>
