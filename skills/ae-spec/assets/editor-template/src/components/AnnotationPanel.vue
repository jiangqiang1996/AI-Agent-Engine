<script setup>
/**
 * 批注面板：查看 / 新建 / 编辑 / 回复 / 删除。
 *
 * 两处复用：
 *   - 原型视图：scope=prototype，锚定当前选中元素或页面；
 *   - 文档视图：scope=document，锚定当前章节。
 *
 * 批注只记录 `targetId`：作用域由「锚点是什么」派生，不再手填 scope / 关联页面。
 */
import { computed, ref, watch } from 'vue'

const props = defineProps({
  items: { type: Array, default: () => [] },
  anchor: { type: Object, default: null },
  anchorLabel: { type: String, default: '' },
  scope: { type: String, default: 'prototype' },
})

const emit = defineEmits(['add', 'update', 'remove', 'reply'])

const onlyCurrent = ref(false)
const replyDrafts = ref({})
const draft = ref({ category: 'issue', severity: 'minor', text: '' })

const documentScope = computed(() => props.scope === 'document')
const visible = computed(() => {
  if (!onlyCurrent.value || !props.anchor) return props.items
  return props.items.filter((item) => item.targetId === props.anchor.id)
})
const canAdd = computed(() => Boolean(props.anchor && props.anchor.id))

watch(
  () => props.anchor && props.anchor.id,
  () => {
    onlyCurrent.value = false
  },
)

function add() {
  if (!canAdd.value) return
  const text = draft.value.text.trim()
  if (!text) return
  emit('add', {
    targetId: props.anchor.id,
    category: draft.value.category,
    severity: draft.value.severity,
    text,
  })
  draft.value = { category: draft.value.category, severity: draft.value.severity, text: '' }
}

function reply(annotation) {
  const text = String(replyDrafts.value[annotation.id] || '').trim()
  if (!text) return
  emit('reply', annotation.id, text)
  replyDrafts.value = { ...replyDrafts.value, [annotation.id]: '' }
}

/** 畸形回复不能让面板崩溃：只展示对象条目 */
function repliesOf(item) {
  return Array.isArray(item && item.replies)
    ? item.replies.filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
    : []
}
</script>

<template>
  <section class="anno-panel">
    <header class="anno-head">
      {{ documentScope ? '文档批注' : '批注' }}<span class="count">{{ items.length }}</span>
      <label class="anno-filter" title="只看锚定当前选中对象的批注">
        <input v-model="onlyCurrent" type="checkbox" :disabled="!anchor" />
        仅当前
      </label>
    </header>

    <div class="anno-anchor">
      <template v-if="anchor">
        锚点：<strong>{{ anchorLabel || anchor.id }}</strong>
      </template>
      <template v-else>
        {{ documentScope ? '先选择一个章节，再新建文档批注。' : '先在画布或文档里选中一个元素 / 区块，再新建批注。' }}
      </template>
    </div>

    <div class="anno-create">
      <div class="anno-create-row">
        <select v-model="draft.category" title="分类">
          <option value="issue">问题</option>
          <option value="suggestion">建议</option>
          <option value="confirm">待确认</option>
          <option value="todo">待办</option>
        </select>
        <select v-model="draft.severity" title="严重度">
          <option value="blocker">blocker</option>
          <option value="major">major</option>
          <option value="minor">minor</option>
        </select>
      </div>
      <textarea v-model="draft.text" rows="2" placeholder="写一条批注…" :disabled="!canAdd" />
      <button :disabled="!canAdd || !draft.text.trim()" @click="add">＋ 新建批注</button>
    </div>

    <div class="anno-list">
      <article v-for="item in visible" :key="item.id" :class="['anno-card', 'anno-' + item.severity]">
        <header class="anno-card-head">
          <span class="anno-anchor-label" :title="item.targetId">{{ item.targetLabel || item.targetId }}</span>
          <button class="anno-del" title="删除批注" @click="emit('remove', item.id)">✕</button>
        </header>

        <div class="anno-card-meta">
          <select :value="item.category" @change="emit('update', item.id, { category: $event.target.value })">
            <option value="issue">问题</option>
            <option value="suggestion">建议</option>
            <option value="confirm">待确认</option>
            <option value="todo">待办</option>
          </select>
          <select :value="item.severity" @change="emit('update', item.id, { severity: $event.target.value })">
            <option value="blocker">blocker</option>
            <option value="major">major</option>
            <option value="minor">minor</option>
          </select>
          <select :value="item.status" @change="emit('update', item.id, { status: $event.target.value })">
            <option value="open">未处理</option>
            <option value="resolved">已处理</option>
            <option value="wontfix">不处理</option>
          </select>
        </div>

        <textarea
          class="anno-text"
          rows="3"
          :value="item.text"
          @input="emit('update', item.id, { text: $event.target.value })"
        />

        <ul v-if="repliesOf(item).length" class="anno-replies">
          <li v-for="(r, index) in repliesOf(item)" :key="r.id || index">
            <span class="anno-reply-meta">{{ r.author || '匿名' }} · {{ (r.createdAt || '').slice(0, 16).replace('T', ' ') }}</span>
            {{ r.text }}
          </li>
        </ul>

        <div class="anno-reply-row">
          <input
            :value="replyDrafts[item.id] || ''"
            placeholder="回复…"
            @input="replyDrafts = { ...replyDrafts, [item.id]: $event.target.value }"
            @keydown.enter.prevent="reply(item)"
          />
          <button :disabled="!(replyDrafts[item.id] || '').trim()" @click="reply(item)">回复</button>
        </div>
      </article>

      <p v-if="!visible.length" class="anno-empty">
        {{ onlyCurrent ? '当前锚点还没有批注。' : (documentScope ? '还没有文档批注。选中章节后在下面写第一条。' : '还没有批注。选中对象后在下面写第一条。') }}
      </p>
    </div>
  </section>
</template>
