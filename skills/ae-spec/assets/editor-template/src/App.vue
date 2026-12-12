<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CatalogPanel from './components/CatalogPanel.vue'
import CanvasStage from './components/CanvasStage.vue'
import ContextMenu from './components/ContextMenu.vue'
import DocumentPanel from './components/DocumentPanel.vue'
import FlowPanel from './components/FlowPanel.vue'
import LayerList from './components/LayerList.vue'
import AnnotationPanel from './components/AnnotationPanel.vue'
import PreviewOverlay from './components/PreviewOverlay.vue'
import PropertyPanel from './components/PropertyPanel.vue'
import ShortcutHelp from './components/ShortcutHelp.vue'
import ToolBar from './components/ToolBar.vue'
import { useSpec } from './composables/useSpec.js'
import { useCatalog, resolveSrc } from './catalog.js'
import { useCanvasInteraction } from './composables/useCanvasInteraction.js'
import { useExport } from './composables/useExport.js'
import { usePreview } from './composables/usePreview.js'
import { PAGE_BACKGROUNDS, PAGE_PRESETS, pageBackground, pageTheme } from './constants.js'
import { collectFields } from './render.js'
import { clamp, newId } from './model.js'
import { ACTIONS, allowedWhileEditing, isEditableTarget, nudgeDelta, resolveShortcut, shortcutLabel } from './shortcuts.js'
import {
  parseClipboard, pasteElements, reorderElement, serializeClipboard,
} from './clipboard.js'
import {
  clonePage, expandSelectionToGroups, groupMemberIds, groupSelected, pageSnapshot, ungroupSelected,
} from './grouping.js'
import { pageTargetIds, pruneAnnotations } from './annotations.js'
import { newSection, sectionTitleOf } from './document.js'
import {
  cycleSelection, escapeSelection, isWholeGroupSelected, marqueeSelection, selectAll, selectSingle, selectedElements,
} from './selection.js'
import { findFreeSpot, rectsIntersect, boundsOf, distributePatches, alignWithin, nudgePatches, MIN_SIZE } from './geometry.js'

const {
  spec, pages, status, loadWarning, dirty, canUndo, canRedo,
  setStatus, load, updateSpec, updateElements, updateProp, updatePage, insertElements, removeElements, insertPage, undo, redo, saveNow,
} = useSpec()
const catalog = useCatalog()

const currentPageId = ref('')
const selectedIds = ref([])
const selectedProp = ref('')
/** 图片元素 id → 可显示地址；同时记录它对应的 src，src 变了就重新解析 */
const imageUrls = ref({})
const imageSrcs = ref({})
const zoom = ref(1)
const helpOpen = ref(false)
const contextMenu = ref(null)
const canvasRef = ref(null)
const stageRef = ref(null)

/** 视图：原型画布 / 需求文档 */
const view = ref('prototype')
/** 原型视图右侧面板：属性 / 批注 */
const rightTab = ref('props')
/** 文档视图选中章节 */
const selectedSectionId = ref('')
/** 文档批注抽屉是否展开 */
const docAnnoOpen = ref(false)
/** 连线模式：持有元素 id；此时点页面页签 = 建立跳转，而不是切换页面 */
const connectSourceId = ref('')

/** 内部剪贴板：{ elements, page } */
const clipboard = ref({ elements: [], page: null })
/** 连续粘贴时逐次加大偏移，避免叠在一起 */
const pasteCount = ref(0)

const platform = typeof navigator === 'undefined' ? '' : navigator.platform || ''

/** 画布可滚动容器 */
function canvasEl() {
  const root = canvasRef.value?.$el || canvasRef.value
  if (root && root.clientWidth) return root
  return document.querySelector('.canvas-area')
}

const page = computed(() => pages.value.find((p) => p.id === currentPageId.value) || pages.value[0] || null)
const elements = computed(() => {
  const list = page.value?.elements
  return Array.isArray(list) ? list : []
})
const selectedEls = computed(() => selectedElements(elements.value, selectedIds.value))
/** 可编辑的选中项：锁定元素只能从图层面板解锁，画布操作一律跳过 */
const editableEls = computed(() => selectedEls.value.filter((el) => !el.locked))
const primaryEl = computed(() => selectedEls.value[0] || null)
const primaryId = computed(() => (selectedIds.value.length ? selectedIds.value[0] : ''))
const selectedDef = computed(() => (primaryEl.value?.catalogId ? catalog.defOf(primaryEl.value.catalogId) : null))
const hasGroupInSelection = computed(() => selectedEls.value.some((el) => el.groupId))
const wholeGroupSelected = computed(() => isWholeGroupSelected(elements.value, selectedIds.value))

/** 文档章节 */
const sections = computed(() => {
  const list = spec.value?.sections
  return Array.isArray(list)
    ? list.filter((section) => section && typeof section === 'object' && !Array.isArray(section))
    : []
})

/** 锚点可读名：章节 / 页面 / 元素 */
const targetLabels = computed(() => {
  const map = new Map()
  for (const section of sections.value) map.set(section.id, sectionTitleOf(section))
  for (const p of pages.value) {
    map.set(p.id, `页面 · ${p.name || p.id}`)
    for (const el of p.elements || []) {
      if (el && el.id) map.set(el.id, el.name || el.catalogId || el.id)
    }
  }
  return map
})

/** 文档批注与元素批注分开：按「锚点是什么」派生，不再手填 scope */
const targetKindById = computed(() => {
  const map = new Map()
  for (const section of sections.value) map.set(section.id, 'section')
  for (const p of pages.value) {
    map.set(p.id, 'page')
    for (const el of p.elements || []) {
      if (el && el.id) map.set(el.id, 'element')
    }
  }
  return map
})
const docAnnotations = computed(() =>
  (spec.value?.annotations || [])
    .filter((a) => a && targetKindById.value.get(a.targetId) === 'section')
    .map((a) => ({ ...a, targetLabel: targetLabels.value.get(a.targetId) || '' })),
)
const protoAnnotations = computed(() =>
  (spec.value?.annotations || [])
    .filter((a) => a && targetKindById.value.get(a.targetId) !== 'section')
    .map((a) => ({ ...a, targetLabel: targetLabels.value.get(a.targetId) || '' })),
)

/** 文档批注锚定当前章节；元素批注锚定选中元素/当前页 */
const docAnchor = computed(() => {
  const section = currentSection.value
  return section ? { id: section.id, label: sectionTitleOf(section) } : null
})
const protoAnchor = computed(() => {
  const id = selectedIds.value[0]
  if (id) return { id, label: targetLabels.value.get(id) || id }
  if (page.value) return { id: page.value.id, label: `页面 · ${page.value.name || page.value.id}` }
  return null
})

/** 当前文档章节 */
const currentSection = computed(
  () => sections.value.find((section) => section.id === selectedSectionId.value) || sections.value[0] || null,
)

/** 元素的可编辑文字清单（供属性面板逐项改样式）；按渲染相关输入缓存，避免无关改动重绘大组件 */
let fieldsCache = { key: '', fields: [] }
const textFields = computed(() => {
  const el = primaryEl.value
  if (!el || el.kind !== 'catalog') return []
  const def = catalog.defOf(el.catalogId)
  if (!def || typeof def.render !== 'function') return []
  const theme = pageTheme(page.value)
  const bg = pageBackground(page.value)
  const key = `${el.id}\u0000${el.catalogId}\u0000${Number(el.w) || 0}\u0000${Number(el.h) || 0}\u0000${theme}\u0000${bg}\u0000${JSON.stringify(el.props || {})}`
  if (fieldsCache.key === key) return fieldsCache.fields
  try {
    const html = def.render(el.props || {}, {
      width: Number(el.w) || 100,
      height: Number(el.h) || 60,
      theme,
      bg,
      elementId: el.id,
    })
    fieldsCache = { key, fields: collectFields(html) }
  } catch {
    fieldsCache = { key, fields: [] }
  }
  return fieldsCache.fields
})

const { draft, guides, startDrag, startResize, startBoxResize, fitZoom: fitZoomOf } = useCanvasInteraction({
  zoom,
  elements,
  page,
  selectedIds,
  onPatch: (patches) => updateElements(patches, { key: 'drag' }),
  onDuplicateForDrag: (ids) => duplicateForDrag(ids),
})

/** 多选整体缩放：把当前选区交给画布交互（锁定元素不参与） */
function startSelectionResize(event, handle) {
  if (editableEls.value.length < 2) return
  startBoxResize(event, handle, editableEls.value)
}
const exporter = useExport({ setStatus, stageRef, page })
const {
  previewOpen, previewHtml, previewLoading, previewError,
  openPreview, closePreview, refreshPreview,
} = usePreview({ spec, currentPageId, setStatus })

/**
 * 导出交付包：先把内存里的改动落盘，再打成交付 zip。
 * 服务端从磁盘读真源，不等待保存就会导出上一版内容。
 */
async function exportBundle() {
  if (!(await saveNow())) {
    setStatus('保存失败，已取消导出（先处理保存错误再重试）')
    return
  }
  await exporter.exportBundle()
}

/** 原型工程导出：先把内存里的改动落盘，服务端检查通过后再生成工程 zip */
async function exportPrototypeProject() {
  if (!(await saveNow())) {
    setStatus('保存失败，已取消导出（先处理保存错误再重试）')
    return
  }
  await exporter.exportPrototypeProject()
}

/* ---------------- 启动 ---------------- */
/** 目录与规格都就绪前不渲染工作区，避免先画「未知目录部件」再替换的闪烁 */
const ready = ref(false)
const loadError = ref('')

onMounted(async () => {
  let catalogError = ''
  try {
    await catalog.load()
  } catch (error) {
    // 目录失败不阻塞规格打开：画布会显示占位，状态栏给出原因
    catalogError = error.message
  }
  try {
    const loaded = await load()
    const loadedPages = (loaded.prototype?.pages || []).filter((item) => item && item.id)
    const startPageId = loaded.prototype?.startPageId
    // startPageId 可能指向已删除的页面：回退到第一页，避免当前页 id 与画布脱节
    currentPageId.value = loadedPages.some((item) => item.id === startPageId)
      ? startPageId
      : (loadedPages[0]?.id || '')
    selectedSectionId.value = (loaded.sections || []).find((section) => section && section.id)?.id || ''
    await hydrateImages(loaded)
    const summary = `已加载 ${loadedPages.length} 个页面 / ${catalog.list.value.length} 个目录部件`
    const notes = [summary]
    if (loadWarning.value) notes.push(loadWarning.value)
    if (catalogError) notes.push(`目录加载失败：${catalogError}`)
    setStatus(notes.join('；'))
    ready.value = true
    requestAnimationFrame(() => fitZoom())
  } catch (error) {
    loadError.value = error.message
    setStatus(`加载失败：${error.message}`)
  }
})

/** 把图片元素的本地路径解析为可显示的地址 */
async function hydrateImages(loaded) {
  const urls = {}
  const srcs = {}
  const targets = []
  for (const p of loaded.prototype?.pages || []) {
    for (const el of p.elements || []) {
      if (el.kind === 'image' && el.src) targets.push(el)
    }
  }
  for (const el of targets) {
    urls[el.id] = ''
  }
  // 并行解析：几十张图串行 await 会把首屏拖成一条长队
  await Promise.all(targets.map(async (el) => {
    urls[el.id] = await resolveSrc(el.src)
    srcs[el.id] = el.src
  }))
  imageUrls.value = urls
  imageSrcs.value = srcs
}

/**
 * 图片地址缓存跟随元素：粘贴 / 再复制 / 改 src / 切页后都要重新解析，
 * 否则画布会一直显示旧图或空白。
 */
watch(
  () => elements.value
    .filter((el) => el && el.kind === 'image' && el.src)
    .map((el) => `${el.id}\u0000${el.src}`),
  async (keys) => {
    for (const key of keys) {
      const [id, src] = key.split('\u0000')
      if (imageSrcs.value[id] === src) continue
      const url = await resolveSrc(src)
      // 解析期间元素可能又被改了：只写仍然匹配的结果
      if (imageSrcs.value[id] === src) continue
      imageUrls.value = { ...imageUrls.value, [id]: url }
      imageSrcs.value = { ...imageSrcs.value, [id]: src }
    }
  },
)

/* ---------------- 画布缩放 ---------------- */
function fitZoom() {
  fitZoomOf(canvasEl(), page.value)
}

watch(() => [page.value?.id, page.value?.width, page.value?.height], () => {
  requestAnimationFrame(() => fitZoom())
})

function zoomBy(delta) {
  zoom.value = clamp(zoom.value + delta, 0.1, 2)
}

function zoomToFit() {
  fitZoom()
  setStatus('已适应窗口')
}

function zoomReset() {
  zoom.value = 1
  setStatus('缩放 100%')
}

/** 缩放到选中元素（Figma 的 Shift+2）：按选区包围盒定缩放并滚动居中 */
function zoomToSelection() {
  const box = boundsOf(selectedEls.value)
  if (!box) {
    setStatus('先选中元素再缩放到选区')
    return false
  }
  const area = canvasEl()
  const stage = stageRef.value
  if (!area || !stage) return false
  const areaRect = area.getBoundingClientRect()
  const stageRect = stage.getBoundingClientRect()
  // 页面坐标原点在滚动内容中的位置（与当前缩放无关）
  const originX = stageRect.left - areaRect.left + area.scrollLeft
  const originY = stageRect.top - areaRect.top + area.scrollTop
  const next = clamp(
    Math.min(
      (area.clientWidth - 80) / Math.max(1, box.w),
      (area.clientHeight - 80) / Math.max(1, box.h),
    ),
    0.1,
    2,
  )
  zoom.value = next
  requestAnimationFrame(() => {
    area.scrollLeft = originX + (box.x + box.w / 2) * next - area.clientWidth / 2
    area.scrollTop = originY + (box.y + box.h / 2) * next - area.clientHeight / 2
  })
  setStatus(`已缩放到选中元素（${Math.round(next * 100)}%）`)
  return true
}

/** 以指针为中心缩放（Figma 习惯：Ctrl/⌘ + 滚轮） */
function zoomAt({ factor, clientX, clientY }) {
  const area = canvasEl()
  const stage = stageRef.value
  const before = zoom.value
  const next = clamp(before * (Number(factor) || 1), 0.1, 2)
  if (!area || !stage || next === before) {
    zoom.value = next
    return
  }
  // 用舞台在视口中的位置换算页面坐标，自动包含画布内边距与滚动偏移
  const rect = stage.getBoundingClientRect()
  const pageX = (clientX - rect.left) / before
  const pageY = (clientY - rect.top) / before
  zoom.value = next
  requestAnimationFrame(() => {
    const after = stage.getBoundingClientRect()
    area.scrollLeft += after.left + pageX * next - clientX
    area.scrollTop += after.top + pageY * next - clientY
  })
}

function defOf(catalogId) {
  return catalog.defOf(catalogId)
}

function imageUrlOf(el) {
  const cached = imageUrls.value[el.id]
  if (cached && imageSrcs.value[el.id] === el.src) return cached
  // data URL 不需要经过素材服务
  return String(el.src || '').startsWith('data:') ? el.src : ''
}

/* ---------------- 选择 ---------------- */
function selectElement(id, toggle = false, deep = false) {
  if (!id) {
    selectedIds.value = []
    selectedProp.value = ''
    return
  }
  if (toggle) {
    const members = groupMemberIds(elements.value, id)
    const allPicked = members.every((memberId) => selectedIds.value.includes(memberId))
    let next = [...selectedIds.value]
    for (const memberId of members) {
      next = allPicked ? next.filter((item) => item !== memberId) : (next.includes(memberId) ? next : [...next, memberId])
    }
    selectedIds.value = next
  } else if (deep) {
    // Figma 的深选：Ctrl/⌘ + 点击只选组合里的这一个子元素
    selectedIds.value = [id]
  } else {
    selectedIds.value = selectSingle(elements.value, id)
  }
  selectedProp.value = ''
}

function selectDeep(id) {
  selectElement(id, false, true)
}

function selectMany(rect) {
  // 隐藏与锁定的元素不参与框选：隐藏的看不见，锁定的不可编辑
  const candidates = elements.value.filter((el) => el && !el.hidden && !el.locked)
  const ids = marqueeSelection(candidates, rect, rectsIntersect)
  // 组合关系仍按整页展开：点到组合成员就选中整组
  selectedIds.value = expandSelectionToGroups(elements.value, ids)
  if (ids.length) setStatus(`框选 ${ids.length} 个元素`)
}

function clearSelection() {
  selectedIds.value = []
  selectedProp.value = ''
}

function selectAllElements() {
  // 画布全选只覆盖看得见、能编辑的元素；隐藏 / 锁定的元素从图层面板管理
  const selectable = elements.value.filter((el) => el && !el.hidden && !el.locked)
  selectedIds.value = selectAll(selectable)
  setStatus(`已选中 ${selectedIds.value.length} 个元素`)
}

function cycleSelectionOrder(direction) {
  // Tab 轮换同样跳过隐藏 / 锁定元素，避免选中一个看不见或动不了的对象
  const selectable = elements.value.filter((el) => el && !el.hidden && !el.locked)
  const next = cycleSelection(selectable, selectedIds.value, direction)
  if (next) selectElement(next)
}

/** 真正切换页面（程序化操作用，不受连线模式影响）；换页即退出连线，避免源元素已不在当前页 */
function switchPage(id) {
  connectSourceId.value = ''
  currentPageId.value = id
  clearSelection()
  pasteCount.value = 0
}

function selectPage(id) {
  // 连线模式：点页签是选跳转目标，不切换页面
  if (connectSourceId.value) {
    connectToPage(id)
    return
  }
  switchPage(id)
}

/** 开始连线：选中元素后，点任意页面页签完成跳转配置 */
function startConnect() {
  if (!primaryId.value) {
    setStatus('先选中一个元素，再连线到页面')
    return
  }
  connectSourceId.value = primaryId.value
  setStatus('连线中：点击目标页面页签完成，Esc 取消')
}

function cancelConnect() {
  if (!connectSourceId.value) return
  connectSourceId.value = ''
  setStatus('已取消连线')
}

function connectToPage(pageId) {
  const sourceId = connectSourceId.value
  connectSourceId.value = ''
  if (!sourceId || !pageId) return
  const exists = elements.value.some((el) => el.id === sourceId)
  if (!exists) {
    setStatus('连线源元素已不存在')
    return
  }
  updateElements([{ id: sourceId, link: { type: 'page', pageId } }])
  const target = pages.value.find((p) => p.id === pageId)
  setStatus(`已连线到「${target ? target.name || target.id : pageId}」`)
}

/* ---------------- 视图切换 ---------------- */
function setView(next) {
  if (next !== 'prototype' && next !== 'document') return
  if (next === 'document') connectSourceId.value = ''
  view.value = next
  if (next === 'document' && !selectedSectionId.value && sections.value.length) {
    selectedSectionId.value = sections.value[0].id
  }
}

/* ---------------- 文档编辑 ---------------- */
function selectSection(id) {
  selectedSectionId.value = id
}

function addSection() {
  const id = newId('sec')
  const section = newSection('新章节', id)
  updateSpec((next) => {
    next.sections = [...(next.sections || []), section]
  })
  selectSection(id)
  setStatus('已新增章节')
}

function renameSection(id, title) {
  updateSpec((next) => {
    const target = (next.sections || []).find((section) => section && section.id === id)
    if (target) target.title = title
  }, { key: `sec:${id}:title` })
}

function updateMarkdown(sectionId, markdown) {
  updateSpec((next) => {
    const target = (next.sections || []).find((section) => section.id === sectionId)
    if (target) target.markdown = markdown
  }, { key: `sec:${sectionId}:markdown` })
}

function removeSection(id) {
  const target = sections.value.find((section) => section.id === id)
  if (!target) return
  if (!window.confirm(`确定删除章节「${sectionTitleOf(target)}」及其正文与文档批注？`)) return
  updateSpec((next) => {
    next.sections = (next.sections || []).filter((section) => !section || section.id !== id)
    next.annotations = pruneAnnotations(next.annotations, [id])
  })
  selectedSectionId.value = ''
  if (sections.value.length) selectSection(sections.value[0].id)
  setStatus('已删除章节')
}

/** 章节 ↔ 原型页的双向关联 */
function linkPage(sectionId, pageId) {
  updateSpec((next) => {
    const section = (next.sections || []).find((item) => item && item.id === sectionId)
    if (!section) return
    const ids = Array.isArray(section.pageIds) ? section.pageIds : []
    if (!ids.includes(pageId)) section.pageIds = [...ids, pageId]
  })
  setStatus('已关联原型页')
}

function unlinkPage(sectionId, pageId) {
  updateSpec((next) => {
    const section = (next.sections || []).find((item) => item && item.id === sectionId)
    if (!section || !Array.isArray(section.pageIds)) return
    section.pageIds = section.pageIds.filter((id) => id !== pageId)
  })
  setStatus('已取消关联')
}

function openPage(pageId) {
  if (!pages.value.some((p) => p.id === pageId)) return
  view.value = 'prototype'
  switchPage(pageId)
}

function openSection(sectionId) {
  setView('document')
  selectSection(sectionId)
}

/** 当前原型页所属的需求章节 */
const pageSections = computed(() => {
  const id = page.value && page.value.id
  if (!id) return []
  return sections.value.filter((section) => section && Array.isArray(section.pageIds) && section.pageIds.includes(id))
})

/* ---------------- 批注编辑 ---------------- */
function addAnnotation(input) {
  const anchor = view.value === 'document' ? docAnchor.value : protoAnchor.value
  const payload = input || {}
  const targetId = payload.targetId || (anchor && anchor.id)
  if (!targetId || !String(payload.text || '').trim()) return
  const annotation = {
    id: newId('anno'),
    targetId,
    category: payload.category || 'issue',
    severity: payload.severity || 'minor',
    status: 'open',
    author: '',
    createdAt: new Date().toISOString(),
    text: String(payload.text).trim(),
    replies: [],
  }
  updateSpec((next) => {
    next.annotations = [...(next.annotations || []), annotation]
  })
  setStatus('已新增批注')
}

function updateAnnotation(id, patch) {
  updateSpec((next) => {
    const target = (next.annotations || []).find((item) => item && item.id === id)
    if (target) Object.assign(target, patch)
  }, { key: `anno:${id}` })
}

function removeAnnotation(id) {
  updateSpec((next) => {
    next.annotations = (next.annotations || []).filter((item) => !item || item.id !== id)
  })
  setStatus('已删除批注')
}

function replyAnnotation(id, text) {
  const value = String(text || '').trim()
  if (!value) return
  updateSpec((next) => {
    const target = (next.annotations || []).find((item) => item && item.id === id)
    if (!target) return
    target.replies = [...(target.replies || []), {
      id: newId('reply'),
      author: '',
      createdAt: new Date().toISOString(),
      text: value,
    }]
  })
}

/* ---------------- 元素增删改 ---------------- */
function addCatalogElement(id, x, y, options = {}) {
  const entry = catalog.entryOf(id)
  if (!entry || !page.value) return
  const w = Math.max(40, Number(entry.size?.w) || 180)
  const h = Math.max(24, Number(entry.size?.h) || 90)
  const pw = Number(page.value.width) || 1440
  const ph = Number(page.value.height) || 900
  let px = clamp(Math.round(x), 0, Math.max(0, pw - w))
  let py = clamp(Math.round(y), 0, Math.max(0, ph - h))
  // 点击添加没有明确落点，自动避开已有元素；拖放尊重用户位置
  if (options.avoidOverlap) {
    const spot = findFreeSpot({ x: px, y: py, w, h }, elements.value, page.value)
    px = spot.x
    py = spot.y
  }
  const el = {
    id: newId(),
    kind: 'catalog',
    catalogId: id,
    x: px,
    y: py,
    w,
    h,
    props: JSON.parse(JSON.stringify(entry.def?.defaultProps || entry.defaultProps || {})),
  }
  insertElements(page.value.id, [el])
  selectedIds.value = [el.id]
  setStatus(`已添加 ${entry.name || id}`)
}

/** 点击组件库：落到画布中心，并避开已有元素 */
function addAtCenter(id) {
  const stage = stageRef.value
  if (!stage) return
  const entry = catalog.entryOf(id)
  const w = Math.max(40, Number(entry?.size?.w) || 180)
  const h = Math.max(24, Number(entry?.size?.h) || 90)
  const rect = stage.getBoundingClientRect()
  addCatalogElement(id, rect.width / 2 / zoom.value - w / 2, rect.height / 2 / zoom.value - h / 2, { avoidOverlap: true })
}

/** 拖放：落到指针位置 */
function onDrop(id, event) {
  const stage = stageRef.value
  if (!stage) return
  const rect = stage.getBoundingClientRect()
  addCatalogElement(id, (event.clientX - rect.left) / zoom.value, (event.clientY - rect.top) / zoom.value)
}

async function onUpload(file) {
  setStatus('正在上传图片…')
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      // HTTP 头只能安全承载 ASCII：文件名先编码，服务端再解码
      headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
      body: file,
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error || '上传失败')
    const dataUrl = await resolveSrc(data.src)
    const spot = findFreeSpot({ x: 40, y: 40, w: 240, h: 160 }, elements.value, page.value)
    const el = { id: newId(), kind: 'image', x: spot.x, y: spot.y, w: 240, h: 160, src: data.src, alt: file.name, fit: 'cover' }
    imageUrls.value = { ...imageUrls.value, [el.id]: dataUrl }
    imageSrcs.value = { ...imageSrcs.value, [el.id]: data.src }
    insertElements(page.value.id, [el])
    selectedIds.value = [el.id]
    setStatus(`已上传 ${file.name}`)
  } catch (error) {
    setStatus(`上传失败：${error.message}`)
  }
}

function deleteSelection() {
  if (!selectedIds.value.length) return false
  if (!editableEls.value.length) {
    setStatus('选中的元素已锁定：先在图层面板解锁')
    return false
  }
  const ids = editableEls.value.map((el) => el.id)
  const count = ids.length
  removeElements(ids)
  clearSelection()
  setStatus(`已删除 ${count} 个元素`)
  return true
}

function commitField(id, key, value) {
  // 同一字段连续改名合并成一步撤销
  updateProp(id, key, value, { key: `field:${id}:${key}` })
}

function editFirst(id) {
  const node = document.getElementById(id)
  const field = node?.querySelector('[data-prop]')
  if (!field) return
  field.focus()
  const range = document.createRange()
  range.selectNodeContents(field)
  const selection = window.getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
}

/** 双击：文字 → 交给 contentEditable 原生进入编辑；非文字区域 → 编辑第一处文字 */
function onElementDblClick(el, event) {
  if (el && el.locked) return
  if (event && event.target && event.target.closest && event.target.closest('[data-prop]')) return
  if (el.groupId && wholeGroupSelected.value) {
    selectedIds.value = [el.id]
    setStatus('已进入组合，Esc 可重新选中整组')
    return
  }
  editFirst(el.id)
}

/* ---------------- 自定义组件 ---------------- */
async function createComponent(payload) {
  const id = String(payload && payload.id ? payload.id : '').trim()
  if (!id) return
  const label = String(payload && payload.label ? payload.label : '').trim() || id
  setStatus('正在生成组件…')
  try {
    const res = await fetch('/api/component', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, label, group: '本期自定义' }),
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error || '生成失败')
    try {
      await catalog.load()
    } catch (error) {
      setStatus(`组件已生成 ${data.catalogId}，但组件库刷新失败：${error.message}（重新加载页面即可）`)
      return
    }
    setStatus(`已生成组件 ${data.catalogId}（本项目 catalog/ 下）`)
  } catch (error) {
    setStatus(`生成组件失败：${error.message}`)
  }
}

/* ---------------- 复制 / 粘贴 / 组合 ---------------- */
async function readPayload() {
  // 系统剪贴板优先：用户可能刚在别的应用 / 标签页复制了内容，内部剪贴板不能把它盖住
  try {
    const text = await navigator.clipboard?.readText()
    const parsed = parseClipboard(text)
    if (parsed) return parsed
  } catch {
    // 无权限 / 非安全上下文：退回内部剪贴板
  }
  return clipboard.value
}

async function copySelection() {
  if (!selectedEls.value.length) return false
  const payload = { elements: JSON.parse(JSON.stringify(selectedEls.value)), page: null }
  clipboard.value = payload
  pasteCount.value = 0
  try {
    await navigator.clipboard?.writeText(serializeClipboard(payload))
  } catch {
    // 非 https / 无权限时忽略，内部剪贴板仍然可用
  }
  setStatus(`已复制 ${payload.elements.length} 个元素`)
  return true
}

async function cutSelection() {
  if (!(await copySelection())) return false
  deleteSelection()
  setStatus('已剪切元素')
  return true
}

async function pasteClipboard() {
  if (!page.value) return false
  const payload = await readPayload()
  const source = payload.elements
  if (!source.length) {
    setStatus(payload.page ? '剪贴板是整页，请用「粘贴页面」新建一页' : '剪贴板里没有可粘贴的内容')
    return false
  }
  const offset = 24 * (pasteCount.value + 1)
  const pasted = pasteElements(source, page.value, { dx: offset, dy: offset })
  if (!pasted.length) return false
  pasteCount.value += 1
  insertElements(page.value.id, pasted)
  selectedIds.value = pasted.map((el) => el.id)
  setStatus(`已粘贴 ${pasted.length} 个元素`)
  return true
}

/** 原地再复制一份（不覆盖剪贴板） */
function duplicateSelection() {
  if (!selectedEls.value.length || !page.value) return false
  const clones = pasteElements(selectedEls.value, page.value)
  if (!clones.length) return false
  insertElements(page.value.id, clones)
  selectedIds.value = clones.map((el) => el.id)
  setStatus(`已复制 ${clones.length} 个元素`)
  return true
}

/** Alt + 拖拽：先复制，再拖动复制出来的那一份 */
function duplicateForDrag(ids) {
  if (!page.value) return []
  const source = selectedElements(elements.value, ids)
  if (!source.length) return []
  const clones = pasteElements(source, page.value, { dx: 0, dy: 0 })
  insertElements(page.value.id, clones)
  const newIds = clones.map((el) => el.id)
  selectedIds.value = newIds
  return newIds
}

/** 整页复制到剪贴板 */
async function copyPage() {
  if (!page.value) return false
  const snapshot = pageSnapshot(page.value)
  const payload = { elements: [], page: snapshot }
  clipboard.value = payload
  try {
    await navigator.clipboard?.writeText(serializeClipboard(payload))
  } catch {
    // 忽略系统剪贴板失败
  }
  setStatus(`已复制页面「${page.value.name || page.value.id}」`)
  return true
}

/** 把页面快照粘贴成新页（插在当前页之后） */
function pastePageFrom(payload) {
  const snapshot = payload && payload.page
  if (!snapshot) {
    setStatus('剪贴板里没有可粘贴的页面')
    return false
  }
  const { page: created } = clonePage(snapshot)
  created.name = uniquePageName(created.name)
  insertPage(created, page.value?.id)
  switchPage(created.id)
  setStatus(`已粘贴为新页「${created.name}」`)
  return true
}

async function pastePage() {
  return pastePageFrom(await readPayload())
}

/** 组合选中元素 */
function groupSelection() {
  if (selectedIds.value.length < 2) {
    setStatus('至少选中 2 个元素才能组合')
    return false
  }
  const result = groupSelected(elements.value, selectedIds.value)
  if (!result.changed) return false
  replacePageElements(result.elements)
  setStatus(`已组合 ${selectedIds.value.length} 个元素`)
  return true
}

/** 取消组合 */
function ungroupSelection() {
  const result = ungroupSelected(elements.value, selectedIds.value)
  if (!result.changed) {
    setStatus('选中的元素没有组合')
    return false
  }
  replacePageElements(result.elements)
  setStatus('已取消组合')
  return true
}

function replacePageElements(nextElements) {
  updateSpec((next) => {
    const target = (next.prototype?.pages || []).find((p) => p && p.id === page.value?.id)
    if (target) target.elements = nextElements
  })
}

/** 图层面板：改名 / 隐藏 / 锁定 */
function updateLayerElement(id, patch) {
  updateElements([{ id, ...patch }], { key: `layer:${id}` })
}

/* ---------------- 位置 / 对齐 / 层级 ---------------- */
/** 方向键微调（整组一起动）；同一段连续移动合并成一步撤销 */
function nudge(dx, dy) {
  if (!selectedEls.value.length || !page.value) return false
  if (!editableEls.value.length) {
    setStatus('选中的元素已锁定：先在图层面板解锁')
    return false
  }
  const patches = nudgePatches(editableEls.value, dx, dy, page.value)
  if (!patches.length) return false
  updateElements(patches, { key: 'nudge' })
  return true
}

function alignSelection(mode) {
  if (!selectedEls.value.length || !page.value) return
  if (!editableEls.value.length) {
    setStatus('选中的元素已锁定：先在图层面板解锁')
    return
  }
  // Figma 习惯：多选时对齐到选区包围盒，单选时对齐到页面
  const box = selectedEls.value.length > 1
    ? boundsOf(selectedEls.value)
    : { x: 0, y: 0, w: Number(page.value.width) || 0, h: Number(page.value.height) || 0 }
  if (!box) return
  const pageW = Number(page.value.width) || 0
  const pageH = Number(page.value.height) || 0
  const patches = editableEls.value
    .map((el) => alignWithin(el, box, mode))
    .filter(Boolean)
    // 元素比页面还大时，右 / 底对齐不能把坐标推到负数
    .map((el) => ({
      id: el.id,
      x: pageW ? clamp(el.x, 0, Math.max(0, pageW - (Number(el.w) || 0))) : el.x,
      y: pageH ? clamp(el.y, 0, Math.max(0, pageH - (Number(el.h) || 0))) : el.y,
    }))
  updateElements(patches)
  setStatus(`已对齐 ${patches.length} 个元素（${selectedEls.value.length > 1 ? '到选区' : '到页面'}）`)
}

/** 等间距分布：首尾不动，中间元素均匀铺开（Figma 的 Distribute spacing） */
function distributeSelection(axis) {
  if (!editableEls.value.length) return
  if (editableEls.value.length < 3) {
    setStatus('至少选中 3 个元素才能等距分布')
    return
  }
  const patches = distributePatches(editableEls.value, axis)
  if (!patches.length) return
  updateElements(patches)
  setStatus(`已${axis === 'y' ? '垂直' : '水平'}等距分布 ${editableEls.value.length} 个元素`)
}

function reorderSelection(direction) {
  if (!primaryId.value) return
  if (primaryEl.value?.locked) {
    setStatus('选中的元素已锁定：先在图层面板解锁')
    return
  }
  replacePageElements(reorderElement(elements.value, primaryId.value, direction))
  setStatus(direction === 'front' ? '已置于顶层' : direction === 'back' ? '已置于底层' : '已调整层级')
}

/* ---------------- 属性面板 ---------------- */
/** 结构化编辑器已经给出绝对路径与最终值：直接写回，不再做类型猜测 */
function changePropPath(path, value) {
  if (!primaryEl.value) return
  updateProp(primaryId.value, path, value, { key: `prop:${primaryId.value}:${path}` })
}

function changeKey(key, value) {
  if (!primaryEl.value) return
  updateProp(primaryId.value, key, value, { key: `prop:${primaryId.value}:${key}` })
}

/** 改某处文字的字号 / 颜色 / 字重（不影响同组件其它文字） */
function changeTextStyle(key, patch) {
  const el = primaryEl.value
  if (!el || !key) return
  const source = el.textStyles && typeof el.textStyles === 'object' && !Array.isArray(el.textStyles) ? el.textStyles : {}
  const next = { ...source }
  const current = next[key]
  const merged = current && typeof current === 'object' && !Array.isArray(current) ? { ...current } : {}
  for (const [field, value] of Object.entries(patch || {})) {
    if (value == null || value === '') delete merged[field]
    else merged[field] = value
  }
  if (Object.keys(merged).length) next[key] = merged
  else delete next[key]
  updateElements([{ id: el.id, textStyles: next }], { key: `text:${el.id}:${key}` })
}

/** 清除某处文字的全部覆盖样式 */
function resetTextStyle(key) {
  const el = primaryEl.value
  if (!el || !key) return
  const source = el.textStyles && typeof el.textStyles === 'object' && !Array.isArray(el.textStyles) ? el.textStyles : {}
  const next = { ...source }
  delete next[key]
  updateElements([{ id: el.id, textStyles: next }])
}

function changeImage(patch) {
  if (!primaryEl.value) return
  updateElements([{ id: primaryId.value, ...patch }], { key: `image:${primaryId.value}` })
}

function changeLink(link) {
  if (!primaryEl.value) return
  const target = primaryEl.value
  updateSpec((next) => {
    const el = (next.prototype?.pages || [])
      .flatMap((p) => (p && Array.isArray(p.elements) ? p.elements : []))
      .find((item) => item && item.id === target.id)
    if (!el) return
    if (link) el.link = link
    else delete el.link
  })
}

function changeGeometry(patch) {
  const el = primaryEl.value
  if (!el) return
  const pageW = Number(page.value?.width) || 0
  const pageH = Number(page.value?.height) || 0
  const next = {}
  // 与拖拽 / 缩放走同一套边界：尺寸不小于 MIN_SIZE、不超出页面，坐标留在页面内
  if (patch.w != null) next.w = clamp(Math.round(Number(patch.w) || MIN_SIZE), MIN_SIZE, pageW || Infinity)
  if (patch.h != null) next.h = clamp(Math.round(Number(patch.h) || MIN_SIZE), MIN_SIZE, pageH || Infinity)
  const w = next.w ?? (Number(el.w) || MIN_SIZE)
  const h = next.h ?? (Number(el.h) || MIN_SIZE)
  if (patch.x != null) next.x = clamp(Math.round(Number(patch.x) || 0), 0, pageW ? Math.max(0, pageW - w) : Infinity)
  if (patch.y != null) next.y = clamp(Math.round(Number(patch.y) || 0), 0, pageH ? Math.max(0, pageH - h) : Infinity)
  updateElements([{ id: el.id, ...next }], { key: `geom:${el.id}` })
}

function addHotspot() {
  if (!primaryEl.value) return
  const ew = Math.max(1, Number(primaryEl.value.w) || 120)
  const eh = Math.max(1, Number(primaryEl.value.h) || 60)
  const x = Math.min(4, Math.max(0, ew - 1))
  const y = Math.min(4, Math.max(0, eh - 1))
  const next = [
    ...(primaryEl.value.hotspots || []),
    { id: newId('hs'), label: '按钮', x, y, w: Math.max(1, Math.min(120, ew - x)), h: Math.max(1, Math.min(32, eh - y)), link: null },
  ]
  updateElements([{ id: primaryId.value, hotspots: next }])
}

/** 按 props.items 自动铺一排热区 */
function addHotspotsFromItems() {
  const el = primaryEl.value
  if (!el) return
  const list = (el.props || {}).items
  if (!Array.isArray(list) || !list.length) return
  const totalW = Number(el.w) || 200
  const totalH = Number(el.h) || 60
  // 条目自己声明 items 的排列方向（菜单 / 列表是竖排，工具条是横排），不再按 catalogId 写死
  const def = catalog.defOf(el.catalogId)
  const vertical = def?.itemLayout === 'column'
  const hotspots = list.map((item, index) => {
    const label = typeof item === 'string' ? item : (item && (item.label || item.title || item.text)) || `按钮 ${index + 1}`
    // 均分可用空间，保证 n 个热区整体落在元素框内（不因最小尺寸兜底而越界）
    const size = vertical
      ? Math.max(0.5, (totalH - 8) / list.length)
      : Math.max(0.5, (totalW - 8) / list.length)
    return {
      id: newId('hs'),
      label,
      link: null,
      x: vertical ? 4 : 4 + index * size,
      y: vertical ? 4 + index * size : 4,
      w: vertical ? Math.max(1, totalW - 8) : size,
      h: vertical ? size : Math.max(1, totalH - 8),
    }
  })
  updateElements([{ id: el.id, hotspots }])
}

function changeHotspot(index, patch) {
  const el = primaryEl.value
  if (!el) return
  const next = [...(el.hotspots || [])]
  if (!next[index]) next[index] = { id: newId('hs'), label: '按钮', x: 0, y: 0, w: 80, h: 32, link: null }
  next[index] = { ...next[index], ...patch }
  updateElements([{ id: el.id, hotspots: next }], { key: `hotspot:${el.id}:${index}` })
}

function removeHotspot(index) {
  const el = primaryEl.value
  if (!el) return
  updateElements([{ id: el.id, hotspots: (el.hotspots || []).filter((_, i) => i !== index) }])
}

/* ---------------- 页面管理 ---------------- */
/** 页面名去重：重名会让按名接线歧义（删除页面后编号会重复、整页复制也会同名） */
function uniquePageName(base) {
  const used = new Set(pages.value.map((item) => String(item.name || item.id).trim()))
  const name = String(base || '页面').trim() || '页面'
  if (!used.has(name)) return name
  let index = 2
  while (used.has(`${name} ${index}`)) index += 1
  return `${name} ${index}`
}

function addPage() {
  const id = newId('page')
  const source = page.value
  // 新页沿用当前页的分辨率与底色：做移动端原型时不用每加一页都重设
  const nextPage = {
    id,
    name: uniquePageName(`页面 ${pages.value.length + 1}`),
    width: Number(source?.width) || 1440,
    height: Number(source?.height) || 900,
    theme: source?.theme === 'dark' ? 'dark' : 'light',
    bg: typeof source?.bg === 'string' && source.bg.trim() ? source.bg : 'light',
    present: 'page',
    elements: [],
  }
  insertPage(nextPage, page.value?.id)
  switchPage(id)
}

function removePage(id) {
  if (pages.value.length <= 1) {
    setStatus('至少保留一个页面')
    return
  }
  const target = pages.value.find((p) => p.id === id)
  if (target?.elements?.length && !window.confirm(`确定删除页面「${target.name || target.id}」？可用撤销恢复。`)) return
  const goneTargets = pageTargetIds(target)
  updateSpec((next) => {
    const kept = (next.prototype.pages || []).filter((p) => !p || p.id !== id)
    next.prototype.pages = kept
    if (next.prototype.startPageId === id) {
      const first = kept.find((p) => p && p.id)
      next.prototype.startPageId = first ? first.id : ''
    }
    // 锚在整页或其元素上的批注随页面一起删除
    next.annotations = pruneAnnotations(next.annotations, goneTargets)
    // 删页必须同一次变更里清掉引用：章节的 pageIds、其它元素的跳转目标
    for (const section of next.sections || []) {
      if (!section || !Array.isArray(section.pageIds)) continue
      section.pageIds = section.pageIds.filter((pageId) => pageId !== id)
    }
    for (const keptPage of kept) {
      if (!keptPage) continue
      for (const element of keptPage.elements || []) {
        if (!element) continue
        if (element.link && element.link.type === 'page' && element.link.pageId === id) delete element.link
        for (const hotspot of element.hotspots || []) {
          if (hotspot && hotspot.link && hotspot.link.type === 'page' && hotspot.link.pageId === id) hotspot.link = null
        }
      }
    }
  })
  if (currentPageId.value === id) {
    const kept = pages.value.filter((p) => p.id !== id)
    switchPage(kept[0]?.id || '')
  }
  setStatus('已删除页面')
}

function renamePage(id) {
  const target = pages.value.find((p) => p.id === id)
  if (!target) return
  const name = window.prompt('页面名称', target.name || target.id)
  if (!name || !name.trim()) return
  updatePage(id, { name: name.trim() })
}

function setPresent(value) {
  if (page.value) updatePage(page.value.id, { present: value })
}

function setBg(value) {
  if (!page.value) return
  const preset = PAGE_BACKGROUNDS[value]
  const patch = { bg: value }
  if (preset) patch.theme = preset.theme
  updatePage(page.value.id, patch)
}

function setResolution(value) {
  const preset = PAGE_PRESETS[value]
  if (!preset || !page.value) return
  updatePage(page.value.id, { width: preset.width, height: preset.height })
}

/** 自定义分辨率：与预设走同一个页面字段，夹在可绘制范围内 */
function setSize(patch) {
  if (!page.value) return
  const clampSize = (value, fallback) => clamp(Math.round(Number(value) || fallback), 120, 10000)
  updatePage(page.value.id, {
    width: clampSize(patch.width, Number(page.value.width) || 1440),
    height: clampSize(patch.height, Number(page.value.height) || 900),
  })
}

/** 缩放到预设比例 */
function setZoom(value) {
  const next = Number(value)
  if (!Number.isFinite(next) || next <= 0) return
  zoom.value = clamp(next, 0.1, 2)
}

/* ---------------- 右键菜单 ---------------- */
function openContextMenu(event) {
  const x = event && event.clientX ? event.clientX : 0
  const y = event && event.clientY ? event.clientY : 0
  contextMenu.value = { x, y }
}

const contextItems = computed(() => [
  { label: '复制', shortcut: shortcutLabel(ACTIONS.COPY, platform), disabled: !selectedIds.value.length, action: ACTIONS.COPY },
  { label: '粘贴', shortcut: shortcutLabel(ACTIONS.PASTE, platform), action: ACTIONS.PASTE },
  { label: '再复制一份', shortcut: shortcutLabel(ACTIONS.DUPLICATE, platform), disabled: !selectedIds.value.length, action: ACTIONS.DUPLICATE },
  { label: '剪切', shortcut: shortcutLabel(ACTIONS.CUT, platform), disabled: !selectedIds.value.length, action: ACTIONS.CUT },
  { separator: true },
  { label: '组合', shortcut: shortcutLabel(ACTIONS.GROUP, platform), disabled: selectedIds.value.length < 2, action: ACTIONS.GROUP },
  { label: '取消组合', shortcut: shortcutLabel(ACTIONS.UNGROUP, platform), disabled: !hasGroupInSelection.value, action: ACTIONS.UNGROUP },
  { separator: true },
  { label: '复制整页', shortcut: shortcutLabel(ACTIONS.COPY_PAGE, platform), action: ACTIONS.COPY_PAGE },
  { label: '粘贴为新页', shortcut: shortcutLabel(ACTIONS.PASTE_PAGE, platform), action: ACTIONS.PASTE_PAGE },
  { separator: true },
  { label: '删除', shortcut: shortcutLabel(ACTIONS.DELETE, platform), danger: true, disabled: !selectedIds.value.length, action: ACTIONS.DELETE },
])

/* ---------------- 快捷键 ---------------- */
function perform(action, shiftKey) {
  switch (action) {
    case ACTIONS.UNDO: return undo()
    case ACTIONS.REDO: return redo()
    case ACTIONS.COPY: return copySelection()
    case ACTIONS.CUT: return cutSelection()
    case ACTIONS.PASTE: return pasteClipboard()
    case ACTIONS.DUPLICATE: return duplicateSelection()
    case ACTIONS.DELETE:
      if (view.value === 'document') return false
      return deleteSelection()
    case ACTIONS.SAVE: return saveNow()
    case ACTIONS.SELECT_ALL: return selectAllElements()
    case ACTIONS.SELECT_NEXT: return cycleSelectionOrder(1)
    case ACTIONS.SELECT_PREV: return cycleSelectionOrder(-1)
    case ACTIONS.GROUP: return groupSelection()
    case ACTIONS.UNGROUP: return ungroupSelection()
    case ACTIONS.COPY_PAGE: return copyPage()
    case ACTIONS.PASTE_PAGE: return pastePage()
    case ACTIONS.ZOOM_IN: return zoomBy(0.1)
    case ACTIONS.ZOOM_OUT: return zoomBy(-0.1)
    case ACTIONS.ZOOM_FIT: return zoomToFit()
    case ACTIONS.ZOOM_RESET: return zoomReset()
    case ACTIONS.ZOOM_SELECTION: return zoomToSelection()
    case ACTIONS.ESCAPE:
      // Esc 只关闭最上面的一层，不顺手清掉选择
      if (contextMenu.value) {
        contextMenu.value = null
        return true
      }
      if (helpOpen.value) {
        helpOpen.value = false
        return true
      }
      if (connectSourceId.value) {
        cancelConnect()
        return true
      }
      if (view.value === 'document') return false
      // 双击进入组合后，Esc 先回到整组，再按一次才取消选择
      {
        const next = escapeSelection(elements.value, selectedIds.value)
        if (next.length) {
          selectedIds.value = next
          return true
        }
      }
      clearSelection()
      return true
    case ACTIONS.NUDGE_LEFT:
    case ACTIONS.NUDGE_RIGHT:
    case ACTIONS.NUDGE_UP:
    case ACTIONS.NUDGE_DOWN: {
      const [dx, dy] = nudgeDelta(action, shiftKey)
      return nudge(dx, dy)
    }
    default: return false
  }
}

function runContextItem(item) {
  if (!item || !item.action) return
  perform(item.action, false)
  contextMenu.value = null
}

/** 文档视图只保留这些动作；页面页签、画布、元素操作只在原型视图生效 */
const DOC_VIEW_ACTIONS = new Set([ACTIONS.UNDO, ACTIONS.REDO, ACTIONS.SAVE, ACTIONS.ESCAPE])

function onKeydown(event) {
  // 不能直接展开 DOM 事件：key / ctrlKey 等字段在原型上，spread 会丢
  const action = resolveShortcut({
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    platform,
  })
  if (!action) return
  // 正在输入文字：只放行保存与缩放，其余交给输入框自己处理
  if (isEditableTarget(event.target) && !allowedWhileEditing(action)) return
  // 文档视图没有画布对象：方向键微调、组合、粘贴元素等快捷键不能偷偷改原型
  if (view.value === 'document' && !DOC_VIEW_ACTIONS.has(action)) return
  if (event.defaultPrevented) return
  // 预览浮层是模态的：只保留 Esc 关闭，避免快捷键改到浮层后面的画布
  if (previewOpen.value) {
    if (action === ACTIONS.ESCAPE) {
      closePreview()
      event.preventDefault()
    }
    return
  }
  if (helpOpen.value && action !== ACTIONS.ESCAPE) return
  const handled = perform(action, event.shiftKey)
  if (handled !== false) event.preventDefault()
}

/** 有未保存改动时离开页面先确认，避免 600ms 节流窗口内的修改丢失 */
function onBeforeUnload(event) {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
})
</script>

<template>
  <div class="app">
    <ToolBar
      :pages="pages"
      :page="page"
      :zoom="zoom"
      :status="status"
      :dirty="dirty"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :has-selection="selectedIds.length > 0"
      :selection-count="selectedIds.length"
      :can-group="selectedIds.length > 1"
      :can-ungroup="hasGroupInSelection"
      :view="view"
      :platform="platform"
      :connect-mode="!!connectSourceId"
      @select-page="selectPage"
      @rename-page="renamePage"
      @remove-page="removePage"
      @add-page="addPage"
      @present-change="setPresent"
      @bg-change="setBg"
      @resolution-change="setResolution"
      @size-change="setSize"
      @zoom-in="zoomBy(0.1)"
      @zoom-out="zoomBy(-0.1)"
      @fit="zoomToFit"
      @zoom-set="setZoom"
      @undo="undo"
      @redo="redo"
      @group="groupSelection"
      @ungroup="ungroupSelection"
      @copy-page="copyPage"
      @paste-page="pastePage"
      @copy="copySelection"
      @cut="cutSelection"
      @paste="pasteClipboard"
      @toggle-help="helpOpen = !helpOpen"
      @save="saveNow"
      @view-change="setView"
      @preview="openPreview"
      @export-bundle="exportBundle"
      @export-prototype="exportPrototypeProject"
      @export-png="exporter.exportPng"
      @export-svg="exporter.exportSvg"
    />

    <ShortcutHelp v-if="helpOpen" :platform="platform" @close="helpOpen = false" />
    <ContextMenu
      v-if="contextMenu"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :items="contextItems"
      @close="contextMenu = null"
      @run="runContextItem"
    />

    <!-- 文档视图：章节大纲 + Markdown 正文 + 可收起的文档批注 -->
    <div v-if="ready && view === 'document'" class="workspace doc-workspace">
      <DocumentPanel
        :sections="sections"
        :pages="pages"
        :selected-section-id="currentSection ? currentSection.id : ''"
        :doc-annotations="docAnnotations"
        :annotations-open="docAnnoOpen"
        @select-section="selectSection"
        @rename-section="renameSection"
        @add-section="addSection"
        @remove-section="removeSection"
        @update-markdown="updateMarkdown"
        @link-page="linkPage"
        @unlink-page="unlinkPage"
        @open-page="openPage"
        @toggle-annotations="docAnnoOpen = !docAnnoOpen"
      />
      <AnnotationPanel
        v-if="docAnnoOpen"
        class="doc-anno-panel"
        scope="document"
        :items="docAnnotations"
        :anchor="docAnchor"
        :anchor-label="docAnchor ? docAnchor.label : ''"
        @add="addAnnotation"
        @update="updateAnnotation"
        @remove="removeAnnotation"
        @reply="replyAnnotation"
      />
    </div>

    <!-- 原型视图：组件库 + 画布 + 图层与属性/批注 -->
    <div v-else-if="ready" class="workspace">
      <CatalogPanel :entries="catalog.list.value" :errors="catalog.errors.value" @add="addAtCenter" @upload="onUpload" @create-component="createComponent" />

      <CanvasStage
        ref="canvasRef"
        v-model:stage="stageRef"
        :page="page"
        :zoom="zoom"
        :elements="elements"
        :selected-ids="selectedIds"
        :draft="draft"
        :guides="guides"
        :def-of="defOf"
        :image-url-of="imageUrlOf"
        @select="selectElement"
        @toggle-select="(id) => selectElement(id, true)"
        @select-deep="selectDeep"
        @select-prop="(id, key) => { selectElement(id); selectedProp = key }"
        @start-drag="startDrag"
        @start-resize="startResize"
        @start-resize-box="startSelectionResize"
        @field-commit="commitField"
        @dblclick-element="onElementDblClick"
        @marquee-select="selectMany"
        @clear-select="clearSelection"
        @drop="onDrop"
        @zoom-at="zoomAt"
        @context-menu="openContextMenu"
        @contextmenu-element="openContextMenu"
      />

      <aside class="side">
        <div v-if="pageSections.length" class="page-sections">
          <span class="page-sections-label">所属需求</span>
          <button v-for="section in pageSections" :key="section.id" @click="openSection(section.id)">
            {{ sectionTitleOf(section) }}
          </button>
        </div>
        <div v-else class="page-sections page-sections-none">
          <span>未关联需求章节（可选）</span>
        </div>
        <div class="side-tabs" role="tablist">
          <button :class="['side-tab', { active: rightTab === 'props' }]" @click="rightTab = 'props'">属性</button>
          <button :class="['side-tab', { active: rightTab === 'flow' }]" @click="rightTab = 'flow'">流程</button>
          <button :class="['side-tab', { active: rightTab === 'anno' }]" @click="rightTab = 'anno'">
            批注<span class="count">{{ protoAnnotations.length }}</span>
          </button>
        </div>

        <FlowPanel
          v-if="rightTab === 'flow'"
          class="side-body"
          :pages="pages"
          :current-page-id="page ? page.id : ''"
          @open="openPage"
          @select="(pageId, elementId) => { switchPage(pageId); selectElement(elementId, false, true) }"
        />

        <AnnotationPanel
          v-else-if="rightTab === 'anno'"
          class="side-body"
          scope="prototype"
          :items="protoAnnotations"
          :anchor="protoAnchor"
          :anchor-label="protoAnchor ? protoAnchor.label : ''"
          @add="addAnnotation"
          @update="updateAnnotation"
          @remove="removeAnnotation"
          @reply="replyAnnotation"
        />

        <template v-else>
          <LayerList
            :elements="elements"
            :selected-ids="selectedIds"
            :def-of="defOf"
            @select="selectElement"
            @toggle-select="(id) => selectElement(id, true)"
            @update="updateLayerElement"
          />
          <PropertyPanel
            :element="primaryEl"
            :def="selectedDef"
            :pages="pages"
            :selected-prop="selectedProp"
            :platform="platform"
            :can-undo="canUndo"
            :can-redo="canRedo"
            :selection-count="selectedIds.length"
            :can-group="selectedIds.length > 1"
            :can-ungroup="hasGroupInSelection"
            :fields="textFields"
            @prop-path-change="changePropPath"
            @key-change="changeKey"
            @select-prop="(id, key) => { selectElement(id); selectedProp = key }"
            @text-style-change="changeTextStyle"
            @text-style-reset="resetTextStyle"
            @image-change="changeImage"
            @link-change="changeLink"
            @hotspot-add="addHotspot"
            @hotspot-from-items="addHotspotsFromItems"
            @hotspot-change="changeHotspot"
            @hotspot-remove="removeHotspot"
            @geometry-change="changeGeometry"
            @delete="deleteSelection"
            @copy="copySelection"
            @cut="cutSelection"
            @paste="pasteClipboard"
            @duplicate="duplicateSelection"
            @group="groupSelection"
            @ungroup="ungroupSelection"
            @align="alignSelection"
            @distribute="distributeSelection"
            @connect-start="startConnect"
            @reorder="reorderSelection"
            @undo="undo"
            @redo="redo"
          />
        </template>
      </aside>
    </div>

    <div v-else class="app-loading" role="status">
      <template v-if="loadError">
        <span>加载失败：{{ loadError }}，请检查开发服务或刷新重试</span>
      </template>
      <template v-else>
        <span class="spinner" />
        <span>正在加载需求规格与组件库…</span>
      </template>
    </div>

    <div v-if="ready && connectSourceId" class="connect-banner" role="status">
      <span>连线中：点击顶部目标页面页签完成</span>
      <button @click="cancelConnect">取消（Esc）</button>
    </div>

    <PreviewOverlay
      v-if="ready && previewOpen"
      :html="previewHtml"
      :loading="previewLoading"
      :error="previewError"
      @close="closePreview"
      @refresh="refreshPreview"
      @export="exportBundle"
    />
  </div>
</template>
