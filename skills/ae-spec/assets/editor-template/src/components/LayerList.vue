<script setup>
/**
 * 图层列表：按层叠顺序（顶层在前）列出当前页元素。
 *
 * Figma 的图层面板是定位元素最快的方式——被别的元素盖住时，从列表里点一下就能选中。
 * 这里同时承担命名与可见性管理：双击改名，行尾切换隐藏 / 锁定。
 * 隐藏元素不参与画布渲染与导出；锁定元素在画布上不能拖动或缩放。
 */
import { computed, nextTick, ref } from 'vue'

const props = defineProps({
  elements: { type: Array, default: () => [] },
  selectedIds: { type: Array, default: () => [] },
  defOf: { type: Function, required: true },
})

const emit = defineEmits(['select', 'toggle-select', 'update'])

const selectedSet = computed(() => new Set(props.selectedIds))

/** 顶层在前，符合图层面板的直觉 */
const rows = computed(() => [...props.elements].reverse())

const editingId = ref('')
const draftName = ref('')
const inputRef = ref(null)

function nameOf(el) {
  if (!el) return ''
  if (el.name) return el.name
  if (el.kind === 'image') return el.alt || '图片'
  const def = props.defOf(el.catalogId)
  return (def && def.name) || el.catalogId || el.id
}

function onRowClick(event, id) {
  if (event && event.shiftKey) emit('toggle-select', id)
  else emit('select', id)
}

function startRename(el) {
  editingId.value = el.id
  draftName.value = nameOf(el)
  nextTick(() => {
    const raw = inputRef.value
    const input = Array.isArray(raw) ? raw[0] : raw
    if (input) {
      input.focus()
      input.select()
    }
  })
}

function commitRename(el) {
  if (editingId.value !== el.id) return
  const name = draftName.value.trim()
  editingId.value = ''
  if (name && name !== nameOf(el)) emit('update', el.id, { name })
}

function cancelRename() {
  editingId.value = ''
}
</script>

<template>
  <section class="layers">
    <div class="layers-head">
      图层<span class="count">{{ elements.length }}</span>
    </div>
    <div class="layer-list">
      <div
        v-for="el in rows"
        :key="el.id"
        :class="['layer-row', { active: selectedSet.has(el.id), muted: el.hidden }]"
        :title="`${nameOf(el)} · ${el.id}（双击改名）`"
        role="button"
        tabindex="0"
        @click="onRowClick($event, el.id)"
        @dblclick.stop="startRename(el)"
        @keydown.enter="onRowClick($event, el.id)"
      >
        <span class="layer-kind" :data-kind="el.kind === 'image' ? 'image' : (el.catalogId || '').startsWith('chart') || (el.catalogId || '').startsWith('screen-map') ? 'chart' : 'component'">
          {{ el.kind === 'image' ? '▣' : el.catalogId && el.catalogId.startsWith('chart') ? '◔' : '▤' }}
        </span>
        <input
          v-if="editingId === el.id"
          ref="inputRef"
          v-model="draftName"
          class="layer-rename"
          @click.stop
          @blur="commitRename(el)"
          @keydown.enter.prevent="commitRename(el)"
          @keydown.esc.prevent="cancelRename"
        />
        <span v-else class="layer-name">{{ nameOf(el) }}</span>
        <span v-if="el.groupId" class="layer-group" title="属于一个组合">组合</span>
        <button
          :class="['layer-toggle', { on: el.hidden }]"
          :title="el.hidden ? '显示（不参与导出）' : '隐藏（不参与画布与导出）'"
          @click.stop="emit('update', el.id, { hidden: !el.hidden })"
        >
          {{ el.hidden ? '◌' : '◉' }}
        </button>
        <button
          :class="['layer-toggle', { on: el.locked }]"
          :title="el.locked ? '解锁' : '锁定（画布上不可拖动）'"
          @click.stop="emit('update', el.id, { locked: !el.locked })"
        >
          {{ el.locked ? '🔒' : '🔓' }}
        </button>
      </div>
      <p v-if="!rows.length" class="layers-empty">当前页还没有元素</p>
    </div>
  </section>
</template>
