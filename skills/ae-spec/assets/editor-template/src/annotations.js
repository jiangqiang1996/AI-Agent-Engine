/**
 * 批注与锚点的同步（纯函数，无框架依赖）
 *
 * 批注通过 `targetId` 绑定元素 / 页面 / 章节 / 区块。锚点被删除后，
 * 批注不应变成「孤立批注」继续挂在清单里——删除锚点的同一个变更里就把它一并删掉，
 * 这样撤销时锚点与批注一起回来，重做时一起消失，不会出现半截状态。
 */

/** 从批注数组里剔除锚点已删除的条目 */
export function pruneAnnotations(annotations, removedIds) {
  const list = Array.isArray(annotations) ? annotations : []
  const gone = new Set((Array.isArray(removedIds) ? removedIds : [removedIds]).filter(Boolean))
  if (!gone.size) return list
  return list.filter((annotation) => annotation && !gone.has(annotation.targetId))
}

/** 删除页面前收集「这一页 + 它的全部元素」的 id */
export function pageTargetIds(page) {
  if (!page || typeof page !== 'object') return []
  const ids = [page.id]
  for (const element of Array.isArray(page.elements) ? page.elements : []) {
    if (element && element.id) ids.push(element.id)
  }
  return ids.filter(Boolean)
}
