<script setup>
/**
 * 左侧组件库：按**类型分组**展示目录条目，分组可折叠，支持搜索与拖拽。
 *
 * 分组顺序、说明与搜索过滤都在 `../catalog-layout.js`（纯函数），这里只负责渲染。
 */
import { computed, ref } from 'vue'
import { DND_TYPE } from '../composables/useCanvasInteraction.js'
import { groupEntries } from '../catalog-layout.js'

const props = defineProps({
  entries: { type: Array, default: () => [] },
  errors: { type: Array, default: () => [] },
})

const emit = defineEmits(['add', 'upload', 'create-component'])

const keyword = ref('')
const fileRef = ref(null)
const creating = ref(false)
const draftId = ref('comp-')
const draftLabel = ref('')
/** 折叠状态：默认全部展开，只记住用户主动收起的 */
const collapsed = ref(new Set())

const groups = computed(() => groupEntries(props.entries, keyword.value))
const searching = computed(() => keyword.value.trim().length > 0)
const total = computed(() => props.entries.length)

function isOpen(name) {
  return searching.value || !collapsed.value.has(name)
}

function toggleGroup(name) {
  const next = new Set(collapsed.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  collapsed.value = next
}

function collapseAll() {
  collapsed.value = new Set(groups.value.map((group) => group.name))
}

function expandAll() {
  collapsed.value = new Set()
}

function onDragStart(event, entry) {
  if (!entry || !entry.def) {
    event.preventDefault()
    return
  }
  event.dataTransfer.setData(DND_TYPE, entry.id)
  // 同时写 text/plain：部分浏览器只允许读这一种类型
  event.dataTransfer.setData('text/plain', entry.id)
  event.dataTransfer.effectAllowed = 'copy'
}

function pickFile() {
  fileRef.value?.click()
}

function onFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) emit('upload', file)
}

function submitCreate() {
  const id = draftId.value.trim()
  if (!id) return
  emit('create-component', { id, label: draftLabel.value.trim() || id })
  creating.value = false
  draftId.value = 'comp-'
  draftLabel.value = ''
}
</script>

<template>
  <aside class="catalog-panel">
    <div class="panel-head">
      组件库<span class="count">{{ total }}</span>
      <span class="panel-actions">
        <button title="全部展开" @click="expandAll">展开</button>
        <button title="全部收起" @click="collapseAll">收起</button>
      </span>
    </div>

    <input v-model="keyword" class="catalog-search" type="search" placeholder="搜索组件名 / 分组…" />

    <div v-if="errors.length" class="catalog-errors">
      <div v-for="(err, i) in errors" :key="i">{{ err.file || err.layer || 'catalog' }}：{{ err.error }}</div>
    </div>

    <div class="catalog-list">
      <section v-for="group in groups" :key="group.name" class="catalog-group">
        <button class="group-head" :title="group.hint" @click="toggleGroup(group.name)">
          <span class="group-caret">{{ isOpen(group.name) ? '▾' : '▸' }}</span>
          <span class="group-name">{{ group.name }}</span>
          <span class="group-count">{{ group.items.length }}</span>
        </button>
        <p v-if="isOpen(group.name) && group.hint" class="group-hint">{{ group.hint }}</p>
        <div v-if="isOpen(group.name)" class="group-items">
          <button
            v-for="entry in group.items"
            :key="entry.id"
            class="catalog-item"
            :disabled="!entry.def"
            :draggable="!!entry.def"
            :title="entry.def ? `${entry.name || entry.id}\n拖到画布或点击添加到画布中心 · ${entry.id}` : `${entry.id}：模块加载失败，见上方错误`"
            @dragstart="onDragStart($event, entry)"
            @click="emit('add', entry.id)"
          >
            <span class="item-name">{{ entry.name || entry.id }}</span>
            <small>{{ entry.id }}</small>
          </button>
        </div>
      </section>
      <p v-if="!groups.length" class="hint">没有匹配的组件，换个关键字试试。</p>
    </div>

    <button class="upload-btn" @click="pickFile">＋ 上传图片</button>
    <button class="upload-btn" title="在当前需求工作区的 catalog 下新建一个组件" @click="creating = !creating">
      ＋ 新建自定义组件
    </button>
    <form v-if="creating" class="create-component" @submit.prevent="submitCreate">
      <input v-model="draftId" type="text" placeholder="组件 id（comp-my-panel）" spellcheck="false" />
      <input v-model="draftLabel" type="text" placeholder="显示名（可空）" />
      <div class="create-actions">
        <button type="submit" :disabled="!draftId.trim()">生成</button>
        <button type="button" @click="creating = false">取消</button>
      </div>
    </form>
    <input ref="fileRef" type="file" accept="image/*" hidden @change="onFile" />
    <p class="hint">
      拖拽组件到画布，或点击加到画布中心；双击文字就地改写；拖动元素移动，右下角手柄缩放；
      快捷键与工具栏等价（见顶部「⌨ 快捷键」）。
    </p>
  </aside>
</template>
