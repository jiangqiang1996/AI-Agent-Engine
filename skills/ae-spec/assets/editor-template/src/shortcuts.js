/**
 * 快捷键映射（纯函数，无框架依赖）
 *
 * 只有这一个地方决定「按了什么键 → 执行什么动作」，工具栏按钮、右键菜单、属性面板
 * 也都复用同一套动作名，保证各处入口永远等价。
 */

/** 编辑器支持的全部动作 */
export const ACTIONS = {
  UNDO: 'undo',
  REDO: 'redo',
  COPY: 'copy',
  CUT: 'cut',
  PASTE: 'paste',
  DUPLICATE: 'duplicate',
  DELETE: 'delete',
  SAVE: 'save',
  ESCAPE: 'escape',
  SELECT_ALL: 'select-all',
  SELECT_NEXT: 'select-next',
  SELECT_PREV: 'select-prev',
  GROUP: 'group',
  UNGROUP: 'ungroup',
  COPY_PAGE: 'copy-page',
  PASTE_PAGE: 'paste-page',
  NUDGE_LEFT: 'nudge-left',
  NUDGE_RIGHT: 'nudge-right',
  NUDGE_UP: 'nudge-up',
  NUDGE_DOWN: 'nudge-down',
  ZOOM_IN: 'zoom-in',
  ZOOM_OUT: 'zoom-out',
  ZOOM_FIT: 'zoom-fit',
  ZOOM_RESET: 'zoom-reset',
  ZOOM_SELECTION: 'zoom-selection',
}

/** 键盘微调的步长（按住 Shift 走大步） */
export const NUDGE_STEP = 1
export const NUDGE_STEP_LARGE = 10

/** 正在输入控件里时不劫持的动作（编辑文字时仍要能保存与缩放） */
const ALLOWED_WHILE_EDITING = new Set([
  ACTIONS.SAVE,
  ACTIONS.ZOOM_IN,
  ACTIONS.ZOOM_OUT,
  ACTIONS.ZOOM_FIT,
  ACTIONS.ZOOM_RESET,
])

/** 目标是不是文本输入类控件（含就地改字的 contenteditable） */
export function isEditableTarget(target) {
  if (!target) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/** 动作在「正在输入」时是否仍可触发 */
export function allowedWhileEditing(action) {
  return ALLOWED_WHILE_EDITING.has(action)
}

/** 是否 macOS（navigator.platform 常见值是 MacIntel，不能只比较 'mac'） */
export function isMacPlatform(platform = '') {
  const value = String(platform || '').toLowerCase()
  return value === 'darwin' || value.startsWith('mac')
}

/**
 * 事件 → 动作。
 * @param {{key?:string,ctrlKey?:boolean,metaKey?:boolean,shiftKey?:boolean,altKey?:boolean,platform?:string}} event
 * @returns {string|null} ACTIONS 中的动作名
 */
export function resolveShortcut(event = {}) {
  const key = String(event.key || '')
  const mac = isMacPlatform(event.platform)
  const mod = mac ? Boolean(event.metaKey) : Boolean(event.ctrlKey)
  const shift = Boolean(event.shiftKey)
  const alt = Boolean(event.altKey)
  const lower = key.toLowerCase()

  // Alt 组合留给浏览器 / 输入法；Alt+拖拽复制由指针事件单独处理
  if (alt) return null

  if (mod) {
    if (shift) {
      if (lower === 'z') return ACTIONS.REDO
      if (lower === 'g') return ACTIONS.UNGROUP
      if (lower === 'c') return ACTIONS.COPY_PAGE
      if (lower === 'v') return ACTIONS.PASTE_PAGE
      // Ctrl/⌘ + “+” 在多数键盘上是 Shift+=，不能因为多按 Shift 就失效
      if (key === '+' || key === '=') return ACTIONS.ZOOM_IN
      if (key === '_' || key === '-') return ACTIONS.ZOOM_OUT
      return null
    }
    if (lower === 'z') return ACTIONS.UNDO
    if (lower === 'y') return ACTIONS.REDO
    if (lower === 'c') return ACTIONS.COPY
    if (lower === 'x') return ACTIONS.CUT
    if (lower === 'v') return ACTIONS.PASTE
    if (lower === 'd') return ACTIONS.DUPLICATE
    if (lower === 'g') return ACTIONS.GROUP
    if (lower === 'a') return ACTIONS.SELECT_ALL
    if (lower === 's') return ACTIONS.SAVE
    if (key === '=' || key === '+') return ACTIONS.ZOOM_IN
    if (key === '-' || key === '_') return ACTIONS.ZOOM_OUT
    if (key === '0') return ACTIONS.ZOOM_FIT
    if (key === '1') return ACTIONS.ZOOM_RESET
    return null
  }

  // Figma 习惯：Shift+2 缩放到选中元素（美式键盘上 Shift+2 是 @）
  if (shift && (key === '2' || key === '@')) return ACTIONS.ZOOM_SELECTION
  if (key === 'Delete' || key === 'Backspace') return ACTIONS.DELETE
  if (key === 'Escape') return ACTIONS.ESCAPE
  if (key === 'Tab') return shift ? ACTIONS.SELECT_PREV : ACTIONS.SELECT_NEXT
  if (key === 'ArrowLeft') return ACTIONS.NUDGE_LEFT
  if (key === 'ArrowRight') return ACTIONS.NUDGE_RIGHT
  if (key === 'ArrowUp') return ACTIONS.NUDGE_UP
  if (key === 'ArrowDown') return ACTIONS.NUDGE_DOWN
  return null
}

/** 方向动作 → 位移量 */
export function nudgeDelta(action, shiftKey) {
  const step = shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP
  if (action === ACTIONS.NUDGE_LEFT) return [-step, 0]
  if (action === ACTIONS.NUDGE_RIGHT) return [step, 0]
  if (action === ACTIONS.NUDGE_UP) return [0, -step]
  if (action === ACTIONS.NUDGE_DOWN) return [0, step]
  return [0, 0]
}

/** 当前平台的主修饰键显示名（给按钮 tooltip 用） */
export function modLabel(platform = '') {
  return isMacPlatform(platform) ? '⌘' : 'Ctrl'
}

/** 动作 → 展示用快捷键文案（工具栏 tooltip 与帮助面板共用） */
export function shortcutLabel(action, platform = '') {
  const mod = modLabel(platform)
  const mac = isMacPlatform(platform)
  switch (action) {
    case ACTIONS.UNDO: return `${mod}+Z`
    case ACTIONS.REDO: return `${mod}+Shift+Z`
    case ACTIONS.COPY: return `${mod}+C`
    case ACTIONS.CUT: return `${mod}+X`
    case ACTIONS.PASTE: return `${mod}+V`
    case ACTIONS.DUPLICATE: return `${mod}+D`
    case ACTIONS.DELETE: return 'Delete'
    case ACTIONS.SAVE: return `${mod}+S`
    case ACTIONS.ESCAPE: return mac ? 'esc' : 'Esc'
    case ACTIONS.SELECT_ALL: return `${mod}+A`
    case ACTIONS.SELECT_NEXT: return 'Tab'
    case ACTIONS.SELECT_PREV: return 'Shift+Tab'
    case ACTIONS.GROUP: return `${mod}+G`
    case ACTIONS.UNGROUP: return `${mod}+Shift+G`
    case ACTIONS.COPY_PAGE: return `${mod}+Shift+C`
    case ACTIONS.PASTE_PAGE: return `${mod}+Shift+V`
    case ACTIONS.NUDGE_LEFT:
    case ACTIONS.NUDGE_RIGHT:
    case ACTIONS.NUDGE_UP:
    case ACTIONS.NUDGE_DOWN: return '方向键 / Shift+方向键'
    case ACTIONS.ZOOM_IN: return `${mod}++`
    case ACTIONS.ZOOM_OUT: return `${mod}+-`
    case ACTIONS.ZOOM_FIT: return `${mod}+0`
    case ACTIONS.ZOOM_RESET: return `${mod}+1`
    case ACTIONS.ZOOM_SELECTION: return 'Shift+2'
    default: return ''
  }
}

/** 帮助面板的按键清单（顺序即展示顺序） */
export const SHORTCUT_HELP = [
  { action: ACTIONS.UNDO, text: '撤销上一步（连续输入按一次回到起点）' },
  { action: ACTIONS.REDO, text: '重做被撤销的改动' },
  { action: ACTIONS.COPY, text: '复制选中元素（组合整体复制）' },
  { action: ACTIONS.CUT, text: '剪切选中元素' },
  { action: ACTIONS.PASTE, text: '粘贴到当前页（自动错开位置）' },
  { action: ACTIONS.DUPLICATE, text: '原地复制一份并偏移' },
  { action: ACTIONS.DELETE, text: '删除选中元素' },
  { action: ACTIONS.SELECT_ALL, text: '选中当前页全部元素' },
  { action: ACTIONS.SELECT_NEXT, text: '按层叠顺序轮换选中' },
  { action: ACTIONS.SELECT_PREV, text: '反向轮换选中' },
  { action: ACTIONS.GROUP, text: '把选中元素组合成一个整体' },
  { action: ACTIONS.UNGROUP, text: '解散选中元素所在的组合' },
  { action: ACTIONS.COPY_PAGE, text: '复制整个页面' },
  { action: ACTIONS.PASTE_PAGE, text: '把复制的页面粘贴为新页' },
  { action: ACTIONS.NUDGE_LEFT, text: '微调位置（Shift 走 10px）' },
  { action: ACTIONS.SAVE, text: '立即保存到 spec.json' },
  { action: ACTIONS.ESCAPE, text: '退出当前编辑 / 取消连线 / 取消选择' },
  { action: ACTIONS.ZOOM_IN, text: '放大画布' },
  { action: ACTIONS.ZOOM_OUT, text: '缩小画布' },
  { action: ACTIONS.ZOOM_FIT, text: '画布适应窗口' },
  { action: ACTIONS.ZOOM_RESET, text: '缩放到 100%' },
  { action: ACTIONS.ZOOM_SELECTION, text: '缩放到选中元素' },
]
