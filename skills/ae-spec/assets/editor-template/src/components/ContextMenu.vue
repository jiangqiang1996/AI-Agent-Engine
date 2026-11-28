<script setup>
/** 右键菜单：与工具栏/快捷键共用同一套动作 */
import { onBeforeUnmount, onMounted } from 'vue'

defineProps({
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
  items: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'run'])

function close() {
  emit('close')
}

function onDocumentPointerDown(event) {
  if (event.target.closest('.context-menu')) return
  close()
}

function onKeyDown(event) {
  if (event.key === 'Escape') close()
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  document.addEventListener('keydown', onKeyDown)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <div class="context-menu" :style="{ left: `${x}px`, top: `${y}px` }" role="menu" @contextmenu.prevent>
    <template v-for="(item, index) in items" :key="index">
      <div v-if="item.separator" class="context-sep" />
      <button
        v-else
        :class="['context-item', { danger: item.danger }]"
        :disabled="item.disabled"
        role="menuitem"
        @click="emit('run', item); close()"
      >
        <span class="context-label">{{ item.label }}</span>
        <kbd v-if="item.shortcut">{{ item.shortcut }}</kbd>
      </button>
    </template>
  </div>
</template>
