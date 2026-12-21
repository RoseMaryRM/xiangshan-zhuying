<template>
  <view class="page">
    <!-- 顶部视图切换（中国 / 全球）+ 光污染地图入口 -->
    <view class="view-switch">
      <view
        class="switch-tab"
        :class="{ active: view === 'china' }"
        @tap="switchView('china')"
      >
        <AppIcon name="map" :size="15" />
        <text class="switch-text">中国地图</text>
      </view>
      <view
        class="switch-tab"
        :class="{ active: view === 'global' }"
        @tap="switchView('global')"
      >
        <AppIcon name="globe" :size="15" />
        <text class="switch-text">全球地图</text>
      </view>
    </view>
    <view class="light-entry" @tap="goLightPollution">
      <AppIcon name="layers" :size="20" class="light-entry-icon" />
      <text class="light-entry-text">光污染地图 · 暗夜选点</text>
      <AppIcon name="chevron-right" :size="15" class="light-entry-arrow" />
    </view>

    <!-- 中国地图视图（默认，优先加载） -->
    <view v-show="view === 'china'" class="section">
      <!-- 中国区图层切换 -->
      <scroll-view scroll-x class="layer-bar" :show-scrollbar="false">
        <view class="layer-row">
          <view
            v-for="l in chinaLayers"
            :key="l.id"
            class="layer-chip"
            :class="{ active: chinaActiveId === l.id }"
            @tap="selectChinaLayer(l)"
          >
            <text class="chip-text">{{ l.shortName }}</text>
            <text v-if="l.available === false" class="chip-badge">暂无</text>
          </view>
        </view>
      </scroll-view>

      <view class="info-bar">
        <text class="info-text">{{ chinaActiveLayer.name }} · {{ chinaActiveLayer.source }}</text>
        <text v-if="chinaActiveLayer.date" class="info-date">{{ chinaActiveLayer.date }}</text>
      </view>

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
        <view v-if="chinaLoading" class="map-tip">正在加载中国云图…</view>
        <view v-else-if="!chinaActiveLayer.available" class="map-tip">
          <text class="tip-title">该图层当前暂无数据</text>
          <text class="tip-sub">{{ chinaActiveLayer.legend || '请尝试其他图层' }}</text>
        </view>
        <!-- 整图模式（国内源 NSMC，CSS 缩放+平移，平滑不卡） -->
        <view v-else-if="chinaActiveLayer.tile === false" class="single-img-wrap">
          <image
            class="single-img"
            :src="chinaActiveLayer.url"
            mode="aspectFit"
            :style="{
              transform: 'translate(' + chinaImgOffset.x + 'px,' + chinaImgOffset.y + 'px) scale(' + chinaImgScale + ')',
            }"
          />
        </view>
        <!-- 瓦片模式（NASA GIBS，网格拼接） -->
        <view v-else class="tile-grid" :style="{ width: chinaGridSize + 'px', height: chinaGridSize + 'px' }">
          <image
            v-for="t in chinaTiles"
            :key="t.key"
            class="tile"
            :src="t.url"
            :style="{ left: t.left + 'px', top: t.top + 'px', width: TILE + 'px', height: TILE + 'px' }"
            mode="aspectFill"
            @error="onTileError"
          />
        </view>
        <view class="legend">
          <text class="legend-text">{{ chinaActiveLayer.legend }}</text>
        </view>
        <view class="gesture-hint">
          <text class="gesture-hint-text">拖动平移 · 键盘 1 放大 / 2 缩小</text>
        </view>
      </view>

      <view class="zoom-bar">
        <button class="zoom-btn" @tap="chinaZoomOut">
          <AppIcon name="minus" :size="18" />
        </button>
        <text class="zoom-level">{{ chinaActiveLayer.tile === false ? Math.round(chinaImgScale * 100) + '%' : chinaZoom }}</text>
        <button class="zoom-btn" @tap="chinaZoomIn">
          <AppIcon name="plus" :size="18" />
        </button>
        <button class="zoom-btn reset" @tap="chinaReset">
          <AppIcon name="refresh" :size="14" />
          <text class="reset-text">复位</text>
        </button>
      </view>
    </view>

    <!-- 全球地图视图（懒加载：切到该视图时才加载图片） -->
    <view v-show="view === 'global'" class="section">
      <!-- 全球区图层切换（NSMC 国内源优先） -->
      <scroll-view scroll-x class="layer-bar" :show-scrollbar="false">
        <view class="layer-row">
          <view
            v-for="l in globalLayers"
            :key="l.id"
            class="layer-chip"
            :class="{ active: globalActiveId === l.id }"
            @tap="selectGlobalLayer(l)"
          >
            <text class="chip-text">{{ l.shortName }}</text>
            <text v-if="l.available === false" class="chip-badge">暂无</text>
          </view>
        </view>
      </scroll-view>

      <view class="info-bar">
        <text class="info-text">{{ globalLayer.name }} · {{ globalLayer.source }}</text>
        <text v-if="globalLayer.time" class="info-date">{{ globalLayer.time }}</text>
      </view>

      <view
        class="global-wrap"
        @touchstart="globalGesture.touchstart"
        @touchmove="globalGesture.touchmove"
        @touchend="globalGesture.touchend"
        @touchcancel="globalGesture.touchend"
        @mousedown="globalGesture.mousedown"
        @mousemove="globalGesture.mousemove"
        @mouseup="globalGesture.mouseup"
        @mouseleave="globalGesture.mouseleave"
        @wheel="globalGesture.wheel"
      >
        <view v-if="!globalLayer.available" class="map-tip">
          <text class="tip-title">全球云图暂不可用</text>
        </view>
        <image
          v-else-if="globalLoaded"
          class="global-img"
          :src="globalLayer.url"
          mode="aspectFit"
          :style="{
            transform: 'translate(' + globalOffset.x + 'px,' + globalOffset.y + 'px) scale(' + globalScale + ')',
          }"
        />
        <view v-else class="map-tip">
          <text class="tip-title">全球云图加载中…</text>
        </view>
        <view class="gesture-hint">
          <text class="gesture-hint-text">拖动平移 · 键盘 1 放大 / 2 缩小</text>
        </view>
      </view>

      <view class="zoom-bar">
        <button class="zoom-btn" @tap="globalZoomOut">
          <AppIcon name="minus" :size="18" />
        </button>
        <text class="zoom-level">{{ Math.round(globalScale * 100) }}%</text>
        <button class="zoom-btn" @tap="globalZoomIn">
          <AppIcon name="plus" :size="18" />
        </button>
        <button class="zoom-btn reset" @tap="globalReset">
          <AppIcon name="refresh" :size="14" />
          <text class="reset-text">复位</text>
        </button>
      </view>
    </view>

    <view class="tip-note">
      <text>云图数据来自国家卫星气象中心（NSMC）/ NASA GIBS / NICT 向日葵 8 号，底图请以高德/腾讯等合规地图为准。</text>
      <text>全球云图默认加载国内源（国家卫星气象中心），加载更快；中国区瓦片缓存到本地。</text>
    </view>

    <AppTabbar active="cloudmap" />
  </view>
</template>

<script setup>
/**
 * pages/cloudmap/cloudmap.vue —— 卫星云图 / 天气图层查看器
 * 思路：
 *  - 顶部切换「中国地图 / 全球地图」视图，图层列表与最新影像地址由后端 /api/map 统一下发与缓存，
 *    客户端只访问自家同源地址，避免跨域与上游不稳定；单图图层直接展示，瓦片图层拼成网格并支持缩放；
 *  - 桌面端支持键盘 1/2 与鼠标滚轮缩放，触屏端用双指手势（见 utils/mapGesture.js）；
 *  - 光污染地图不再自建，改为入口跳转到外接的 darkmap 页面（pages/darkmap/darkmap）。
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import AppIcon from '../../components/AppIcon.vue'
import AppTabbar from '../../components/AppTabbar.vue'
import { fetchMapLayers } from '../../api/weather'
import { createMapGesture } from '../../utils/mapGesture'
import { applyPageChrome } from '../../stores/theme'
import { getApiBase } from '../../utils/config'

const TILE = 256
const SPAN = 1 // 中国区半边跨度，共 3×3 块瓦片（减量加速）

const view = ref('china') // 当前视图：china / global
const globalLoaded = ref(false) // 全球图是否已触发加载（懒加载）

const layers = ref([])
const chinaActiveId = ref('nsmc_china_ir') // 默认国内整图源（不卡顿）
const chinaLoading = ref(false)
const chinaZoom = ref(3)
const chinaImgScale = ref(1.6) // 整图模式缩放倍数（放大中国区域）
const chinaImgOffset = ref({ x: 0, y: 0 }) // 整图模式拖动平移偏移（px）
const chinaCenter = ref({ lon: 105, lat: 35 }) // 中国中心

// 中国区图层（region === 'china'）
const chinaLayers = computed(() => layers.value.filter((l) => l.region === 'china'))

// 全球区图层（region === 'global'），默认选第一个可用的（NSMC 国内源优先）
const globalLayers = computed(() => layers.value.filter((l) => l.region === 'global'))
const globalActiveId = ref('')
const globalLayer = computed(
  () => globalLayers.value.find((l) => l.id === globalActiveId.value) || globalLayers.value[0] || {}
)
const globalScale = ref(1) // 全球整图缩放倍数
const globalOffset = ref({ x: 0, y: 0 }) // 全球整图拖动平移偏移（px）

const chinaActiveLayer = computed(
  () => chinaLayers.value.find((l) => l.id === chinaActiveId.value) || chinaLayers.value[0] || {}
)

const chinaGridSize = computed(() => (SPAN * 2 + 1) * TILE)

// 中国区瓦片网格（中心 ±SPAN 块，共 3×3）
const chinaTiles = computed(() => {
  const l = chinaActiveLayer.value
  if (!l || !l.urlTemplate || l.available === false) return []
  const z = chinaZoom.value
  const n = Math.pow(2, z)
  const { x, y } = lonLatToTile(chinaCenter.value.lon, chinaCenter.value.lat, z)
  const out = []
  for (let dy = -SPAN; dy <= SPAN; dy++) {
    for (let dx = -SPAN; dx <= SPAN; dx++) {
      const tx = ((x + dx) % n + n) % n // Web Mercator 环绕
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

function lonLatToTile(lon, lat, z) {
  const n = Math.pow(2, z)
  const x = ((lon + 180) / 360) * n
  const latRad = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  return { x: Math.floor(x), y: Math.floor(y) }
}

function selectChinaLayer(l) {
  if (l.available === false) {
    uni.showToast({ title: '该图层暂无数据', icon: 'none' })
    return
  }
  chinaActiveId.value = l.id
  // 只有瓦片图层才需要预热
  if (l.tile !== false) warmChinaTiles()
}

function chinaZoomIn() {
  if (chinaActiveLayer.value.tile === false) {
    // 整图模式：CSS 平滑缩放
    if (chinaImgScale.value < 4) chinaImgScale.value += 0.3
  } else {
    if (chinaZoom.value < 7) chinaZoom.value++
  }
}
function chinaZoomOut() {
  if (chinaActiveLayer.value.tile === false) {
    if (chinaImgScale.value > 1) chinaImgScale.value -= 0.3
  } else {
    if (chinaZoom.value > 2) chinaZoom.value--
  }
}
function chinaReset() {
  chinaZoom.value = 3
  chinaImgScale.value = 1.6
  chinaImgOffset.value = { x: 0, y: 0 }
  chinaCenter.value = { lon: 105, lat: 35 }
}

// ---------------------------------------------------------------- 手势缩放 / 拖动（中国区）

/** 拖动平移：整图模式改 offset；瓦片模式改 center */
function onPan(dx, dy) {
  if (chinaActiveLayer.value.tile === false) {
    // 整图模式：直接累加偏移（限制范围避免拖出太多）
    const max = 400
    chinaImgOffset.value = {
      x: Math.max(-max, Math.min(max, chinaImgOffset.value.x + dx)),
      y: Math.max(-max, Math.min(max, chinaImgOffset.value.y + dy)),
    }
  } else {
    // 瓦片模式：像素位移 → 经纬度偏移
    const z = chinaZoom.value
    const worldPx = 256 * Math.pow(2, z)
    const dLon = -(dx / worldPx) * 360
    const dLat = (dy / worldPx) * 360 * Math.cos((chinaCenter.value.lat * Math.PI) / 180)
    chinaCenter.value = {
      lon: chinaCenter.value.lon + dLon,
      lat: Math.max(-85, Math.min(85, chinaCenter.value.lat + dLat)),
    }
  }
}

/** 缩放：整图模式改 scale（连续）；瓦片模式滚轮/捏合直接 ±1 级 */
function onZoom(factor, _pt) {
  if (chinaActiveLayer.value.tile === false) {
    // 整图模式：连续缩放
    const next = chinaImgScale.value * factor
    if (next >= 1 && next <= 4) chinaImgScale.value = next
  } else {
    // 瓦片模式：按方向直接 ±1 级（滚轮 factor=0.9/1.1，捏合 factor=连续比例）
    if (factor > 1) {
      if (chinaZoom.value < 7) chinaZoom.value++
    } else if (factor < 1) {
      if (chinaZoom.value > 2) chinaZoom.value--
    }
  }
}

const gesture = createMapGesture({ onPan, onZoom })

function onTileError() {}

// 切换全球区图层
function selectGlobalLayer(l) {
  if (l.available === false) {
    uni.showToast({ title: '该图层暂无数据', icon: 'none' })
    return
  }
  globalActiveId.value = l.id
  // 切换图层时复位视图
  globalScale.value = 1
  globalOffset.value = { x: 0, y: 0 }
}

// ---------------------------------------------------------------- 全球视图手势缩放 / 拖动

function globalZoomIn() {
  if (globalScale.value < 4) globalScale.value += 0.3
}
function globalZoomOut() {
  if (globalScale.value > 1) globalScale.value -= 0.3
}
function globalReset() {
  globalScale.value = 1
  globalOffset.value = { x: 0, y: 0 }
}

function onGlobalPan(dx, dy) {
  const max = 400
  globalOffset.value = {
    x: Math.max(-max, Math.min(max, globalOffset.value.x + dx)),
    y: Math.max(-max, Math.min(max, globalOffset.value.y + dy)),
  }
}

function onGlobalZoom(factor, _pt) {
  const next = globalScale.value * factor
  if (next >= 1 && next <= 4) globalScale.value = next
}

const globalGesture = createMapGesture({ onPan: onGlobalPan, onZoom: onGlobalZoom })

// 切换视图：切到「全球」时才懒加载全球云图
function switchView(v) {
  view.value = v
  if (v === 'global' && !globalLoaded.value) {
    globalLoaded.value = true
  }
}

// 跳转光污染地图（外接 darkmap.cn）
function goLightPollution() {
  uni.navigateTo({ url: '/pages/darkmap/darkmap' })
}

async function loadLayers() {
  chinaLoading.value = true
  try {
    const res = await fetchMapLayers()
    layers.value = res.layers || []
    // 中国区优先选「整图源」（国内 NSMC，不卡顿），其次瓦片源
    const firstImg = chinaLayers.value.find((l) => l.available !== false && l.tile === false)
    const first = firstImg || chinaLayers.value.find((l) => l.available !== false)
    if (first) chinaActiveId.value = first.id
    // 全球区默认选第一个可用的（NSMC 国内源优先）
    const firstGlobal = globalLayers.value.find((l) => l.available !== false)
    if (firstGlobal) globalActiveId.value = firstGlobal.id
    // 只有瓦片图层才预热
    if (chinaActiveLayer.value.tile !== false) warmChinaTiles()
  } catch (e) {
    uni.showToast({ title: e.message || '云图加载失败', icon: 'none' })
  } finally {
    chinaLoading.value = false
  }
}

// 预热中国区当前视野瓦片（后端并行拉取+落盘，加速首次渲染）
async function warmChinaTiles() {
  const l = chinaActiveLayer.value
  if (!l || !l.date || !l.urlTemplate) return
  // 只有后端代理模式（urlTemplate 为 /api/map/tile?...）才需要预热；
  // 本机离线模式下瓦片直接指向 NASA GIBS，无需也不能预热
  if (!l.urlTemplate.startsWith('/api/')) return
  const z = chinaZoom.value
  const { x, y } = lonLatToTile(chinaCenter.value.lon, chinaCenter.value.lat, z)
  try {
    const base = getApiBase().replace(/\/$/, '')
    await uni.request({
      url: `${base}/api/map/warm?layer=${l.id}&date=${l.date}&z=${z}&cx=${x}&cy=${y}&span=${SPAN}`,
      method: 'GET',
      timeout: 20000,
    })
  } catch {
    // 预热失败不影响主流程（瓦片仍会按需加载）
  }
}

onShow(() => applyPageChrome())

onMounted(() => {
  loadLayers()
  // 键盘缩放：1 放大、2 缩小（按当前视图分发到中国区/全球区）
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', onKeyZoom)
  }
})

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', onKeyZoom)
  }
})

function onKeyZoom(e) {
  const key = e.key != null ? String(e.key) : e.keyCode
  if (key !== '1' && key !== '2') return
  const factor = key === '1' ? 1.1 : 0.9
  if (view.value === 'global') {
    onGlobalZoom(factor, null)
  } else {
    onZoom(factor, null)
  }
}
</script>

<style lang="scss" scoped>
.page {
  padding: 24rpx;
  padding-bottom: calc(170rpx + env(safe-area-inset-bottom));
}

/* 顶部视图切换 */
.view-switch {
  display: flex;
  gap: 8rpx;
  background: var(--zs-bg-2);
  border: 1rpx solid var(--zs-line);
  border-radius: 14rpx;
  padding: 6rpx;
  margin-bottom: 20rpx;
}
.switch-tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  padding: 14rpx 0;
  border-radius: 10rpx;
  color: var(--zs-text-3);
  cursor: pointer;
}
.switch-tab.active {
  background: var(--zs-card);
  color: var(--zs-primary);
  box-shadow: var(--zs-shadow-sm);
}
.switch-text {
  font-size: 28rpx;
  color: var(--zs-text-2);
}
.switch-tab.active .switch-text {
  color: var(--zs-primary);
  font-weight: 600;
}

/* 光污染地图入口 */
.light-entry {
  display: flex;
  align-items: center;
  gap: 12rpx;
  background: linear-gradient(135deg, #141a2c 0%, #22335e 100%);
  border: 1rpx solid rgba(108, 155, 255, 0.28);
  border-radius: 14rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
  cursor: pointer;
}
.light-entry-icon {
  color: #9db4ff;
}
.light-entry-text {
  flex: 1;
  font-size: 28rpx;
  color: #e9ecf5;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.light-entry-arrow {
  color: #aab2cc;
}

.section {
  margin-bottom: 32rpx;
}
.section-head {
  display: flex;
  align-items: baseline;
  gap: 16rpx;
  margin-bottom: 16rpx;
}
.section-title {
  font-size: 32rpx;
  font-weight: 700;
  color: var(--zs-text-1);
}
.section-sub {
  font-size: 22rpx;
  color: var(--zs-text-3);
}

.layer-bar {
  white-space: nowrap;
  width: 100%;
  margin-bottom: 16rpx;
}
.layer-row {
  display: inline-flex;
  gap: 14rpx;
}
.layer-chip {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  border-radius: 12rpx;
  padding: 12rpx 26rpx;
  cursor: pointer;
}
.layer-chip.active {
  background: var(--zs-primary);
  border-color: var(--zs-primary);
}
.layer-chip.active .chip-text {
  color: #fff;
}
.chip-text {
  font-size: 26rpx;
  color: var(--zs-text-2);
}
.chip-badge {
  font-size: 20rpx;
  color: var(--zs-warn);
}

.info-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8rpx 8rpx 16rpx;
}
.info-text {
  font-size: 24rpx;
  color: var(--zs-text-2);
}
.info-date {
  font-size: 24rpx;
  color: var(--zs-primary);
  font-weight: 600;
}

.map-wrap {
  position: relative;
  height: 640rpx;
  background: #10141f;
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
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
  border-radius: 8rpx;
  padding: 6rpx 14rpx;
  z-index: 5;
}
.gesture-hint-text {
  color: #aab2cc;
  font-size: 20rpx;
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

.single-img-wrap {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.single-img {
  width: 100%;
  height: 100%;
  /* 拖动跟手，缩放轻微过渡；用短过渡兼顾两者 */
  transition: transform 0.08s linear;
}

.tile-grid {
  position: absolute;
  left: 50%;
  top: 50%;
  /* 中心瓦片对齐到容器中心：(SPAN*TILE) 偏移 */
  margin-left: -256px; /* -(SPAN*TILE) */
  margin-top: -256px;
}
.tile {
  position: absolute;
}

.legend {
  position: absolute;
  left: 16rpx;
  bottom: 16rpx;
  background: rgba(0, 0, 0, 0.6);
  border-radius: 8rpx;
  padding: 8rpx 14rpx;
}
.legend-text {
  color: #e9ecf5;
  font-size: 20rpx;
}

/* 缩放控制条 */
.zoom-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  margin-top: 20rpx;
}
.zoom-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 76rpx;
  height: 76rpx;
  border-radius: 12rpx;
  background: var(--zs-card);
  border: 1rpx solid var(--zs-line-strong);
  padding: 0;
  margin: 0;
  color: var(--zs-primary);
  line-height: 1;
  cursor: pointer;
}
.zoom-btn::after {
  border: none;
}
.zoom-btn.reset {
  width: auto;
  border-radius: 12rpx;
  padding: 0 24rpx;
  gap: 8rpx;
  color: var(--zs-text-2);
}
.reset-text {
  font-size: 24rpx;
  color: var(--zs-text-2);
}
.zoom-level {
  font-size: 28rpx;
  font-weight: 600;
  min-width: 64rpx;
  text-align: center;
  color: var(--zs-text-1);
}

.global-wrap {
  position: relative;
  height: 640rpx;
  background: #10141f;
  border: 1rpx solid var(--zs-line);
  border-radius: 16rpx;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
}
.global-wrap:active {
  cursor: grabbing;
}
.global-img {
  width: 100%;
  height: 100%;
  transition: transform 0.08s linear;
}

.tip-note {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin-top: 8rpx;
  padding: 20rpx 24rpx;
  background: var(--zs-primary-soft);
  border: 1rpx solid var(--zs-line);
  border-radius: 14rpx;
  font-size: 22rpx;
  color: var(--zs-text-2);
}
</style>
