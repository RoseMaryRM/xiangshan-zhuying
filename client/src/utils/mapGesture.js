/**
 * utils/mapGesture.js —— 地图手势缩放 / 拖动工具（双端通用）
 *
 * 统一处理移动端（touch）与桌面端（mouse/wheel）的地图交互：
 *  - 单指 / 鼠标拖动 → 平移（回调 onPan(dx, dy)）
 *  - 双指捏合 / 鼠标滚轮 → 缩放（回调 onZoom(scale, center)）
 *  - 双击 / 双指点击 → 快速放大（回调 onDoubleTap()）
 *
 * 用法：在页面里调用 createMapGesture({ onPan, onZoom, onDoubleTap })，
 * 得到 { touchstart, touchmove, touchend, mousedown, wheel } 事件处理器，
 * 绑定到地图容器上即可。
 */

export function createMapGesture(handlers = {}) {
  const { onPan, onZoom, onDoubleTap } = handlers

  // 触摸状态
  let touches = [] // 当前触点快照
  let pinchDist = 0 // 上一次双指间距
  let lastTapTime = 0
  let lastTapPos = null

  // 鼠标拖动状态
  let dragging = false
  let lastMouse = null

  // ---------------------------------------------------------------- 触摸事件

  function touchstart(e) {
    const list = (e.touches || []).map((t) => ({ x: t.clientX, y: t.clientY }))
    touches = list
    if (list.length === 2) {
      pinchDist = dist(list[0], list[1])
    }
    // 双击检测
    if (list.length === 1) {
      const now = Date.now()
      const p = list[0]
      if (lastTapPos && now - lastTapTime < 300 && Math.abs(p.x - lastTapPos.x) < 20 && Math.abs(p.y - lastTapPos.y) < 20) {
        if (onDoubleTap) onDoubleTap(p)
        lastTapTime = 0
        lastTapPos = null
      } else {
        lastTapTime = now
        lastTapPos = p
      }
    }
  }

  function touchmove(e) {
    const list = (e.touches || []).map((t) => ({ x: t.clientX, y: t.clientY }))
    if (!touches.length) {
      touches = list
      return
    }
    const prev = touches
    touches = list

    if (list.length === 2 && prev.length === 2) {
      // 双指捏合缩放：间距变化超过阈值才触发一级，避免高频震荡
      const d = dist(list[0], list[1])
      const ratio = d / (pinchDist || d)
      const cx = (list[0].x + list[1].x) / 2
      const cy = (list[0].y + list[1].y) / 2
      if (ratio > 1.12) {
        if (onZoom) onZoom(1.1, { x: cx, y: cy }) // 放大
        pinchDist = d
      } else if (ratio < 0.88) {
        if (onZoom) onZoom(0.9, { x: cx, y: cy }) // 缩小
        pinchDist = d
      }
    } else if (list.length === 1 && prev.length === 1) {
      // 单指拖动
      const dx = list[0].x - prev[0].x
      const dy = list[0].y - prev[0].y
      if (onPan) onPan(dx, dy)
    }
  }

  function touchend(e) {
    const remaining = (e.touches || []).length
    if (remaining === 0) {
      touches = []
      pinchDist = 0
    } else if (remaining === 1) {
      touches = (e.touches || []).map((t) => ({ x: t.clientX, y: t.clientY }))
      pinchDist = 0
    }
  }

  // ---------------------------------------------------------------- 鼠标事件（桌面端）

  function mousedown(e) {
    dragging = true
    lastMouse = { x: e.clientX, y: e.clientY }
  }

  function mousemove(e) {
    if (!dragging || !lastMouse) return
    const dx = e.clientX - lastMouse.x
    const dy = e.clientY - lastMouse.y
    lastMouse = { x: e.clientX, y: e.clientY }
    if (onPan) onPan(dx, dy)
  }

  function mouseup() {
    dragging = false
    lastMouse = null
  }

  function mouseleave() {
    dragging = false
    lastMouse = null
  }

  // 鼠标滚轮缩放（上滚放大、下滚缩小）
  function wheel(e) {
    // 兼容不同环境下的滚轮事件对象：
    //  - 原生 H5：e.deltaY（下滚为正，上滚为负）
    //  - 部分浏览器/封装：e.wheelDelta（上滚为正，下滚为负，符号与 deltaY 相反）
    //  - uni-app/微信风格：e.detail（上滚为正、下滚为负）
    // 统一为一个带符号的「滚动量」，约定：向下滚为正，向上滚为负。
    let delta = 0
    if (typeof e.deltaY === 'number') {
      delta = e.deltaY
    } else if (typeof e.wheelDelta === 'number') {
      delta = -e.wheelDelta
    } else if (typeof e.detail === 'number') {
      delta = -e.detail
    }
    if (!delta) return
    // 向下滚(delta>0) → factor<1（缩小）；向上滚(delta<0) → factor>1（放大）
    const factor = delta > 0 ? 0.9 : 1.1
    if (onZoom) onZoom(factor, { x: e.clientX, y: e.clientY })
  }

  // 键盘缩放：1 放大、2 缩小（桌面端 H5 / Windows EXE）
  function keydown(e) {
    const key = e.key != null ? String(e.key) : e.keyCode
    if (key === '1') {
      if (onZoom) onZoom(1.1, null)
    } else if (key === '2') {
      if (onZoom) onZoom(0.9, null)
    }
  }

  return { touchstart, touchmove, touchend, mousedown, mousemove, mouseup, mouseleave, wheel, keydown }
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
