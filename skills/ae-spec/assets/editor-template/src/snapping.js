/**
 * 吸附与对齐参考线（纯函数，无框架依赖）
 *
 * 复刻 Figma 的 Smart Guides：拖动时自动吸附到
 *   - 页面左 / 中 / 右、上 / 中 / 下；
 *   - 其它元素的左 / 中 / 右、上 / 中 / 下。
 * 命中阈值按屏幕像素折算（缩放后手感一致），并返回需要绘制的参考线。
 */

/** 收集可吸附的坐标 */
export function collectSnapTargets(elements, excludeIds, page) {
  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds : [])
  const pageW = Number(page && page.width) || 0
  const pageH = Number(page && page.height) || 0
  const x = []
  const y = []

  if (pageW) {
    x.push({ pos: 0, kind: 'page' }, { pos: Math.round(pageW / 2), kind: 'page' }, { pos: pageW, kind: 'page' })
  }
  if (pageH) {
    y.push({ pos: 0, kind: 'page' }, { pos: Math.round(pageH / 2), kind: 'page' }, { pos: pageH, kind: 'page' })
  }

  for (const el of Array.isArray(elements) ? elements : []) {
    // 隐藏元素不在画布上，不能产生看得见的吸附参考线
    if (!el || excluded.has(el.id) || el.hidden) continue
    const left = Number(el.x) || 0
    const top = Number(el.y) || 0
    const w = Number(el.w) || 0
    const h = Number(el.h) || 0
    x.push({ pos: left, kind: 'element' }, { pos: Math.round(left + w / 2), kind: 'element' }, { pos: left + w, kind: 'element' })
    y.push({ pos: top, kind: 'element' }, { pos: Math.round(top + h / 2), kind: 'element' }, { pos: top + h, kind: 'element' })
  }
  return { x, y }
}

/**
 * 计算吸附位移。
 * @param {{x:number,y:number,w:number,h:number}} bounds 正在拖动的包围盒
 * @param {{x:Array,y:Array}} targets 可吸附坐标
 * @param {number} threshold 命中阈值（页面坐标）
 * @returns {{dx:number,dy:number,guides:{axis:'x'|'y',pos:number,kind:string}[]}}
 */
export function snapBounds(bounds, targets, threshold = 6) {
  const list = targets || { x: [], y: [] }
  const edgesX = [bounds.x, bounds.x + bounds.w / 2, bounds.x + bounds.w]
  const edgesY = [bounds.y, bounds.y + bounds.h / 2, bounds.y + bounds.h]

  const best = (edges, candidates, limit) => {
    let found = null
    for (const candidate of candidates || []) {
      for (const edge of edges) {
        const delta = candidate.pos - edge
        if (Math.abs(delta) > limit) continue
        if (!found || Math.abs(delta) < Math.abs(found.delta)) found = { delta, pos: candidate.pos, kind: candidate.kind }
      }
    }
    return found
  }

  const snapX = best(edgesX, list.x, threshold)
  const snapY = best(edgesY, list.y, threshold)
  const guides = []
  if (snapX) guides.push({ axis: 'x', pos: snapX.pos, kind: snapX.kind })
  if (snapY) guides.push({ axis: 'y', pos: snapY.pos, kind: snapY.kind })

  return {
    dx: snapX ? Math.round(snapX.delta) : 0,
    dy: snapY ? Math.round(snapY.delta) : 0,
    guides,
  }
}
