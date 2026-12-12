<script setup>
/**
 * 流程面板：把原型里的跳转关系画成一张可点的清单（Figma 的 Prototype flow 视图）。
 *
 * 数据全部来自模型：元素的 link 与热区的 link，不执行目录渲染。
 * 点来源跳回对应页面并选中元素，点目标直接打开目标页。
 */
import { computed } from 'vue'

const props = defineProps({
  pages: { type: Array, default: () => [] },
  currentPageId: { type: String, default: '' },
})

const emit = defineEmits(['select', 'open'])

function elementLabel(el) {
  if (!el) return '元素'
  if (el.name) return el.name
  if (el.kind === 'image') return el.alt || '图片'
  return el.catalogId || el.id
}

/** 全部页面连接：元素整块 link + 每个热区的 link */
const connections = computed(() => {
  const list = []
  for (const page of props.pages || []) {
    for (const el of page.elements || []) {
      if (!el || el.hidden) continue
      const push = (link, label, kind) => {
        if (!link || link.type !== 'page' || !link.pageId) return
        list.push({
          fromPage: page.id,
          elementId: el.id,
          label,
          kind,
          toPage: link.pageId,
          transition: link.transition || '',
        })
      }
      push(el.link, elementLabel(el), '元素')
      for (const hotspot of el.hotspots || []) {
        if (!hotspot) continue
        push(hotspot.link, `${elementLabel(el)} · ${hotspot.label || '热区'}`, '热区')
      }
    }
  }
  return list
})

const pageName = computed(() => {
  const map = new Map()
  for (const page of props.pages || []) map.set(page.id, page.name || page.id)
  return map
})

/** 每个页面出站 / 入站统计 */
const stats = computed(() => {
  const map = new Map()
  for (const page of props.pages || []) map.set(page.id, { out: 0, in: 0 })
  for (const item of connections.value) {
    const from = map.get(item.fromPage)
    const to = map.get(item.toPage)
    if (from) from.out += 1
    if (to) to.in += 1
  }
  return map
})

const groups = computed(() => (props.pages || []).map((page) => ({
  page,
  items: connections.value.filter((item) => item.fromPage === page.id),
})))

const total = computed(() => connections.value.length)
const covered = computed(() => groups.value.filter((group) => group.items.length).length)
</script>

<template>
  <section class="flow">
    <div class="flow-head">
      原型流程
      <span class="flow-stat">{{ covered }}/{{ pages.length }} 页有跳转 · {{ total }} 条连线</span>
    </div>
    <p class="flow-hint">点来源选中元素，点目标直接打开页面。只有配置了「跳转到页面」的元素与热区才会出现在这里。</p>
    <div class="flow-list">
      <article
        v-for="group in groups"
        :key="group.page.id"
        :class="['flow-page', { active: group.page.id === currentPageId }]"
      >
        <header class="flow-page-head">
          <button class="flow-page-name" @click="emit('open', group.page.id)">{{ group.page.name || group.page.id }}</button>
          <span class="flow-page-meta">出 {{ stats.get(group.page.id)?.out || 0 }} · 入 {{ stats.get(group.page.id)?.in || 0 }}</span>
        </header>
        <ul v-if="group.items.length" class="flow-links">
          <li v-for="(item, index) in group.items" :key="index" class="flow-link">
            <button class="flow-source" :title="`选中 ${item.elementId}`" @click="emit('select', item.fromPage, item.elementId)">
              <span class="flow-kind">{{ item.kind }}</span>{{ item.label }}
            </button>
            <span class="flow-arrow">→</span>
            <button class="flow-target" @click="emit('open', item.toPage)">
              {{ pageName.get(item.toPage) || `缺失页面 ${item.toPage}` }}
            </button>
            <span v-if="item.transition" class="flow-transition">{{ item.transition }}</span>
          </li>
        </ul>
        <p v-else class="flow-empty">没有出站跳转</p>
      </article>
    </div>
  </section>
</template>
