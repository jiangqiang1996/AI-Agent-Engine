/**
 * 规格状态与实时保存（Vue composable）
 *
 * - 真源是 <工作区>/spec.json（目录）与 <工作区>/docs/*.md（文档正文）；这里只维护内存副本 + 自动写盘
 * - 所有修改都走 updateSpec(变更函数, { key })，保证 meta.updatedAt 与保存节流一致
 * - 每次改动前把快照压入撤销历史；同一个 key 的连续改动合并成一步（逐字输入、连续拖拽）
 * - 保存失败不丢改动：保留 dirty 标记，下次修改或手动保存会重试
 */

import { computed, ref, shallowRef } from 'vue'
import { findElement, setByPath } from '../model.js'
import { canRedo, canUndo, createHistory, historyDepth, pushHistory, redoHistory, undoHistory } from '../history.js'
import { pruneAnnotations } from '../annotations.js'

const SAVE_DELAY = 600

export function useSpec() {
  const spec = shallowRef(null)
  const status = ref('正在加载…')
  /** 加载时的非致命问题（缺文档 / spec.json 缺失等），由界面提示给用户 */
  const loadWarning = ref('')
  const dirty = ref(false)
  const history = shallowRef(createHistory())
  const depth = ref({ undo: 0, redo: 0 })

  let saveTimer = null
  /**
   * 保存按「修订号」推进：每次改动 revision+1，写盘成功才把 savedRevision 追上去。
   * 同一时刻只有一条保存链，并发调用者（自动保存 / 手动保存 / 导出前保存）共享它，
   * 因此 `await saveNow()` 返回时，调用那一刻的内容一定已经落盘。
   */
  let revision = 0
  let savedRevision = 0
  let draining = null

  function setStatus(text) {
    status.value = text
  }

  function syncDepth() {
    depth.value = historyDepth(history.value)
  }

  /** 把 revision 追平：写盘期间的新改动会在同一条链里继续保存 */
  function drain() {
    if (draining) return draining
    const task = (async () => {
      while (savedRevision < revision) {
        const target = revision
        const body = JSON.stringify(spec.value)
        let ok = false
        try {
          const res = await fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          })
          const data = await res.json()
          ok = Boolean(data.ok)
          if (ok) {
            savedRevision = target
            setStatus(`已保存 ${new Date().toLocaleTimeString()}`)
          } else {
            setStatus(`保存失败：${data.error || '未知错误'}`)
          }
        } catch (error) {
          setStatus(`保存失败：${error.message}`)
        }
        // 失败就停下：保留 dirty，等下一次修改或手动保存再重试，避免死循环
        if (!ok) break
      }
      dirty.value = savedRevision < revision
      return savedRevision >= revision
    })()
    draining = task
    const release = () => {
      if (draining === task) draining = null
    }
    task.then(release, release)
    return task
  }

  /** @returns {Promise<boolean>} 是否已保存到最新修订 */
  async function saveNow() {
    if (!spec.value) return true
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    return drain()
  }

  function scheduleSave() {
    revision += 1
    dirty.value = true
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      drain()
    }, SAVE_DELAY)
  }

  /** 深拷贝，避免直接改到响应式原对象 */
  function snapshotOf(value) {
    return JSON.parse(JSON.stringify(value))
  }

  /**
   * 修改规格。
   * @param {(next:object)=>void} mutator
   * @param {{key?:string}} [options] 同一 key 的连续改动合并成一步撤销
   */
  function updateSpec(mutator, options = {}) {
    if (!spec.value) return
    const before = snapshotOf(spec.value)
    const next = snapshotOf(spec.value)
    mutator(next)
    // 无实际变化的操作（原地点击、边界处的方向键、重复设置同一值…）不写入历史、不触发保存，
    // 否则撤销栈里会堆满「按一次没反应」的空步骤。
    if (JSON.stringify(next) === JSON.stringify(spec.value)) return
    next.meta = { ...(next.meta || {}), updatedAt: new Date().toISOString() }
    spec.value = next
    if (pushHistory(history.value, before, { key: options.key })) syncDepth()
    scheduleSave()
  }

  /** 直接套用一份已有快照（撤销 / 重做用，不再入历史） */
  function applySnapshot(snapshot) {
    if (!snapshot) return
    spec.value = snapshotOf(snapshot)
    scheduleSave()
    syncDepth()
  }

  /** 撤销一步；没有可撤销内容时返回 false */
  function undo() {
    if (!canUndo(history.value) || !spec.value) return false
    const snapshot = undoHistory(history.value, snapshotOf(spec.value))
    applySnapshot(snapshot)
    setStatus('已撤销')
    return true
  }

  /** 重做一步 */
  function redo() {
    if (!canRedo(history.value) || !spec.value) return false
    const snapshot = redoHistory(history.value, snapshotOf(spec.value))
    applySnapshot(snapshot)
    setStatus('已重做')
    return true
  }

  /** 只改当前选中的元素 */
  function updateElement(elementId, patch, options = {}) {
    updateSpec((next) => {
      const target = findElement(next, elementId)
      if (!target) return
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete target[key]
        else target[key] = value
      }
    }, options)
  }

  /** 改元素某个 props 点路径 */
  function updateProp(elementId, key, value, options = {}) {
    updateSpec((next) => {
      const target = findElement(next, elementId)
      if (!target) return
      setByPath(target.props || (target.props = {}), key, value)
    }, options)
  }

  /** 批量改多个元素的字段（整体移动、对齐等）——一次历史记录、一次保存 */
  function updateElements(patches, options = {}) {
    const list = Array.isArray(patches) ? patches.filter(Boolean) : []
    if (!list.length) return
    updateSpec((next) => {
      for (const patch of list) {
        const target = findElement(next, patch.id)
        if (!target) continue
        for (const [key, value] of Object.entries(patch)) {
          if (key === 'id') continue
          target[key] = value
        }
      }
    }, options)
  }

  /** 往某页追加元素 */
  function insertElements(pageId, elements, options = {}) {
    const list = Array.isArray(elements) ? elements.filter(Boolean) : []
    if (!list.length) return
    updateSpec((next) => {
      const target = (next.prototype?.pages || []).find((p) => p && p.id === pageId)
      if (!target) return
      const existing = Array.isArray(target.elements) ? target.elements : []
      target.elements = [...existing, ...list]
    }, options)
  }

  /** 从各页删除元素（跨页安全）；同一变更里清掉锚定这些元素的批注 */
  function removeElements(ids, options = {}) {
    const picked = new Set(Array.isArray(ids) ? ids : [])
    if (!picked.size) return
    updateSpec((next) => {
      for (const p of next.prototype?.pages || []) {
        if (!p) continue
        const list = Array.isArray(p.elements) ? p.elements : []
        p.elements = list.filter((el) => el && !picked.has(el.id))
      }
      next.annotations = pruneAnnotations(next.annotations, [...picked])
    }, options)
  }

  /** 在指定页之后插入新页；pageId 为空时追加到末尾 */
  function insertPage(newPage, afterPageId) {
    updateSpec((next) => {
      next.prototype = next.prototype || {}
      const pages = next.prototype.pages || []
      const index = pages.findIndex((p) => p && p.id === afterPageId)
      const at = index < 0 ? pages.length : index + 1
      next.prototype.pages = [...pages.slice(0, at), newPage, ...pages.slice(at)]
    })
  }

  /** 改当前页的字段 */
  function updatePage(pageId, patch, options = {}) {
    updateSpec((next) => {
      const target = (next.prototype?.pages || []).find((p) => p && p.id === pageId)
      if (!target) return
      Object.assign(target, patch)
    }, options)
  }

  async function load() {
    try {
      const res = await fetch('/api/load')
      const data = await res.json()
      if (!data.ok) throw new Error(data.error || '加载失败')
      loadWarning.value = String(data.warning || '')
      spec.value = data.spec
      revision = 0
      savedRevision = 0
      dirty.value = false
      history.value = createHistory()
      syncDepth()
      return data.spec
    } catch (error) {
      setStatus(`加载失败：${error.message}`)
      throw error
    }
  }

  const pages = computed(() => {
    const list = spec.value?.prototype?.pages
    return Array.isArray(list)
      ? list.filter((page) => page && typeof page === 'object' && !Array.isArray(page))
      : []
  })
  const canUndoState = computed(() => depth.value.undo > 0)
  const canRedoState = computed(() => depth.value.redo > 0)

  return {
    spec,
    pages,
    status,
    loadWarning,
    dirty,
    depth,
    canUndo: canUndoState,
    canRedo: canRedoState,
    setStatus,
    load,
    updateSpec,
    updateElement,
    updateElements,
    updateProp,
    updatePage,
    insertElements,
    removeElements,
    insertPage,
    undo,
    redo,
    saveNow,
    scheduleSave,
  }
}
