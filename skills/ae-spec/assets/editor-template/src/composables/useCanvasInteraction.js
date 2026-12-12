/**
 * 画布交互：多选/组合整体拖动、8 向手柄缩放、吸附参考线（Vue composable）
 *
 * 拖动期间只在本地持有 draft（按元素 id 分槽），松手才写回 spec ——
 * 避免每次 pointermove 都深拷贝整份规格。
 */

import { ref } from 'vue'
import { clamp } from '../model.js'
import { boundsOf, clampResized, clampToPage, resizeBounds, scaleElements } from '../geometry.js'
import { collectSnapTargets, snapBounds } from '../snapping.js'
import { selectedElements } from '../selection.js'

export const DND_TYPE = 'application/x-ae-spec-catalog'

/** 吸附阈值（屏幕像素）：除以缩放后手感一致 */
const SNAP_PX = 6

export function useCanvasInteraction({ zoom, elements, page, selectedIds, onPatch, onDuplicateForDrag }) {
  /** 拖动中的临时几何：{ [elementId]: { x, y, w, h } } */
  const draft = ref({})
  /** 吸附参考线 */
  const guides = ref([])

  function readList() {
    const list = elements && elements.value !== undefined ? elements.value : elements
    return Array.isArray(list) ? list : []
  }

  function readPage() {
    return page && page.value !== undefined ? page.value : page
  }

  function readSelection() {
    const ids = selectedIds && selectedIds.value !== undefined ? selectedIds.value : selectedIds
    return Array.isArray(ids) && ids.length ? ids : []
  }

  function beginDrag(event, mode, targets, handle) {
    const startX = event.clientX
    const startY = event.clientY
    const start = targets.map((el) => ({
      id: el.id,
      x: Number(el.x) || 0,
      y: Number(el.y) || 0,
      w: Number(el.w) || 0,
      h: Number(el.h) || 0,
    }))
    const groupBounds = boundsOf(start)
    const snapTargets = collectSnapTargets(readList(), start.map((el) => el.id), readPage())
    const threshold = SNAP_PX / Math.max(0.1, Number(zoom.value) || 1)
    const resizeMode = handle || 'se'

    const onMove = (ev) => {
      const dx = (ev.clientX - startX) / zoom.value
      const dy = (ev.clientY - startY) / zoom.value
      if (mode === 'resize') {
        const primary = start[0]
        const next = clampResized(
          resizeBounds(primary, resizeMode, dx, dy, { keepRatio: ev.shiftKey }),
          readPage(),
          resizeMode,
        )
        draft.value = { [primary.id]: next }
        return
      }
      // 移动：整组一起吸附，并把包围盒限制在页面内
      const raw = { x: groupBounds.x + dx, y: groupBounds.y + dy, w: groupBounds.w, h: groupBounds.h }
      const snapped = snapBounds(raw, snapTargets, threshold)
      const clamped = clampToPage({ ...raw, x: raw.x + snapped.dx, y: raw.y + snapped.dy }, readPage())
      const offsetX = Math.round(clamped.x - groupBounds.x)
      const offsetY = Math.round(clamped.y - groupBounds.y)
      const next = {}
      for (const el of start) {
        next[el.id] = { x: el.x + offsetX, y: el.y + offsetY, w: el.w, h: el.h }
      }
      draft.value = next
      guides.value = snapped.guides
    }

    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      const result = draft.value
      draft.value = {}
      guides.value = []
      if (!result) return
      const dx = (ev.clientX - startX) / zoom.value
      const dy = (ev.clientY - startY) / zoom.value
      if (mode === 'resize') {
        const primary = start[0]
        const next = clampResized(
          resizeBounds(primary, resizeMode, dx, dy, { keepRatio: ev.shiftKey }),
          readPage(),
          resizeMode,
        )
        onPatch([{ id: primary.id, ...next }])
        return
      }
      const patches = Object.entries(result).map(([id, rect]) => ({ id, x: rect.x, y: rect.y }))
      if (patches.length) onPatch(patches)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  /** 拖动：多选 / 组合整体移动；Alt 拖拽先复制再拖 */
  function startDrag(event, el, mode) {
    if (event.button !== 0) return
    event.stopPropagation()

    const selection = readSelection()
    const list = readList()
    let targets = selection.length ? selectedElements(list, selection) : [el]
    // 锁定元素只在编辑态限制操作：多选拖动时不能顺带把它们挪走
    targets = targets.filter((item) => item && !item.locked)
    if (!targets.some((item) => item.id === el.id)) targets = el.locked ? [] : [el]
    if (!targets.length) return

    if (event.altKey && typeof onDuplicateForDrag === 'function') {
      const duplicated = onDuplicateForDrag(targets.map((item) => item.id))
      if (Array.isArray(duplicated) && duplicated.length) {
        const fresh = readList()
        targets = duplicated.map((id) => fresh.find((item) => item && item.id === id)).filter(Boolean)
      }
    }

    beginDrag(event, 'move', targets)
  }

  /** 手柄缩放：只作用于单个元素 */
  function startResize(event, el, handle) {
    if (event.button !== 0) return
    event.stopPropagation()
    beginDrag(event, 'resize', [el], handle)
  }

  /**
   * 选区整体缩放（Figma 的多选缩放）：拖动选区包围盒的手柄，
   * 内部元素按比例映射位置与尺寸，相对间距保持不变。
   */
  function startBoxResize(event, handle, targets) {
    if (event.button !== 0) return
    event.stopPropagation()
    const list = (Array.isArray(targets) ? targets : []).filter(Boolean)
    if (list.length < 2) return
    const start = list.map((el) => ({
      id: el.id,
      x: Number(el.x) || 0,
      y: Number(el.y) || 0,
      w: Number(el.w) || 0,
      h: Number(el.h) || 0,
    }))
    const box = boundsOf(start)
    if (!box) return
    const startX = event.clientX
    const startY = event.clientY
    const mode = handle || 'se'

    const compute = (ev) => {
      const dx = (ev.clientX - startX) / zoom.value
      const dy = (ev.clientY - startY) / zoom.value
      const resized = clampResized(resizeBounds(box, mode, dx, dy, { keepRatio: ev.shiftKey }), readPage(), mode)
      return scaleElements(start, box, resized)
    }

    const onMove = (ev) => {
      const scaled = compute(ev)
      draft.value = Object.fromEntries(scaled.map((item) => [item.id, { x: item.x, y: item.y, w: item.w, h: item.h }]))
    }

    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      const scaled = compute(ev)
      draft.value = {}
      onPatch(scaled)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function setZoom(next) {
    zoom.value = clamp(next, 0.1, 2)
    return zoom.value
  }

  /** 按画布可用区域等比适应页面 */
  function fitZoom(canvasEl, targetPage) {
    if (!canvasEl || !targetPage) return
    const z = Math.min(
      (canvasEl.clientWidth - 64) / Number(targetPage.width || 1440),
      (canvasEl.clientHeight - 64) / Number(targetPage.height || 900),
    )
    zoom.value = clamp(z, 0.1, 2)
  }

  return { draft, guides, startDrag, startResize, startBoxResize, setZoom, fitZoom }
}
