/**
 * 撤销 / 重做历史（纯函数，无框架依赖）
 *
 * 语义：`past` 里存的是「某次改动**之前**的状态」。
 *   - 改动前 push 当前快照 → undo 时 pop 出来直接成为新状态；
 *   - redo 把被撤销掉的状态存进 `future`；
 *   - 同一动作短时间内的连续改动（逐字输入、连续拖拽）按 `key` 合并，
 *     只保留这一串动作开始前的快照，撤销一次回到起点，而不是逐字符回退。
 */

const DEFAULT_LIMIT = 80
const DEFAULT_WINDOW_MS = 900

/** 建一份空历史 */
export function createHistory(options = {}) {
  const limit = Math.max(1, Number(options.limit) || DEFAULT_LIMIT)
  return { past: [], future: [], limit }
}

/** 是否有可撤销 / 可重做 */
export function canUndo(history) {
  return Boolean(history && history.past && history.past.length)
}

export function canRedo(history) {
  return Boolean(history && history.future && history.future.length)
}

/**
 * 记录一次「改动前」的快照。
 * @returns {boolean} 是否真的入栈（被合并时返回 false）
 */
export function pushHistory(history, snapshot, options = {}) {
  if (!history || snapshot == null) return false
  const key = options.key || ''
  const now = typeof options.now === 'number' ? options.now : Date.now()
  const windowMs = options.windowMs == null ? DEFAULT_WINDOW_MS : options.windowMs
  const last = history.past[history.past.length - 1]

  // 同一动作的连续改动：保留这一串动作开始前的快照，只把时间窗往后推
  if (key && last && last.key === key && now - last.at <= windowMs) {
    last.at = now
    return false
  }

  history.past.push({ snapshot, key, at: now })
  if (history.past.length > history.limit) history.past.splice(0, history.past.length - history.limit)
  // 新改动会让「重做」失效
  history.future.length = 0
  return true
}

/** 撤销：返回上一步快照，并把当前状态压入重做栈 */
export function undoHistory(history, current, options = {}) {
  if (!canUndo(history)) return null
  const entry = history.past.pop()
  const now = typeof options.now === 'number' ? options.now : Date.now()
  // 用空 key 入栈：撤销后的第一次新改动必须单独成一步，不能并进被撤销的那串动作里
  history.future.push({ snapshot: current, key: '', at: now })
  if (history.future.length > history.limit) history.future.splice(0, history.future.length - history.limit)
  return entry.snapshot
}

/** 重做：返回下一步快照，并把当前状态压回撤销栈 */
export function redoHistory(history, current, options = {}) {
  if (!canRedo(history)) return null
  const entry = history.future.pop()
  const now = typeof options.now === 'number' ? options.now : Date.now()
  history.past.push({ snapshot: current, key: '', at: now })
  if (history.past.length > history.limit) history.past.splice(0, history.past.length - history.limit)
  return entry.snapshot
}

/** 历史深度（给状态栏用） */
export function historyDepth(history) {
  return {
    undo: history && history.past ? history.past.length : 0,
    redo: history && history.future ? history.future.length : 0,
  }
}
