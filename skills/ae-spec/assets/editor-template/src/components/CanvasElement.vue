<script setup>
/**
 * 画布上的单个元素：
 *   - v-html 渲染目录 render() 的结果（真实 DOM/SVG，所见即所得）
 *   - data-prop 文字变成 contenteditable，失焦提交回 props
 *   - 拖动移动（支持多选 / 组合整体移动）与 8 向手柄缩放出父组件处理
 *   - Alt + 拖拽 = 复制并拖动（Figma 习惯）
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { elementHtml } from '../render.js'
import { pageBackground, pageTheme } from '../constants.js'

const props = defineProps({
  el: { type: Object, required: true },
  def: { type: Object, default: null },
  page: { type: Object, default: null },
  imageUrl: { type: String, default: '' },
  selected: { type: Boolean, default: false },
  primary: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  resizeEnabled: { type: Boolean, default: false },
  draft: { type: Object, default: null },
})

const emit = defineEmits([
  'select', 'toggle-select', 'select-deep', 'select-prop', 'start-drag', 'start-resize',
  'field-commit', 'dblclick-element', 'contextmenu-element',
])

const innerRef = ref(null)

const ctx = computed(() => ({
  width: Number(props.el.w) || 100,
  height: Number(props.el.h) || 60,
  theme: pageTheme(props.page),
  bg: pageBackground(props.page),
  // 组件用它生成页面内唯一的控件名（单选组 / 表单），画布与导出必须一致
  elementId: props.el.id,
}))

const html = computed(() => elementHtml(props.el, props.def, ctx.value, props.imageUrl))

const draftOf = computed(() => {
  const map = props.draft || {}
  return map[props.el.id] || null
})

const geometry = computed(() => {
  const d = draftOf.value
  return {
    left: `${d ? d.x : Number(props.el.x) || 0}px`,
    top: `${d ? d.y : Number(props.el.y) || 0}px`,
    width: `${d ? d.w : Number(props.el.w) || 100}px`,
    height: `${d ? d.h : Number(props.el.h) || 60}px`,
  }
})

const sizeBadge = computed(() => {
  const d = draftOf.value
  const w = d ? d.w : Number(props.el.w) || 0
  const h = d ? d.h : Number(props.el.h) || 0
  return `${Math.round(w)} × ${Math.round(h)}`
})

const linkValue = computed(() => {
  const link = props.el.link
  if (!link || !link.type) return ''
  return link.type === 'page' ? `page:${link.pageId}` : link.type
})

const hotspots = computed(() => (Array.isArray(props.el.hotspots) ? props.el.hotspots : [])
  .filter((hotspot) => hotspot && typeof hotspot === 'object' && !Array.isArray(hotspot)))

/** 8 个缩放手柄；只在「单选单个元素」时出现 */
const HANDLES = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']

/** 把 data-prop 文字变成可就地编辑 */
function attachEditable() {
  const root = innerRef.value
  if (!root) return
  for (const span of root.querySelectorAll('[data-prop]')) {
    if (span.dataset.aeEditable === '1') continue
    span.dataset.aeEditable = '1'
    span.contentEditable = props.locked ? 'false' : 'true'
    span.spellcheck = false

    // 进入编辑时记下原文，用于 Esc 撤销与失焦比对
    let original = span.textContent

    span.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
      if (props.locked) {
        emit('select', props.el.id)
        return
      }
      emit('select-prop', props.el.id, span.getAttribute('data-prop'))
    })
    span.addEventListener('focus', () => {
      original = span.textContent
    })
    span.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        span.blur()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        span.textContent = original
        span.blur()
      }
    })
    span.addEventListener('blur', () => {
      if (props.locked) return
      // 不依赖 focus 是否触发过：直接和原文比对，改了才提交
      const key = span.getAttribute('data-prop')
      const value = span.textContent
      if (value !== original) {
        original = value
        emit('field-commit', props.el.id, key, value)
      }
    })
  }
}

onMounted(attachEditable)
watch(html, () => nextTick(attachEditable))
// 锁定开关不改变渲染结果，但必须立刻收回就地编辑能力
watch(() => props.locked, (locked) => {
  const root = innerRef.value
  if (!root) return
  for (const span of root.querySelectorAll('[data-prop]')) span.contentEditable = locked ? 'false' : 'true'
})

function onPointerDown(event) {
  if (props.locked) {
    // 锁定元素只能从图层面板选中 / 解锁，画布上不响应拖动，避免误改
    emit('select', props.el.id)
    return
  }
  if (event.target.closest('[data-prop]')) return
  if (event.target.closest('.resize-handle')) return
  // Figma 习惯：Ctrl/⌘ + 点击直接选中组合里的子元素，不展开整组
  if ((event.ctrlKey || event.metaKey) && props.el.groupId) {
    emit('select-deep', props.el.id)
    emit('start-drag', event, props.el, 'move')
    return
  }
  if (event.shiftKey) {
    // 加选 / 减选只改选择，不顺手拖动（刚被取消选中的元素更不该动）
    emit('toggle-select', props.el.id)
    return
  }
  emit('select', props.el.id)
  emit('start-drag', event, props.el, 'move')
}

function onContextMenu(event) {
  event.preventDefault()
  event.stopPropagation()
  if (!props.selected) emit('select', props.el.id)
  emit('contextmenu-element', event)
}
</script>

<template>
  <div
    :id="el.id"
    :class="['el', `el-${el.kind}`, { 'is-selected': selected, 'is-primary': primary, 'is-linked': !!linkValue, 'is-grouped': !!el.groupId, 'is-locked': locked }]"
    :data-link="linkValue || undefined"
    :style="geometry"
    :title="locked ? '已锁定：在图层面板解锁后可编辑' : selected ? sizeBadge : '单击选中；Shift 加选；Ctrl/⌘ 点击进入组合；Alt 拖拽复制；双击文字就地编辑'"
    @pointerdown="onPointerDown"
    @dblclick="emit('dblclick-element', el, $event)"
    @contextmenu="onContextMenu"
  >
    <div ref="innerRef" class="el-inner" v-html="html" />

    <div
      v-for="(hs, index) in hotspots"
      :key="hs.id || index"
      class="hotspot"
      :title="hs.label || '按钮交互'"
      :style="{
        left: `${Number(hs.x) || 0}px`,
        top: `${Number(hs.y) || 0}px`,
        width: `${Number(hs.w) || 40}px`,
        height: `${Number(hs.h) || 30}px`,
      }"
      @pointerdown.stop="emit('select', el.id)"
    />

    <span v-if="selected" class="el-badge">{{ sizeBadge }}</span>
    <span v-if="selected && el.groupId" class="el-group-flag" title="元素属于一个组合">组合</span>

    <span
      v-for="handle in (resizeEnabled && !locked ? HANDLES : [])"
      :key="handle"
      :class="['resize-handle', 'handle-' + handle]"
      :title="`拖动缩放（按住 Shift 等比）· ${handle}`"
      @pointerdown.stop="emit('start-resize', $event, el, handle)"
    />
  </div>
</template>
