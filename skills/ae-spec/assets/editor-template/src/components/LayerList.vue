<script setup>
/**
 * 图层列表：按层叠顺序（顶层在前）列出当前页元素。
 *
 * Figma 的图层面板是定位元素最快的方式——被别的元素盖住时，从列表里点一下就能选中。
 */
import { computed } from 'vue'

const props = defineProps({
  elements: { type: Array, default: () => [] },
  selectedIds: { type: Array, default: () => [] },
  defOf: { type: Function, required: true },
})

const emit = defineEmits(['select', 'toggle-select'])

const selectedSet = computed(() => new Set(props.selectedIds))

/** 顶层在前，符合图层面板的直觉 */
const rows = computed(() => [...props.elements].reverse())

function nameOf(el) {
  if (!el) return ''
  if (el.kind === 'image') return el.alt || '图片'
  const def = props.defOf(el.catalogId)
  return (def && def.name) || el.catalogId || el.id
}

function onRowClick(event, id) {
  if (event && event.shiftKey) emit('toggle-select', id)
  else emit('select', id)
}
</script>

<template>
  <section class="layers">
    <div class="layers-head">
      图层<span class="count">{{ elements.length }}</span>
    </div>
    <div class="layer-list">
      <button
        v-for="el in rows"
        :key="el.id"
        :class="['layer-row', { active: selectedSet.has(el.id) }]"
        :title="`${nameOf(el)} · ${el.id}`"
        @click="onRowClick($event, el.id)"
      >
        <span class="layer-kind" :data-kind="el.kind === 'image' ? 'image' : (el.catalogId || '').startsWith('chart') || (el.catalogId || '').startsWith('screen-map') ? 'chart' : 'component'">
          {{ el.kind === 'image' ? '▣' : el.catalogId && el.catalogId.startsWith('chart') ? '◔' : '▤' }}
        </span>
        <span class="layer-name">{{ nameOf(el) }}</span>
        <span v-if="el.groupId" class="layer-group" title="属于一个组合">组合</span>
      </button>
      <p v-if="!rows.length" class="layers-empty">当前页还没有元素</p>
    </div>
  </section>
</template>
