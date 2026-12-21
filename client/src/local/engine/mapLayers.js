/**
 * local/engine/mapLayers.js —— 本机离线模式的云图图层服务
 *
 * 设计思路：
 *  - 后端模式下云图图片经 /api/map/tile、/api/map/nsmc、/api/map/global 代理并落盘缓存；
 *    本机离线模式没有后端，因此图层直接返回上游真实地址，由 WebView 的 <image> 加载
 *    （<image> 不受 CORS 限制，GIBS 本身也返回 Access-Control-Allow-Origin: *）；
 *  - 中央气象台 / 国家卫星气象中心（NSMC）的 XML 探测接口不支持跨域且返回 418，NICT 的
 *    latest.json 也未开放跨域，故本机模式只保留 NASA GIBS：
 *      · 中国区：红外云图、真彩色（WMTS 瓦片，3×3 网格拼接）
 *      · 全球区：红外云图（WMS 单张整图，1024×1024）
 *  - 日期探测用 Image 对象加载一张 z=1 的小瓦片（onload/onerror），不依赖 fetch，天然绕开跨域。
 */
import { config } from '../config.js'

const GIBS_LAYERS = [
  {
    id: 'himawari_ir',
    name: '红外云图（向日葵 8 号）',
    shortName: '红外云图',
    kind: 'infrared',
    source: 'NASA GIBS',
    region: 'china',
    tile: true,
    matrixSet: 'Level6',
    tileMatrixSet: 'GoogleMapsCompatible_Level6',
    urlTemplate:
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/{date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
    ext: 'png',
    maxZoom: 6,
    legend: '色阶：白=冷云顶，黑=暖地表',
    timeStep: '10min',
    probeMaxBackDays: 5,
  },
  {
    id: 'viirs_truecolor',
    name: '真彩色（VIIRS 卫星）',
    shortName: '真彩色',
    kind: 'truecolor',
    source: 'NASA GIBS',
    region: 'china',
    tile: true,
    matrixSet: 'Level9',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    urlTemplate:
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg',
    ext: 'jpeg',
    maxZoom: 9,
    legend: '真实地表色彩，白天可见',
    timeStep: 'daily',
    probeMaxBackDays: 10,
  },
]

function gibsDates() {
  const now = new Date()
  const toUtcDate = (d) => d.toISOString().slice(0, 10)
  return {
    latest: toUtcDate(now),
    previous: toUtcDate(new Date(now.getTime() - 24 * 3600 * 1000)),
  }
}

/** 用 Image 对象探测某张图片是否可加载（不触发跨域限制，超时即视为不可用） */
function probeImage(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(false)
      return
    }
    const img = new Image()
    let done = false
    const finish = (ok) => {
      if (done) return
      done = true
      img.onload = null
      img.onerror = null
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    img.onload = () => {
      clearTimeout(timer)
      finish(true)
    }
    img.onerror = () => {
      clearTimeout(timer)
      finish(false)
    }
    img.src = url
  })
}

/** 探测 GIBS 图层最近可用日期：用 z=1 小瓦片逐日回退 */
async function probeGibsDate(layer, startDate, maxBackDays = 15) {
  if (config.disableExternal) return null
  const start = new Date(startDate + 'T00:00:00Z')
  for (let i = 0; i <= maxBackDays; i++) {
    const d = new Date(start.getTime() - i * 24 * 3600 * 1000)
    const date = d.toISOString().slice(0, 10)
    const url = layer.urlTemplate
      .replace('{date}', date)
      .replace('{z}', '1')
      .replace('{y}', '0')
      .replace('{x}', '1')
    if (await probeImage(url, 2500)) return date
  }
  return null
}

/** GIBS WMS 全球整图地址（EPSG:4326 等经纬度投影，1024×1024） */
function gibsWmsGlobalUrl(date) {
  const qs = [
    'SERVICE=WMS',
    'REQUEST=GetMap',
    'VERSION=1.1.1',
    'LAYERS=Himawari_AHI_Band13_Clean_Infrared',
    'STYLES=',
    'FORMAT=image/png',
    'TRANSPARENT=false',
    'HEIGHT=1024',
    'WIDTH=1024',
    'SRS=EPSG:4326',
    'BBOX=-180,-90,180,90',
    `TIME=${date}`,
  ].join('&')
  return `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${qs}`
}

let layersCache = { expiresAt: 0, payload: null }
const LAYERS_CACHE_TTL = 60 * 60 * 1000

/** 生成图层列表（与后端 /api/map/layers 返回结构一致，前端页面无需改动） */
export async function getMapLayers() {
  const now = Date.now()
  if (layersCache.payload && layersCache.expiresAt > now) return layersCache.payload

  const dates = gibsDates()
  const giibs = await Promise.all(
    GIBS_LAYERS.map(async (l) => {
      const availableDate = await probeGibsDate(l, dates.latest, l.probeMaxBackDays || 15)
      const date = availableDate || dates.previous
      return {
        ...l,
        date,
        urlTemplate: l.urlTemplate.replace('{date}', date),
        available: !!availableDate,
        availableDates: [dates.previous, dates.latest],
      }
    })
  )

  // 全球整图：用红外云图的 WMS 接口取一张覆盖全球的图（实时性最好）
  const irDate = (giibs.find((l) => l.id === 'himawari_ir') || {}).date || dates.previous
  const globalLayers = [
    {
      id: 'gibs_global_ir',
      name: '全球红外云图（向日葵 8 号）',
      shortName: '全球红外',
      kind: 'infrared',
      source: 'NASA GIBS',
      region: 'global',
      url: gibsWmsGlobalUrl(irDate),
      time: irDate,
      available: !config.disableExternal,
      tile: false,
      legend: '向日葵 8 号全圆盘红外云图（全球视角）',
    },
  ]

  const payload = {
    generated_at: new Date(now).toISOString(),
    dates,
    layers: [...giibs, ...globalLayers],
  }
  layersCache = { expiresAt: now + LAYERS_CACHE_TTL, payload }
  return payload
}
