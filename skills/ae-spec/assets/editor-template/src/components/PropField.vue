<script setup>
/**
 * propSchema 的递归字段编辑器。
 *
 * 标量沿用原生控件；list / object / tree 渲染成结构化表单，
 * 让菜单、页签、表格列这类数据在右侧面板里按行编辑，而不是改一大段 JSON。
 * JSON 类型只作兜底，保留草稿与非法标红。
 */
import { computed, ref, watch } from 'vue'
import { defaultForSchema, getByPath } from '../model.js'

const props = defineProps({
  schema: { type: Object, required: true },
  value: { default: undefined },
  path: { type: String, default: '' },
  depth: { type: Number, default: 0 },
  pages: { type: Array, default: () => [] },
})

const emit = defineEmits(['change'])

const type = computed(() => props.schema?.type || 'text')
const label = computed(() => props.schema?.label || props.schema?.key || '')
const objectValue = computed(() => (props.value && typeof props.value === 'object' && !Array.isArray(props.value) ? props.value : {}))
const listValue = computed(() => (Array.isArray(props.value) ? props.value : []))
const childrenKey = computed(() => props.schema?.childrenKey || 'children')

/** 子字段路径：当前路径 + 相对键（支持数组索引） */
function childPath(key) {
  const base = props.path || ''
  const rel = key == null ? '' : String(key)
  if (!rel) return base
  return base ? `${base}.${rel}` : rel
}

function emitChange(path, value) {
  emit('change', path, value)
}

/* ---------------- 列表 ---------------- */

function addItem() {
  emitChange(props.path, [...listValue.value, defaultForSchema(props.schema?.item)])
}

function removeItem(index) {
  emitChange(props.path, listValue.value.filter((_, i) => i !== index))
}

function moveItem(index, delta) {
  const next = [...listValue.value]
  const to = index + delta
  if (to < 0 || to >= next.length) return
  const [item] = next.splice(index, 1)
  next.splice(to, 0, item)
  emitChange(props.path, next)
}

/* ---------------- 树 ---------------- */

function treeChildren(node) {
  return node && Array.isArray(node[childrenKey.value]) ? node[childrenKey.value] : []
}

function addTreeNode() {
  emitChange(props.path, [...listValue.value, defaultForSchema({ type: 'object', fields: props.schema?.nodeFields || [] })])
}

function removeTreeNode(index) {
  emitChange(props.path, listValue.value.filter((_, i) => i !== index))
}

function addTreeChild(index) {
  const node = listValue.value[index] || {}
  const child = defaultForSchema({ type: 'object', fields: props.schema?.nodeFields || [] })
  const next = listValue.value.map((item, i) => (i === index ? { ...node, [childrenKey.value]: [...treeChildren(node), child] } : item))
  emitChange(props.path, next)
}

/* ---------------- JSON 兜底 ---------------- */

const jsonDraft = ref(null)
const jsonError = ref(false)

watch(
  () => [props.path, props.value],
  () => {
    jsonDraft.value = null
    jsonError.value = false
  },
)

function jsonText() {
  if (jsonDraft.value != null) return jsonDraft.value
  return JSON.stringify(props.value == null ? {} : props.value, null, 2)
}

function onJsonInput(text) {
  jsonDraft.value = text
  try {
    JSON.parse(text)
    jsonError.value = false
  } catch {
    jsonError.value = true
  }
}

function onJsonBlur() {
  if (jsonDraft.value == null) return
  try {
    emitChange(props.path, JSON.parse(jsonDraft.value))
    jsonDraft.value = null
  } catch {
    /* 非法 JSON：保留草稿继续标红 */
  }
}

/** 标量输入：数字只写有限值，清空表示回到条目默认值（写 undefined，保存时省略键） */
function onScalarInput(event) {
  const raw = event.target.value
  if (type.value === 'number') {
    if (raw === '') {
      emitChange(props.path, undefined)
      return
    }
    const value = Number(raw)
    if (!Number.isFinite(value)) return
    emitChange(props.path, value)
    return
  }
  emitChange(props.path, raw)
}
</script>

<template>
  <label v-if="type === 'boolean'">
    {{ label }}
    <input type="checkbox" :checked="Boolean(value)" @change="emitChange(path, $event.target.checked)" />
  </label>

  <label v-else-if="type === 'select'">
    {{ label }}
    <select :value="value == null ? '' : String(value)" @change="emitChange(path, $event.target.value)">
      <option v-for="opt in schema.options || []" :key="opt" :value="opt">{{ opt }}</option>
    </select>
  </label>

  <label v-else-if="type === 'page'">
    {{ label }}
    <select :value="value == null ? '' : String(value)" @change="emitChange(path, $event.target.value)">
      <option value="">（不跳转）</option>
      <option v-for="p in pages" :key="p.id" :value="p.id">{{ p.name || p.id }}</option>
    </select>
  </label>

  <label v-else-if="type === 'json'">
    {{ label }}
    <textarea
      :class="{ invalid: jsonError }"
      rows="5"
      :value="jsonText()"
      @input="onJsonInput($event.target.value)"
      @blur="onJsonBlur"
    />
  </label>

  <div v-else-if="type === 'object'" class="pf-group">
    <div class="pf-head">{{ label }}</div>
    <div class="pf-object">
      <PropField
        v-for="field in schema.fields || []"
        :key="field.key"
        :schema="field"
        :value="getByPath(objectValue, field.key)"
        :path="childPath(field.key)"
        :depth="depth + 1"
        :pages="pages"
        @change="(p, v) => emitChange(p, v)"
      />
    </div>
  </div>

  <div v-else-if="type === 'list'" class="pf-group">
    <div class="pf-head">{{ label }}</div>
    <div v-for="(item, index) in listValue" :key="index" class="pf-row">
      <div class="pf-row-main">
        <PropField
          :schema="schema.item || { type: 'text' }"
          :value="item"
          :path="childPath(index)"
          :depth="depth + 1"
        :pages="pages"
          @change="(p, v) => emitChange(p, v)"
        />
      </div>
      <div class="pf-tools">
        <button type="button" :disabled="index === 0" title="上移" @click="moveItem(index, -1)">↑</button>
        <button type="button" :disabled="index === listValue.length - 1" title="下移" @click="moveItem(index, 1)">↓</button>
        <button type="button" class="danger" title="删除" @click="removeItem(index)">✕</button>
      </div>
    </div>
    <button type="button" class="pf-add" @click="addItem">{{ schema.addLabel || '＋ 添加一项' }}</button>
  </div>

  <div v-else-if="type === 'tree'" class="pf-group">
    <div class="pf-head">{{ label }}</div>
    <div v-for="(node, index) in listValue" :key="index" class="pf-tree-node">
      <div class="pf-row">
        <div class="pf-row-main pf-object">
          <PropField
            v-for="field in schema.nodeFields || []"
            :key="field.key"
            :schema="field"
            :value="getByPath(node || {}, field.key)"
            :path="childPath(index + '.' + field.key)"
            :depth="depth + 1"
        :pages="pages"
            @change="(p, v) => emitChange(p, v)"
          />
        </div>
        <div class="pf-tools">
          <button type="button" title="添加子级" @click="addTreeChild(index)">＋子级</button>
          <button type="button" class="danger" title="删除" @click="removeTreeNode(index)">✕</button>
        </div>
      </div>
      <div v-if="treeChildren(node).length" class="pf-children">
        <PropField
          :schema="{ type: 'tree', label: '子级', nodeFields: schema.nodeFields, childrenKey, addLabel: schema.addLabel }"
          :value="treeChildren(node)"
          :path="childPath(index + '.' + childrenKey)"
          :depth="depth + 1"
        :pages="pages"
          @change="(p, v) => emitChange(p, v)"
        />
      </div>
    </div>
    <button type="button" class="pf-add" @click="addTreeNode">{{ schema.addLabel || '＋ 添加节点' }}</button>
  </div>

  <label v-else>
    {{ label }}
    <input
      :type="type === 'number' ? 'number' : type === 'color' ? 'color' : 'text'"
      :value="value == null ? '' : String(value)"
      @input="onScalarInput"
    />
  </label>
</template>
