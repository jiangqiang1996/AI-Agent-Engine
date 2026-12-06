/**
 * 画布几何运算（纯函数，无框架依赖）
 *
 * 拖动、缩放、框选都走这里的数学，编辑器只负责接事件与渲染，
 * 因此这些行为可以脱离浏览器单测。
 */

/** 最小尺寸：再小就点不中了 */
export const MIN_SIZE = 16

/** 手柄是否落在左/右/上/下边 */
export function handleTouches(mode) {
  const m = String(mode || '')
  return {
    left: m.includes('w'),
    right: m.includes('e'),
    top: m.includes('n'),
    bottom: m.includes('s'),
  }
}

/**
 * 按手柄方向缩放矩形。
 * @param {{x:number,y:number,w:number,h:number}} start 起始矩形
 * @param {string} mode 手柄方位：nw / n / ne / w / e / sw / s / se
 * @param {number} dx 页面坐标位移
 * @param {number} dy
 * @param {{keepRatio?:boolean, minSize?:number}} [options] keepRatio 对应「按住 Shift 等比缩放」
 */
export function resizeBounds(start, mode, dx, dy, options = {}) {
  const minSize = Math.max(4, Number(options.minSize) || MIN_SIZE)
  const touch = handleTouches(mode)
  const x = Number(start.x) || 0
  const y = Number(start.y) || 0
  const w = Math.max(minSize, Number(start.w) || minSize)
  const h = Math.max(minSize, Number(start.h) || minSize)

  let left = x
  let top = y
  let right = x + w
  let bottom = y + h

  if (touch.left) left = Math.min(x + dx, right - minSize)
  if (touch.right) right = Math.max(x + w + dx, left + minSize)
  if (touch.top) top = Math.min(y + dy, bottom - minSize)
  if (touch.bottom) bottom = Math.max(y + h + dy, top + minSize)

  let next = { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) }

  if (options.keepRatio) {
    const ratio = w / h
    const targetW = next.w
    const targetH = next.h
    // 以变化更大的方向为准，另一边按原比例推导；再按手柄朝向决定锚点
    if (Math.abs(targetW - w) >= Math.abs(targetH - h)) {
      next.h = Math.max(minSize, Math.round(targetW / ratio))
    } else {
      next.w = Math.max(minSize, Math.round(targetH * ratio))
    }
    if (touch.left) next.x = Math.round(right - next.w)
    if (touch.top) next.y = Math.round(bottom - next.h)
  }

  return next
}

/** 由两个点构造规范化矩形（框选用） */
export function rectFromPoints(a, b) {
  const x1 = Number(a && a.x) || 0
  const y1 = Number(a && a.y) || 0
  const x2 = Number(b && b.x) || 0
  const y2 = Number(b && b.y) || 0
  return {
    x: Math.round(Math.min(x1, x2)),
    y: Math.round(Math.min(y1, y2)),
    w: Math.round(Math.abs(x2 - x1)),
    h: Math.round(Math.abs(y2 - y1)),
  }
}

/** 两个矩形是否相交（框选命中判定；允许完全包含） */
export function rectsIntersect(a, b) {
  if (!a || !b) return false
  const ax2 = a.x + a.w
  const ay2 = a.y + a.h
  const bx2 = b.x + b.w
  const by2 = b.y + b.h
  return a.x < bx2 && ax2 > b.x && a.y < by2 && ay2 > b.y
}

/** 一组元素的外接矩形 */
export function boundsOf(list) {
  const items = (Array.isArray(list) ? list : []).filter(Boolean)
  if (!items.length) return null
  const left = Math.min(...items.map((el) => Number(el.x) || 0))
  const top = Math.min(...items.map((el) => Number(el.y) || 0))
  const right = Math.max(...items.map((el) => (Number(el.x) || 0) + (Number(el.w) || 0)))
  const bottom = Math.max(...items.map((el) => (Number(el.y) || 0) + (Number(el.h) || 0)))
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** 把矩形限制在页面内 */
export function clampToPage(bounds, page) {
  const pageW = Number(page && page.width) || 0
  const pageH = Number(page && page.height) || 0
  if (!pageW || !pageH) return bounds
  const w = Math.min(Number(bounds.w) || 0, pageW)
  const h = Math.min(Number(bounds.h) || 0, pageH)
  return {
    ...bounds,
    w,
    h,
    x: Math.max(0, Math.min(Number(bounds.x) || 0, pageW - w)),
    y: Math.max(0, Math.min(Number(bounds.y) || 0, pageH - h)),
  }
}

/**
 * 在页面里找一个不与现有元素重叠的落点（新增元素时使用）。
 *
 * 先试期望位置；被占用时，从「现有元素的下方 / 右侧 / 原点」组合出的候选点里，
 * 选离期望位置最近且完全放得进页面的一个。找不到时返回期望位置（夹在页面内）。
 */
export function findFreeSpot(bounds, obstacles, page, options = {}) {
  const gap = Math.max(0, Number(options.gap) || 12)
  const wanted = clampToPage({
    x: Number(bounds && bounds.x) || 0,
    y: Number(bounds && bounds.y) || 0,
    w: Math.max(1, Number(bounds && bounds.w) || 1),
    h: Math.max(1, Number(bounds && bounds.h) || 1),
  }, page)
  const list = (Array.isArray(obstacles) ? obstacles : []).filter(Boolean)
  const free = (rect) => !list.some((item) => {
    const ox = Number(item.x) || 0
    const oy = Number(item.y) || 0
    const ow = Number(item.w) || 0
    const oh = Number(item.h) || 0
    return rect.x < ox + ow + gap
      && rect.x + rect.w + gap > ox
      && rect.y < oy + oh + gap
      && rect.y + rect.h + gap > oy
  })
  if (free(wanted)) return wanted

  const xs = new Set([wanted.x, 0])
  const ys = new Set([wanted.y, 0])
  for (const item of list) {
    const ox = Number(item.x) || 0
    const oy = Number(item.y) || 0
    xs.add(ox)
    xs.add(ox + (Number(item.w) || 0) + gap)
    ys.add(oy)
    ys.add(oy + (Number(item.h) || 0) + gap)
  }
  const candidates = []
  for (const y of ys) {
    for (const x of xs) {
      const rect = clampToPage({ x, y, w: wanted.w, h: wanted.h }, page)
      if (rect.x !== x || rect.y !== y) continue
      if (free(rect)) candidates.push(rect)
    }
  }
  candidates.sort((a, b) => {
    const da = (a.x - wanted.x) ** 2 + (a.y - wanted.y) ** 2
    const db = (b.x - wanted.x) ** 2 + (b.y - wanted.y) ** 2
    return da - db
  })
  return candidates[0] || wanted
}

/**
 * 缩放手柄拖出的矩形限制在页面内：夹住正在移动的边，固定边保持不动。
 * 例如拖右下角超出页面时只截短宽高；拖左上角超出时把起点推到 0 并缩减尺寸。
 */
export function clampResized(bounds, page, mode) {
  const pageW = Number(page && page.width) || 0
  const pageH = Number(page && page.height) || 0
  if (!pageW || !pageH) return bounds
  const touch = handleTouches(mode)
  let { x, y, w, h } = bounds
  if (x < 0) {
    if (touch.left) w += x
    x = 0
  }
  if (y < 0) {
    if (touch.top) h += y
    y = 0
  }
  if (touch.right && x + w > pageW) w = pageW - x
  if (touch.bottom && y + h > pageH) h = pageH - y
  // 固定边本身就在页面外时整体平移收进页面（避免出现负坐标）
  if (x + w > pageW) x = Math.max(0, pageW - w)
  if (y + h > pageH) y = Math.max(0, pageH - h)
  return { x, y, w: Math.max(MIN_SIZE, Math.round(w)), h: Math.max(MIN_SIZE, Math.round(h)) }
}
