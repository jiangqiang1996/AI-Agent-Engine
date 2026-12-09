<script setup>
/**
 * 右侧属性面板：按目录条目的 propSchema 生成控件，并提供交互、几何、对齐与组合操作。
 *
 * 快捷操作与顶部按钮、右键菜单、键盘快捷键走同一套动作名，各处入口永远等价。
 * 多选时只展示与集合相关的操作（对齐、组合、复制、删除），避免误改单个元素的属性。
 */
import { computed, ref, watch } from 'vue'
import { getByPath } from '../model.js'
import { LINK_TRANSITIONS } from '../constants.js'
import { ACTIONS, shortcutLabel } from '../shortcuts.js'

const props = defineProps({
  element: { type: Object, default: null },
  def: { type: Object, default: null },
  pages: { type: Array, default: () => [] },
  selectedProp: { type: String, default: '' },
  platform: { type: String, default: '' },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
  selectionCount: { type: Number, default: 0 },
  canGroup: { type: Boolean, default: false },
  canUngroup: { type: Boolean, default: false },
  fields: { type: Array, default: () => [] },
})

const emit = defineEmits([
  'prop-change', 'key-change', 'image-change', 'link-change', 'connect-start',
  'hotspot-add', 'hotspot-from-items', 'hotspot-change', 'hotspot-remove',
  'geometry-change', 'delete', 'select-prop', 'distribute',
  'copy', 'cut', 'paste', 'duplicate', 'group', 'ungroup', 'align', 'reorder', 'undo', 'redo',
  'text-style-change', 'text-style-reset',
])

const schema = computed(() => props.def?.propSchema || [])
const propsObj = computed(() => props.element?.props || {})
const isImage = computed(() => props.element?.kind === 'image')
/** 多选时只显示集合级操作 */
const multi = computed(() => props.selectionCount > 1)

/** JSON 文本框草稿：编辑中不回写，失焦才提交，非法 JSON 标红 */
const jsonDrafts = ref({})
const jsonErrors = ref({})

watch(
  () => props.element?.id,
  () => {
    jsonDrafts.value = {}
    jsonErrors.value = {}
  },
)

function jsonText(field) {
  if (jsonDrafts.value[field.key] != null) return jsonDrafts.value[field.key]
  const value = getByPath(propsObj.value, field.key)
  return JSON.stringify(value == null ? {} : value, null, 2)
}

function onJsonInput(field, text) {
  jsonDrafts.value = { ...jsonDrafts.value, [field.key]: text }
  try {
    JSON.parse(text)
    jsonErrors.value = { ...jsonErrors.value, [field.key]: false }
  } catch {
    jsonErrors.value = { ...jsonErrors.value, [field.key]: true }
  }
}

function onJsonBlur(field) {
  const text = jsonDrafts.value[field.key]
  if (text == null) return
  try {
    JSON.parse(text)
  } catch {
    return
  }
  emit('prop-change', field, text)
  const next = { ...jsonDrafts.value }
  delete next[field.key]
  jsonDrafts.value = next
}

/** 就地编辑过的文字可在面板里改内容 */
const editingProp = computed(() => {
  if (!props.selectedProp) return null
  const value = getByPath(propsObj.value, props.selectedProp)
  const has = value != null || Object.prototype.hasOwnProperty.call(propsObj.value, props.selectedProp)
  return has ? { key: props.selectedProp, value } : null
})

/** 当前元素的全部可编辑文字（未点选具体文字时也能逐项改样式） */
const allFields = computed(() => props.fields || [])

/** 当前选中文字的覆盖样式（字号 / 颜色 / 字重） */
const textStyle = computed(() => {
  const key = props.selectedProp
  if (!key || !props.element) return {}
  return (props.element.textStyles && props.element.textStyles[key]) || {}
})

const textColor = computed(() => (/^#[0-9a-fA-F]{6}$/.test(textStyle.value.color || '') ? textStyle.value.color : '#1f2430'))

function setTextStyle(patch) {
  if (!props.selectedProp) return
  emit('text-style-change', props.selectedProp, patch)
}

function resetTextStyle() {
  if (!props.selectedProp) return
  emit('text-style-reset', props.selectedProp)
}

const link = computed(() => props.element?.link || null)
const hotspots = computed(() => props.element?.hotspots || [])

const items = computed(() => (Array.isArray(propsObj.value.items) ? propsObj.value.items : []))
const canAutoHotspots = computed(() => items.value.length > 0)

function setLink(type, pageId, transition) {
  if (!type) return emit('link-change', null)
  if (type === 'page') {
    const link = { type: 'page', pageId: pageId || '' }
    if (transition) link.transition = transition
    return emit('link-change', link)
  }
  emit('link-change', { type })
}

/** 只改转场动画，保留目标页 */
function setTransition(value) {
  if (!link.value || link.value.type !== 'page') return
  const next = { type: 'page', pageId: link.value.pageId }
  if (value) next.transition = value
  emit('link-change', next)
}

const geometry = computed(() => ({
  x: Math.round(Number(props.element?.x) || 0),
  y: Math.round(Number(props.element?.y) || 0),
  w: Math.round(Number(props.element?.w) || 100),
  h: Math.round(Number(props.element?.h) || 60),
}))

/** 快捷操作按钮：顺序即展示顺序 */
const quickActions = computed(() => [
  { action: ACTIONS.COPY, label: '复制', run: () => emit('copy'), disabled: !props.element },
  { action: ACTIONS.PASTE, label: '粘贴', run: () => emit('paste') },
  { action: ACTIONS.DUPLICATE, label: '再复制一份', run: () => emit('duplicate'), disabled: !props.element },
  { action: ACTIONS.CUT, label: '剪切', run: () => emit('cut'), disabled: !props.element },
  { action: ACTIONS.UNDO, label: '撤销', run: () => emit('undo'), disabled: !props.canUndo },
  { action: ACTIONS.REDO, label: '重做', run: () => emit('redo'), disabled: !props.canRedo },
])

const alignActions = [
  { mode: 'left', label: '左对齐' },
  { mode: 'center', label: '水平居中' },
  { mode: 'right', label: '右对齐' },
  { mode: 'top', label: '顶对齐' },
  { mode: 'middle', label: '垂直居中' },
  { mode: 'bottom', label: '底对齐' },
]

const layerActions = [
  { direction: 'front', label: '置顶' },
  { direction: 'forward', label: '上移' },
  { direction: 'backward', label: '下移' },
  { direction: 'back', label: '置底' },
]

function tip(action) {
  return shortcutLabel(action, props.platform)
}
</script>

<template>
  <aside class="props">
    <div v-if="!element" class="hint">
      <p>选中画布元素后可改属性、跳转与交互。</p>
      <p class="hint-keys">
        空白处拖拽 = 框选；Shift + 点击 = 加选；Alt + 拖拽 = 复制；
        <kbd>{{ shortcutLabel(ACTIONS.UNDO, platform) }}</kbd> 撤销、
        <kbd>{{ shortcutLabel(ACTIONS.PASTE, platform) }}</kbd> 粘贴、方向键微调位置。
      </p>
    </div>

    <template v-else>
      <div class="props-title">
        <span v-if="multi">已选中 {{ selectionCount }} 个元素</span>
        <span v-else>属性 · {{ def?.name || (isImage ? '图片' : element.catalogId) }}</span>
      </div>

      <!-- 快捷操作 -->
      <div class="props-section">快捷操作</div>
      <div class="quick-actions">
        <button
          v-for="item in quickActions"
          :key="item.action"
          :disabled="item.disabled"
          :title="tip(item.action)"
          @click="item.run()"
        >
          {{ item.label }}
        </button>
      </div>

      <!-- 组合 -->
      <div class="props-section">组合</div>
      <div class="align-grid">
        <button :disabled="!canGroup" :title="tip(ACTIONS.GROUP)" @click="emit('group')">组合为一体</button>
        <button :disabled="!canUngroup" :title="tip(ACTIONS.UNGROUP)" @click="emit('ungroup')">取消组合</button>
      </div>
      <p class="props-note">
        组合后点击任一成员即选中整组，可整体复制、移动、微调与删除；未组合时只操作单个元素。
      </p>

      <!-- 多选时隐藏单元素编辑，避免误改 -->
      <template v-if="!multi">
        <!-- 文字：先选要改的那一处，再改内容 / 字号 / 颜色 / 字重 -->
        <template v-if="allFields.length">
          <div class="props-section">文字样式 · {{ allFields.length }} 处</div>
          <label>
            选择文字
            <select :value="selectedProp" @change="emit('select-prop', element.id, $event.target.value)">
              <option value="">（先选一处文字）</option>
              <option v-for="field in allFields" :key="field.key" :value="field.key">
                {{ field.text || field.key }} · {{ field.key }}
              </option>
            </select>
          </label>
        </template>

        <template v-if="editingProp">
          <div class="props-section">文字 · {{ editingProp.key }}</div>
          <label>
            文字内容
            <input
              type="text"
              :value="String(editingProp.value)"
              @input="emit('key-change', editingProp.key, $event.target.value)"
            />
          </label>
          <div class="geom">
            <label>
              字号
              <input
                type="number"
                min="6"
                max="300"
                placeholder="默认"
                :value="textStyle.fs ?? ''"
                @input="setTextStyle({ fs: $event.target.value === '' ? null : Number($event.target.value) })"
              />
            </label>
            <label>
              颜色
              <input type="color" :value="textColor" @input="setTextStyle({ color: $event.target.value })" />
            </label>
          </div>
          <div class="geom">
            <label>
              字重
              <select :value="textStyle.weight || ''" @change="setTextStyle({ weight: $event.target.value || null })">
                <option value="">默认</option>
                <option value="normal">常规</option>
                <option value="bold">加粗</option>
                <option value="500">500</option>
                <option value="600">600</option>
              </select>
            </label>
            <label>
              覆盖
              <button type="button" class="text-reset" @click="resetTextStyle">恢复默认</button>
            </label>
          </div>
        </template>

        <!-- 图片专属 -->
        <template v-if="isImage">
          <label>
            替代文字
            <input type="text" :value="element.alt || ''" @input="emit('image-change', { alt: $event.target.value })" />
          </label>
          <label>
            填充
            <select :value="element.fit || 'cover'" @change="emit('image-change', { fit: $event.target.value })">
              <option value="cover">裁剪填满</option>
              <option value="contain">完整显示</option>
            </select>
          </label>
        </template>

        <!-- 目录部件属性 -->
        <template v-else>
          <template v-for="field in schema" :key="field.key">
            <label v-if="field.type === 'boolean'">
              {{ field.label || field.key }}
              <input
                type="checkbox"
                :checked="Boolean(getByPath(propsObj, field.key))"
                @change="emit('prop-change', field, $event.target.checked)"
              />
            </label>

            <label v-else-if="field.type === 'select'">
              {{ field.label || field.key }}
              <select
                :value="getByPath(propsObj, field.key) == null ? '' : String(getByPath(propsObj, field.key))"
                @change="emit('prop-change', field, $event.target.value)"
              >
                <option v-for="opt in field.options || []" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </label>

            <label v-else-if="field.type === 'json'">
              {{ field.label || field.key }}
              <textarea
                :class="{ invalid: jsonErrors[field.key] }"
                rows="5"
                :value="jsonText(field)"
                @input="onJsonInput(field, $event.target.value)"
                @blur="onJsonBlur(field)"
              />
            </label>

            <label v-else>
              {{ field.label || field.key }}
              <input
                :type="field.type === 'number' ? 'number' : field.type === 'color' ? 'color' : 'text'"
                :value="getByPath(propsObj, field.key) == null ? '' : String(getByPath(propsObj, field.key))"
                @input="emit('prop-change', field, $event.target.value)"
              />
            </label>
          </template>
        </template>

        <!-- 交互 -->
        <div class="props-section">交互</div>
        <div class="links">
          <button :class="{ active: !link }" @click="setLink(null)">无</button>
          <button :class="{ active: link?.type === 'back' }" @click="setLink('back')">返回</button>
          <button :class="{ active: link?.type === 'close' }" @click="setLink('close')">关闭弹层</button>
        </div>
        <div class="link-row">
          <select
            :value="link?.type === 'page' ? link.pageId : ''"
            @change="setLink($event.target.value ? 'page' : null, $event.target.value, link?.transition)"
          >
            <option value="">跳转到页面…</option>
            <option v-for="p in pages" :key="p.id" :value="p.id">{{ p.name || p.id }}</option>
          </select>
          <button title="点击后选择目标页面，自动完成连线" @click="emit('connect-start')">⇢ 连线</button>
        </div>
        <label v-if="link?.type === 'page'" class="link-transition">
          转场动画
          <select :value="link.transition || ''" @change="setTransition($event.target.value)">
            <option v-for="(label, key) in LINK_TRANSITIONS" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>

        <!-- 热区 -->
        <div class="props-section">按钮 / 热区交互</div>
        <div class="hotspots">
          <button @click="emit('hotspot-add')">＋ 添加热区</button>
          <button :disabled="!canAutoHotspots" @click="emit('hotspot-from-items')">按 items 自动生成</button>

          <div v-for="(hs, index) in hotspots" :key="hs.id || index" class="hotspot-row">
            <input
              type="text"
              placeholder="按钮名"
              :value="hs.label || ''"
              @input="emit('hotspot-change', index, { label: $event.target.value })"
            />
            <div class="geom">
              <label>X<input type="number" :value="Number(hs.x) || 0" @input="emit('hotspot-change', index, { x: Number($event.target.value) })" /></label>
              <label>Y<input type="number" :value="Number(hs.y) || 0" @input="emit('hotspot-change', index, { y: Number($event.target.value) })" /></label>
              <label>宽<input type="number" :value="Number(hs.w) || 40" @input="emit('hotspot-change', index, { w: Number($event.target.value) })" /></label>
              <label>高<input type="number" :value="Number(hs.h) || 30" @input="emit('hotspot-change', index, { h: Number($event.target.value) })" /></label>
            </div>
            <select
              :value="(hs.link && hs.link.type) || ''"
              @change="emit('hotspot-change', index, { link: $event.target.value ? ($event.target.value === 'page' ? { type: 'page', pageId: '' } : { type: $event.target.value }) : null })"
            >
              <option value="">无</option>
              <option value="back">返回</option>
              <option value="close">关闭弹层</option>
              <option value="page">跳转到页面…</option>
            </select>
            <select
              v-if="hs.link && hs.link.type === 'page'"
              :value="hs.link.pageId || ''"
              @change="emit('hotspot-change', index, { link: { type: 'page', pageId: $event.target.value } })"
            >
              <option value="">选择页面…</option>
              <option v-for="p in pages" :key="p.id" :value="p.id">{{ p.name || p.id }}</option>
            </select>
            <button class="danger" @click="emit('hotspot-remove', index)">✕ 删除</button>
          </div>
        </div>

        <!-- 几何 -->
        <div class="props-section">位置与尺寸</div>
        <div class="geom">
          <label>X<input type="number" :value="geometry.x" @input="emit('geometry-change', { x: Number($event.target.value) })" /></label>
          <label>Y<input type="number" :value="geometry.y" @input="emit('geometry-change', { y: Number($event.target.value) })" /></label>
          <label>宽<input type="number" :value="geometry.w" @input="emit('geometry-change', { w: Number($event.target.value) })" /></label>
          <label>高<input type="number" :value="geometry.h" @input="emit('geometry-change', { h: Number($event.target.value) })" /></label>
        </div>
      </template>

      <div class="props-section">对齐{{ multi ? '到选区' : '到页面' }}</div>
      <div class="align-grid">
        <button v-for="item in alignActions" :key="item.mode" @click="emit('align', item.mode)">{{ item.label }}</button>
      </div>

      <div class="props-section">等距分布</div>
      <div class="align-grid">
        <button :disabled="selectionCount < 3" title="选中 3 个以上元素后可用" @click="emit('distribute', 'x')">水平等距</button>
        <button :disabled="selectionCount < 3" title="选中 3 个以上元素后可用" @click="emit('distribute', 'y')">垂直等距</button>
      </div>

      <template v-if="!multi">
        <div class="props-section">层叠顺序</div>
        <div class="align-grid">
          <button v-for="item in layerActions" :key="item.direction" @click="emit('reorder', item.direction)">{{ item.label }}</button>
        </div>
      </template>

      <button class="danger" @click="emit('delete')">删除选中元素</button>
    </template>
  </aside>
</template>
