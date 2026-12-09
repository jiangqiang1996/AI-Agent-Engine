<script setup>
/**
 * 画布：缩放容器 + 页面舞台 + 元素渲染 + 框选 + 参考线 + 平移/缩放。
 *
 * 复刻 Figma 的空白区交互：
 *   - 空白处按住拖拽 = 框选（拖出选框，松手选中相交元素）；
 *   - 空格 + 拖拽、或按住中键 = 平移画布；
 *   - Ctrl/⌘ + 滚轮 = 以指针为中心缩放。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CanvasElement from './CanvasElement.vue'
import { DND_TYPE } from '../composables/useCanvasInteraction.js'
import { pageBackground } from '../constants.js'
import { boundsOf, rectFromPoints } from '../geometry.js'

const props = defineProps({
  page: { type: Object, default: null },
  zoom: { type: Number, default: 1 },
  elements: { type: Array, default: () => [] },
  selectedIds: { type: Array, default: () => [] },
  draft: { type: Object, default: null },
  guides: { type: Array, default: () => [] },
  defOf: { type: Function, required: true },
  imageUrlOf: { type: Function, required: true },
})

const emit = defineEmits([
  'select', 'toggle-select', 'select-deep', 'select-prop', 'start-drag', 'start-resize', 'start-resize-box',
  'field-commit', 'dblclick-element', 'contextmenu-element',
  'marquee-select', 'clear-select', 'drop', 'zoom-at', 'context-menu',
])

const stageRef = defineModel('stage', { default: null })
const areaRef = ref(null)
const spaceHeld = ref(false)
const marquee = ref(null)
const panning = ref(false)

const selectedSet = computed(() => new Set(props.selectedIds))
const primaryId = computed(() => (props.selectedIds.length ? props.selectedIds[0] : ''))
/** 隐藏元素不参与画布渲染与框选；仍然保留在图层面板里 */
const visibleElements = computed(() => (props.elements || []).filter((el) => el && !el.hidden))
/** 多选时在选区外接框上提供缩放手柄（单选仍用元素自身的 8 向手柄） */
const boxHandles = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']
const selectionBox = computed(() => {
  if (props.selectedIds.length < 2) return null
  const picked = visibleElements.value.filter((el) => selectedSet.value.has(el.id))
  if (picked.length < 2) return null
  const map = props.draft || {}
  return boundsOf(picked.map((el) => {
    const next = map[el.id]
    return {
      x: next ? next.x : Number(el.x) || 0,
      y: next ? next.y : Number(el.y) || 0,
      w: next ? next.w : Number(el.w) || 0,
      h: next ? next.h : Number(el.h) || 0,
    }
  }))
})
const selectionStyle = computed(() => {
  const box = selectionBox.value
  if (!box) return null
  return { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }
})
/** 只有单选单个元素时才显示缩放手柄（多选/组合缩放会改变内部相对位置，暂不支持） */
const resizeEnabled = computed(() => props.selectedIds.length === 1)

const scalerStyle = computed(() => ({
  width: `${(props.page?.width || 1440) * props.zoom}px`,
  height: `${(props.page?.height || 900) * props.zoom}px`,
}))

const zoomStyle = computed(() => ({
  width: `${props.page?.width || 1440}px`,
  height: `${props.page?.height || 900}px`,
  transform: `scale(${props.zoom})`,
  transformOrigin: '0 0',
}))

const stageStyle = computed(() => ({
  width: `${props.page?.width || 1440}px`,
  height: `${props.page?.height || 900}px`,
  background: pageBackground(props.page),
}))

const marqueeStyle = computed(() => {
  const m = marquee.value
  if (!m) return null
  return { left: `${m.x}px`, top: `${m.y}px`, width: `${m.w}px`, height: `${m.h}px` }
})

/** 屏幕坐标 → 页面坐标 */
function toPagePoint(event) {
  const stage = stageRef.value
  if (!stage) return { x: 0, y: 0 }
  const rect = stage.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / props.zoom,
    y: (event.clientY - rect.top) / props.zoom,
  }
}

function onDragOver(event) {
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onDrop(event) {
  event.preventDefault()
  const id = event.dataTransfer?.getData(DND_TYPE) || event.dataTransfer?.getData('text/plain')
  if (!id) return
  emit('drop', id, event)
}

/** 空白处按下：框选（或空格/中键平移） */
function onAreaPointerDown(event) {
  const onEmpty = event.target === event.currentTarget || event.target.classList?.contains('stage')
  if (!onEmpty) return
  if (event.button === 2) return

  if (spaceHeld.value || event.button === 1) {
    event.preventDefault()
    startPan(event)
    return
  }
  if (event.button !== 0) return

  emit('clear-select')
  const start = toPagePoint(event)
  marquee.value = { x: Math.round(start.x), y: Math.round(start.y), w: 0, h: 0 }
  const area = areaRef.value

  const onMove = (ev) => {
    const point = toPagePoint(ev)
    marquee.value = rectFromPoints(start, point)
    // 自动滚动：拖到画布边缘时滚动画布，框选不受视口限制
    if (area) {
      const box = area.getBoundingClientRect()
      if (ev.clientX > box.right - 24) area.scrollLeft += 18
      else if (ev.clientX < box.left + 24) area.scrollLeft -= 18
      if (ev.clientY > box.bottom - 24) area.scrollTop += 18
      else if (ev.clientY < box.top + 24) area.scrollTop -= 18
    }
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    const rect = marquee.value
    marquee.value = null
    if (!rect || rect.w < 3 || rect.h < 3) return
    emit('marquee-select', rect)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

/** 平移：改画布容器的 scrollLeft / scrollTop */
function startPan(event) {
  const area = areaRef.value
  if (!area) return
  panning.value = true
  const startX = event.clientX
  const startY = event.clientY
  const left = area.scrollLeft
  const top = area.scrollTop

  const onMove = (ev) => {
    area.scrollLeft = left - (ev.clientX - startX)
    area.scrollTop = top - (ev.clientY - startY)
  }
  const onUp = () => {
    panning.value = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

/** Ctrl/⌘ + 滚轮：以指针为中心缩放 */
function onWheel(event) {
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  emit('zoom-at', {
    factor: event.deltaY < 0 ? 1.1 : 1 / 1.1,
    clientX: event.clientX,
    clientY: event.clientY,
  })
}

function onKeyDown(event) {
  if (event.code === 'Space' && !event.repeat) spaceHeld.value = true
}
function onKeyUp(event) {
  if (event.code === 'Space') spaceHeld.value = false
}
function onBlur() {
  spaceHeld.value = false
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
})
</script>

<template>
  <main
    ref="areaRef"
    :class="['canvas-area', { 'is-panning': panning, 'is-space': spaceHeld }]"
    @dragover="onDragOver"
    @drop="onDrop"
    @pointerdown="onAreaPointerDown"
    @wheel="onWheel"
    @contextmenu.prevent="emit('context-menu', $event)"
  >
    <div v-if="page" class="stage-scaler" :style="scalerStyle">
      <div class="stage-zoom" :style="zoomStyle">
        <div :ref="(el) => (stageRef = el)" class="stage" :style="stageStyle">
          <CanvasElement
            v-for="el in visibleElements"
            :key="el.id"
            :el="el"
            :def="defOf(el.catalogId)"
            :page="page"
            :image-url="imageUrlOf(el)"
            :selected="selectedSet.has(el.id)"
            :primary="primaryId === el.id"
            :locked="!!el.locked"
            :resize-enabled="resizeEnabled && primaryId === el.id"
            :draft="draft"
            @select="emit('select', $event)"
            @toggle-select="emit('toggle-select', $event)"
            @select-deep="emit('select-deep', $event)"
            @select-prop="(id, key) => emit('select-prop', id, key)"
            @start-drag="(ev, target, mode) => emit('start-drag', ev, target, mode)"
            @start-resize="(ev, target, mode) => emit('start-resize', ev, target, mode)"
            @field-commit="(id, key, value) => emit('field-commit', id, key, value)"
            @dblclick-element="(el, ev) => emit('dblclick-element', el, ev)"
            @contextmenu-element="emit('contextmenu-element', $event)"
          />

          <!-- 多选缩放手柄：整体缩放选区包围盒 -->
          <div
            v-if="selectionStyle"
            class="selection-frame"
            :style="selectionStyle"
            title="拖动整体缩放选区（Shift 等比）"
          >
            <span
              v-for="handle in boxHandles"
              :key="handle"
              :class="['resize-handle', 'handle-' + handle]"
              :title="`整体缩放（Shift 等比）· ${handle}`"
              @pointerdown.stop="emit('start-resize-box', $event, handle)"
            />
          </div>

          <!-- 对齐参考线 -->
          <div
            v-for="(guide, index) in guides"
            :key="index"
            :class="['guide', guide.axis === 'x' ? 'guide-v' : 'guide-h', { 'is-page': guide.kind === 'page' }]"
            :style="guide.axis === 'x' ? { left: `${guide.pos}px` } : { top: `${guide.pos}px` }"
          />

          <!-- 框选 -->
          <div v-if="marqueeStyle" class="marquee" :style="marqueeStyle" />
        </div>
      </div>
    </div>
    <div v-else class="canvas-empty">还没有页面，点上方「＋ 页面」开始</div>
  </main>
</template>
