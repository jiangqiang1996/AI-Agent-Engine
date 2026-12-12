<script setup>
/**
 * 需求文档编辑：左侧章节大纲，右侧 Markdown 正文（编辑 / 预览 / 分栏）。
 *
 * 文档是完整的文本：章节独立存在，`pageIds` 只是可选的「对应原型」关系。
 * 文档批注不在这个组件里编辑，但大纲会显示每个章节的批注数量。
 */
import { computed, nextTick, ref, watch } from 'vue'
import { DOC_SNIPPETS, detectVisualTerms, insertSnippet, markdownWordCount, sectionTitleOf } from '../document.js'
import { renderMarkdown } from '../markdown.js'
import { assetUrl } from '../catalog.js'

const props = defineProps({
  sections: { type: Array, default: () => [] },
  pages: { type: Array, default: () => [] },
  selectedSectionId: { type: String, default: '' },
  docAnnotations: { type: Array, default: () => [] },
  annotationsOpen: { type: Boolean, default: false },
})

const emit = defineEmits([
  'select-section', 'rename-section', 'add-section', 'remove-section',
  'link-page', 'unlink-page', 'open-page', 'update-markdown', 'toggle-annotations',
])

const mode = ref('split')
const snippetId = ref(DOC_SNIPPETS[0].id)
const linkPageId = ref('')
const textareaRef = ref(null)
const previewRef = ref(null)
/** 分栏同步：记录程序化滚动到的位置，回声中忽略，避免两栏互相触发 */
let syncedScroll = null

const safeSections = computed(() => (Array.isArray(props.sections) ? props.sections : [])
  .filter((section) => section && typeof section === 'object' && !Array.isArray(section)))

const currentSection = computed(
  () => safeSections.value.find((section) => section.id === props.selectedSectionId) || safeSections.value[0] || null,
)

const markdown = computed(() => (currentSection.value ? String(currentSection.value.markdown || '') : ''))
const words = computed(() => markdownWordCount(markdown.value))

const annotationCounts = computed(() => {
  const counts = new Map()
  for (const annotation of props.docAnnotations) {
    if (!annotation || !annotation.targetId) continue
    counts.set(annotation.targetId, (counts.get(annotation.targetId) || 0) + 1)
  }
  return counts
})

const linkedPages = computed(() => {
  const ids = currentSection.value && Array.isArray(currentSection.value.pageIds) ? currentSection.value.pageIds : []
  return props.pages.filter((page) => ids.includes(page.id))
})

/** 已关联原型页的章节若重复描写布局 / 样式，提示交给原型 */
const visualHits = computed(() =>
  linkedPages.value.length ? detectVisualTerms(markdown.value) : [],
)

const linkablePages = computed(() => {
  const linked = new Set(linkedPages.value.map((page) => page.id))
  return props.pages.filter((page) => !linked.has(page.id))
})

const previewHtml = computed(() =>
  renderMarkdown(markdown.value, {
    resolveImage: (src) => {
      // 与编辑器加载图片的规则一致：data URL 直接用，工作区素材走本地 API，其它地址不渲染
      if (/^data:/i.test(src)) return src
      return assetUrl(src)
    },
  }),
)

function updateMarkdown(value) {
  if (!currentSection.value) return
  emit('update-markdown', currentSection.value.id, value)
}

function onInput(event) {
  updateMarkdown(event.target.value)
}

function insert() {
  const snippet = DOC_SNIPPETS.find((item) => item.id === snippetId.value)
  if (!snippet || !currentSection.value) return
  const caret = textareaRef.value ? textareaRef.value.selectionStart : markdown.value.length
  const result = insertSnippet(markdown.value, snippet.text, caret)
  updateMarkdown(result.text)
  nextTick(() => {
    const textarea = textareaRef.value
    if (!textarea) return
    textarea.focus()
    textarea.setSelectionRange(result.caret, result.caret)
  })
}

function addLink() {
  if (!currentSection.value || !linkPageId.value) return
  emit('link-page', currentSection.value.id, linkPageId.value)
  linkPageId.value = ''
}

/**
 * 分栏模式下两栏按滚动比例双向同步：编辑区与预览区高度不同，
 * 用「已滚动比例」而非绝对像素对齐，长文档也能保持同一位置。
 */
function syncScroll(source, target) {
  if (mode.value !== 'split' || !source || !target) return
  // 目标位置是自己刚滚过去的，这次 scroll 是回声，不反向同步
  if (syncedScroll && syncedScroll.el === source && Math.abs(source.scrollTop - syncedScroll.top) <= 1) {
    syncedScroll = null
    return
  }
  const sourceMax = source.scrollHeight - source.clientHeight
  const targetMax = target.scrollHeight - target.clientHeight
  if (sourceMax <= 0 || targetMax <= 0) return
  const next = Math.round((source.scrollTop / sourceMax) * targetMax)
  if (Math.abs(target.scrollTop - next) <= 1) return
  syncedScroll = { el: target, top: next }
  target.scrollTop = next
}

function syncFromMarkdown() {
  syncScroll(textareaRef.value, previewRef.value)
}

function syncFromPreview() {
  syncScroll(previewRef.value, textareaRef.value)
}

// 切回分栏时把预览对齐到编辑区当前位置
watch(mode, async (value) => {
  if (value !== 'split') return
  await nextTick()
  syncFromMarkdown()
})
</script>

<template>
  <section class="doc-panel">
    <aside class="doc-outline">
      <div class="doc-outline-head">
        文档章节<span class="count">{{ safeSections.length }}</span>
        <button title="新增章节" @click="emit('add-section')">＋</button>
      </div>
      <div class="doc-sections">
        <button
          v-for="section in safeSections"
          :key="section.id"
          :class="['doc-section-row', { active: currentSection && currentSection.id === section.id }]"
          @click="emit('select-section', section.id)"
        >
          <span class="doc-section-name">{{ sectionTitleOf(section) }}</span>
          <span v-if="annotationCounts.get(section.id)" class="doc-anno-count" title="该章节的文档批注数">
            ◆{{ annotationCounts.get(section.id) }}
          </span>
          <span class="doc-section-count">{{ markdownWordCount(section.markdown) }} 字</span>
        </button>
        <p v-if="!safeSections.length" class="doc-empty">还没有章节，点上方「＋」新增。</p>
      </div>
    </aside>

    <div v-if="currentSection" class="doc-editor">
      <header class="doc-editor-head">
        <input
          class="doc-section-title"
          type="text"
          :value="currentSection.title"
          placeholder="章节标题"
          @input="emit('rename-section', currentSection.id, $event.target.value)"
        />
        <span class="doc-section-meta">{{ words }} 字</span>
        <div class="doc-mode" role="tablist" aria-label="编辑模式">
          <button :class="{ active: mode === 'edit' }" @click="mode = 'edit'">编辑</button>
          <button :class="{ active: mode === 'split' }" @click="mode = 'split'">分栏</button>
          <button :class="{ active: mode === 'preview' }" @click="mode = 'preview'">预览</button>
        </div>
        <button
          :class="['doc-anno-toggle', { active: annotationsOpen }]"
          :title="annotationsOpen ? '收起文档批注' : '展开文档批注'"
          @click="emit('toggle-annotations')"
        >
          文档批注{{ docAnnotations.length ? ` ${docAnnotations.length}` : '' }}
        </button>
        <button class="danger" title="删除章节" @click="emit('remove-section', currentSection.id)">删除章节</button>
      </header>

      <!-- 章节与原型页是可选的补充关系；独立需求章节不显示这一栏 -->
      <div v-if="linkedPages.length || linkablePages.length" class="doc-links">
        <span class="doc-links-label">对应原型</span>
        <button
          v-for="page in linkedPages"
          :key="page.id"
          class="doc-page-chip"
          :title="`在原型视图打开「${page.name || page.id}」`"
          @click="emit('open-page', page.id)"
        >
          {{ page.name || page.id }}
          <span class="doc-page-remove" title="取消关联" @click.stop="emit('unlink-page', currentSection.id, page.id)">✕</span>
        </button>
        <span v-if="!linkedPages.length" class="doc-links-empty">可选：关联本章节对应的原型页</span>
        <select v-if="linkablePages.length" v-model="linkPageId" class="doc-link-select">
          <option value="">选择页面…</option>
          <option v-for="page in linkablePages" :key="page.id" :value="page.id">{{ page.name || page.id }}</option>
        </select>
        <button v-if="linkPageId" class="doc-link-add" @click="addLink">关联</button>
      </div>

      <div class="doc-snippet-bar">
        <span>插入</span>
        <select v-model="snippetId" class="doc-snippet-select">
          <option v-for="snippet in DOC_SNIPPETS" :key="snippet.id" :value="snippet.id">{{ snippet.label }}</option>
        </select>
        <button @click="insert">插入到光标</button>
        <span class="doc-snippet-hint">支持标题、列表、表格、代码块、引用、图片与 Mermaid 图；不支持原始 HTML</span>
      </div>
      <p v-if="visualHits.length" class="doc-complement-hint">
        互补提醒：本章节已关联原型页，正文里出现了 {{ visualHits.join('、') }}。布局与样式由原型承载，文档只写意图、规则、数据与验收。
      </p>

      <div :class="['doc-body', `mode-${mode}`]">
        <textarea
          v-if="mode !== 'preview'"
          ref="textareaRef"
          class="doc-markdown"
          :value="markdown"
          spellcheck="false"
          placeholder="用 Markdown 写需求正文，例如：&#10;&#10;## 用户管理&#10;&#10;- 作为管理员，我希望…&#10;- 给定…，当…时，则…"
          @input="onInput"
          @scroll="syncFromMarkdown"
        />
        <article v-if="mode !== 'edit'" ref="previewRef" class="doc-preview md" v-html="previewHtml" @scroll="syncFromPreview" />
      </div>
    </div>
    <div v-else class="doc-empty-panel">先新增一个章节，再开始写需求。</div>
  </section>
</template>