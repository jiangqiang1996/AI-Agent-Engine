/**
 * 选择集合（纯函数，无框架依赖）
 *
 * 复刻 Figma 的选择语义：
 *   - 普通点击：重置为这一个（若属于组合则选中整组）；
 *   - Shift + 点击：增减单个元素（组合整体进出）；
 *   - 在空白处拖拽：框选；
 *   - Ctrl/Cmd + A：全选；
 *   - Tab / Shift+Tab：按层叠顺序轮换选中；
 *   - 双击组合内的元素：进入组合，只选中这一个子元素。
 */

import { expandSelectionToGroups, groupMemberIds } from './grouping.js'

/** 选中单个元素（含其所在组合的成员） */
export function selectSingle(elements, id) {
  if (!id) return []
  return expandSelectionToGroups(elements, [id])
}

/** 全选当前页元素（组合会自然展开） */
export function selectAll(elements) {
  const list = Array.isArray(elements) ? elements.filter(Boolean) : []
  return list.map((el) => el.id)
}

/** 按层叠顺序取下一个 / 上一个元素 id */
export function cycleSelection(elements, currentIds, direction = 1) {
  const list = Array.isArray(elements) ? elements.filter(Boolean) : []
  if (!list.length) return ''
  const picked = Array.isArray(currentIds) ? currentIds : []
  const lastId = picked.length ? picked[picked.length - 1] : ''
  const index = list.findIndex((el) => el.id === lastId)
  const step = direction < 0 ? -1 : 1
  const nextIndex = index < 0 ? (step > 0 ? 0 : list.length - 1) : (index + step + list.length) % list.length
  return list[nextIndex].id
}

/** 框选命中的元素 id */
export function marqueeSelection(elements, rect, isIntersect) {
  const list = Array.isArray(elements) ? elements.filter(Boolean) : []
  if (!rect) return []
  const hit = typeof isIntersect === 'function' ? isIntersect : () => false
  return list
    .filter((el) => hit(rect, { x: Number(el.x) || 0, y: Number(el.y) || 0, w: Number(el.w) || 0, h: Number(el.h) || 0 }))
    .map((el) => el.id)
}

/**
 * Esc 的选择回退：深选组合里的单个成员时回到整组，否则清空。
 * @returns {string[]} 下一组选中 id（空数组表示取消选择）
 */
export function escapeSelection(elements, ids) {
  const picked = Array.isArray(ids) ? ids.filter(Boolean) : []
  if (picked.length === 1) {
    const members = groupMemberIds(elements, picked[0])
    if (members.length > 1) return members
  }
  return []
}

/** 已选元素（保持页面层叠顺序） */
export function selectedElements(elements, ids) {
  const picked = new Set(Array.isArray(ids) ? ids : [])
  return (Array.isArray(elements) ? elements : []).filter((el) => el && picked.has(el.id))
}

/** 选中集合是否全部属于同一组合（且组合成员被完整选中） */
export function isWholeGroupSelected(elements, ids) {
  const list = Array.isArray(elements) ? elements : []
  const picked = new Set(Array.isArray(ids) ? ids : [])
  if (!picked.size) return false
  const groups = new Set()
  for (const el of list) {
    if (!el || !picked.has(el.id)) continue
    if (!el.groupId) return false
    groups.add(el.groupId)
  }
  if (groups.size !== 1) return false
  const groupId = [...groups][0]
  const members = list.filter((el) => el && el.groupId === groupId)
  return members.length === picked.size && members.every((el) => picked.has(el.id))
}
