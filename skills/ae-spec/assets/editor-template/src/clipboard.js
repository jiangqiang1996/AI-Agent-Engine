/**
 * 元素剪贴板与排列（纯函数，无框架依赖）
 *
 * 复制走**内部剪贴板**，同时尽力写进系统剪贴板（带格式标记，跨标签页也能粘）。
 * 粘贴统一委托 `grouping.cloneElementsWithGroups`：重新生成 id、保留组合关系、整体错开位置。
 *
 * 剪贴板载荷支持两种粒度：
 *   - `elements`：若干元素（单个组件、多选、或一个组合）；
 *   - `page`：整页快照，用于「粘贴为一页」。
 */

import { cloneElementsWithGroups } from './grouping.js'

const PAYLOAD_FLAG = 1
/** 内部剪贴板默认粘贴偏移（避免粘贴件完全压住原件） */
const PASTE_OFFSET = 24

/**
 * 把一组元素贴到某个页面：重新分配 id、整体偏移、保留组合，并限制在页面内。
 * @returns {object[]} 新元素数组
 */
export function pasteElements(elements, page, options = {}) {
  const list = Array.isArray(elements) ? elements.filter(Boolean) : []
  if (!list.length) return []
  const dx = options.dx == null ? PASTE_OFFSET : Number(options.dx) || 0
  const dy = options.dy == null ? PASTE_OFFSET : Number(options.dy) || 0
  return cloneElementsWithGroups(list, { dx, dy, page })
}

/** 把元素对齐到页面：left / center / right / top / middle / bottom */
export function alignElement(element, page, mode) {
  if (!element || !page) return null
  const pageW = Number(page.width) || 0
  const pageH = Number(page.height) || 0
  const patch = {}
  if (mode === 'left') patch.x = 0
  if (mode === 'center') patch.x = Math.max(0, Math.round((pageW - (Number(element.w) || 0)) / 2))
  if (mode === 'right') patch.x = Math.max(0, pageW - (Number(element.w) || 0))
  if (mode === 'top') patch.y = 0
  if (mode === 'middle') patch.y = Math.max(0, Math.round((pageH - (Number(element.h) || 0)) / 2))
  if (mode === 'bottom') patch.y = Math.max(0, pageH - (Number(element.h) || 0))
  return { ...element, ...patch }
}

/** 层叠顺序：同页元素数组里前移 / 后移 */
export function reorderElement(elements, elementId, direction) {
  const list = Array.isArray(elements) ? [...elements] : []
  const index = list.findIndex((el) => el && el.id === elementId)
  if (index < 0) return list
  const target = direction === 'front' ? list.length - 1 : direction === 'back' ? 0 : index + (direction === 'forward' ? 1 : -1)
  if (target === index || target < 0 || target >= list.length) return list
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  return list
}

/** 剪贴板载荷 → 文本（带格式标记，外部内容不会被误当作元素） */
export function serializeClipboard(payload) {
  const elements = Array.isArray(payload && payload.elements) ? payload.elements : []
  const page = payload && payload.page ? payload.page : null
  return JSON.stringify({ aeSpec: PAYLOAD_FLAG, elements, page })
}

/**
 * 剪贴板文本 → 载荷。
 * @returns {{elements:object[], page:object|null}|null}
 */
export function parseClipboard(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  let data
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (!data || data.aeSpec !== PAYLOAD_FLAG) return null
  const elements = Array.isArray(data.elements) ? data.elements.filter((el) => el && el.kind) : []
  const page = data.page && Array.isArray(data.page.elements) ? data.page : null
  if (!elements.length && !page) return null
  return { elements, page }
}
