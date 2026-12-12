/**
 * 组合（group）与整页复制（纯函数，无框架依赖）
 *
 * 语义：
 *   - 元素带 `groupId` 即属于同一组合；点选任一成员等于选中整个组合；
 *   - 未组合时只操作单个元素——面板与内部按钮各自独立；
 *   - 组合可以整体复制、移动、微调、删除，粘贴后组合关系保留但成员 id 全部换新；
 *   - 一个元素只能属于一个组合（扁平结构，不做嵌套），保证行为可预测。
 */

import { newId } from './model.js'
import { normalizePresent } from './constants.js'

/** 当前页面里同组合的全部成员 id（未组合时只有自己） */
export function groupMemberIds(elements, elementId) {
  const list = Array.isArray(elements) ? elements : []
  const target = list.find((el) => el && el.id === elementId)
  if (!target) return []
  if (!target.groupId) return [target.id]
  return list.filter((el) => el && el.groupId === target.groupId).map((el) => el.id)
}

/** 把一批 id 展开成「含被选中元素所属组合的全部成员」 */
export function expandSelectionToGroups(elements, ids) {
  const list = Array.isArray(elements) ? elements : []
  const picked = new Set(Array.isArray(ids) ? ids.filter(Boolean) : [])
  const out = new Set()
  for (const id of picked) out.add(id)
  for (const el of list) {
    if (el && el.groupId && picked.has(el.id)) out.add(el.id)
  }
  // 第二遍：同一组合里未被直接点到的成员也纳入
  const groups = new Set(list.filter((el) => el && el.groupId && picked.has(el.id)).map((el) => el.groupId))
  for (const el of list) {
    if (el && el.groupId && groups.has(el.groupId)) out.add(el.id)
  }
  return [...out]
}

/** 把选中的元素合成一个新组合；少于 2 个元素时不做任何事 */
export function groupSelected(elements, ids, groupId = newId('grp')) {
  const list = Array.isArray(elements) ? elements : []
  const picked = new Set(Array.isArray(ids) ? ids.filter(Boolean) : [])
  if (picked.size < 2) return { elements: list, groupId: '', changed: false }
  return {
    groupId,
    changed: true,
    elements: list.map((el) => (el && picked.has(el.id) ? { ...el, groupId } : el)),
  }
}

/** 解散选中元素涉及的全部组合 */
export function ungroupSelected(elements, ids) {
  const list = Array.isArray(elements) ? elements : []
  const picked = new Set(Array.isArray(ids) ? ids.filter(Boolean) : [])
  const groups = new Set(list.filter((el) => el && el.groupId && picked.has(el.id)).map((el) => el.groupId))
  if (!groups.size) return { elements: list, changed: false }
  return {
    changed: true,
    elements: list.map((el) => {
      if (!el || !el.groupId || !groups.has(el.groupId)) return el
      const next = { ...el }
      delete next.groupId
      return next
    }),
  }
}

/**
 * 复制一批元素并保留组合关系：整体平移，成员 id 与组合 id 全部换新。
 * @returns {object[]} 可直接追加到页面的新元素
 */
export function cloneElementsWithGroups(elements, options = {}) {
  const list = Array.isArray(elements)
    ? elements.filter((element) => element && typeof element === 'object' && !Array.isArray(element))
    : []
  const dx = Number(options.dx) || 0
  const dy = Number(options.dy) || 0
  const pageW = Number(options.page && options.page.width) || 0
  const pageH = Number(options.page && options.page.height) || 0
  /** 旧组合 id → 新组合 id，保证复制出来的组合是独立的一组 */
  const groupMap = new Map()

  return list.map((element) => {
    const clone = JSON.parse(JSON.stringify(element))
    clone.id = newId(element.kind === 'image' ? 'img' : 'el')
    clone.x = Math.round((Number(element.x) || 0) + dx)
    clone.y = Math.round((Number(element.y) || 0) + dy)
    if (clone.groupId) {
      if (!groupMap.has(clone.groupId)) groupMap.set(clone.groupId, newId('grp'))
      clone.groupId = groupMap.get(clone.groupId)
    }
    if (Array.isArray(clone.hotspots)) {
      clone.hotspots = clone.hotspots.map((hotspot) => ({ ...hotspot, id: newId('hs') }))
    }
    if (pageW) clone.x = Math.min(Math.max(0, clone.x), Math.max(0, pageW - (Number(clone.w) || 0)))
    if (pageH) clone.y = Math.min(Math.max(0, clone.y), Math.max(0, pageH - (Number(clone.h) || 0)))
    return clone
  })
}

/**
 * 整页复制：页属性照抄，元素全部换 id，组合关系重建，页面名加「副本」。
 * @returns {{page:object, sourcePageId:string}}
 */
export function clonePage(page, options = {}) {
  const source = page && typeof page === 'object' ? page : {}
  const elements = cloneElementsWithGroups(source.elements || [], { page: source })
  const name = options.name || `${source.name || '页面'} 副本`
  return {
    page: {
      id: options.id || newId('page'),
      name,
      width: Number(source.width) || 1440,
      height: Number(source.height) || 900,
      theme: source.theme === 'dark' ? 'dark' : 'light',
      bg: typeof source.bg === 'string' && source.bg.trim() ? source.bg : 'light',
      present: normalizePresent(source.present),
      elements,
    },
    sourcePageId: source.id || '',
  }
}

/** 页面快照（写进剪贴板，供「粘贴页面」还原） */
export function pageSnapshot(page) {
  if (!page) return null
  return JSON.parse(JSON.stringify({
    name: page.name,
    width: page.width,
    height: page.height,
    theme: page.theme,
    bg: page.bg,
    present: page.present,
    elements: Array.isArray(page.elements) ? page.elements : [],
  }))
}
