<script setup>
/**
 * 顶部工具栏：两行布局。
 *   第一行：品牌 + 视图切换 + 页面页签（仅原型视图）+ 状态；
 *   第二行：按视图分流的操作。
 *
 * 文档视图只保留「撤销 / 重做 / 保存 / 导出 / 快捷键」；页面页签、呈现、底色、分辨率、画布操作
 * 只对原型视图有意义，切到文档视图时隐藏，避免点了没有对应对象的无效按钮。
 */
import { computed } from 'vue'
import { PAGE_BACKGROUNDS, PAGE_PRESENTS, PAGE_PRESETS, presetOf } from '../constants.js'
import { ACTIONS, shortcutLabel } from '../shortcuts.js'

const props = defineProps({
  pages: { type: Array, default: () => [] },
  page: { type: Object, default: null },
  zoom: { type: Number, default: 1 },
  status: { type: String, default: '' },
  dirty: { type: Boolean, default: false },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
  hasSelection: { type: Boolean, default: false },
  selectionCount: { type: Number, default: 0 },
  canGroup: { type: Boolean, default: false },
  canUngroup: { type: Boolean, default: false },
  view: { type: String, default: 'prototype' },
  platform: { type: String, default: '' },
  connectMode: { type: Boolean, default: false },
})

const emit = defineEmits([
  'select-page', 'rename-page', 'remove-page', 'add-page',
  'present-change', 'bg-change', 'resolution-change', 'size-change',
  'zoom-in', 'zoom-out', 'fit', 'zoom-set',
  'undo', 'redo', 'group', 'ungroup', 'copy-page', 'paste-page', 'copy', 'cut', 'paste',
  'toggle-help', 'save', 'view-change',
  'preview', 'export-bundle', 'export-prototype', 'export-png', 'export-svg',
])

const isPrototype = computed(() => props.view === 'prototype')
const preset = computed(() => presetOf(props.page))

const bgKey = computed(() => {
  const value = props.page?.bg
  if (!value) return 'light'
  return PAGE_BACKGROUNDS[value] ? value : '__custom'
})

const customColor = computed(() => (/^#[0-9a-fA-F]{6}$/.test(props.page?.bg || '') ? props.page.bg : '#ffffff'))

const zoomText = computed(() => `${Math.round(props.zoom * 100)}%`)

/** 常用缩放档位：点百分比在原地循环切换 */
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2]

function nextZoom() {
  const current = Math.round(props.zoom * 100) / 100
  const next = ZOOM_STEPS.find((step) => step > current + 0.001)
  emit('zoom-set', next == null ? ZOOM_STEPS[0] : next)
}

const undoLabel = computed(() => `撤销（${shortcutLabel(ACTIONS.UNDO, props.platform)}）`)
const redoLabel = computed(() => `重做（${shortcutLabel(ACTIONS.REDO, props.platform)}）`)
</script>

<template>
  <header class="topbar">
    <div class="topbar-main">
      <strong class="brand">需求规格 · 实时设计画布</strong>
      <span class="sep" />

      <div class="view-switch" role="tablist" aria-label="视图">
        <button :class="['view-btn', { active: view === 'prototype' }]" @click="emit('view-change', 'prototype')">原型</button>
        <button :class="['view-btn', { active: view === 'document' }]" @click="emit('view-change', 'document')">文档</button>
      </div>

      <template v-if="isPrototype">
        <span class="sep" />
        <div class="pages" title="页面页签（可横向滚动）">
          <span v-for="p in pages" :key="p.id" :class="['page-tab', { active: p.id === page?.id, 'connect-target': connectMode }]">
            <button
              class="page-name"
              :title="connectMode ? '点击把它设为跳转目标' : '单击切换，双击重命名'"
              @click="emit('select-page', p.id)"
              @dblclick="emit('rename-page', p.id)"
            >
              {{ p.name || p.id }}
            </button>
            <button class="page-del" title="删除页面" @click="emit('remove-page', p.id)">×</button>
          </span>
          <button class="page-add" title="新增页面" @click="emit('add-page')">＋ 页面</button>
        </div>
      </template>

      <span class="status">
        <em v-if="isPrototype && selectionCount" class="selection-count">已选 {{ selectionCount }}</em>
        {{ status }}<em v-if="dirty" class="dirty">•</em>
      </span>
    </div>

    <div class="topbar-tools">
      <div class="btn-group" role="group" aria-label="撤销与重做">
        <button :disabled="!canUndo" :title="undoLabel" @click="emit('undo')">↶ 撤销</button>
        <button :disabled="!canRedo" :title="redoLabel" @click="emit('redo')">↷ 重做</button>
      </div>

      <template v-if="isPrototype">
        <div class="btn-group" role="group" aria-label="组合">
          <button
            :disabled="!canGroup"
            :title="`组合选中元素（${shortcutLabel(ACTIONS.GROUP, platform)}）`"
            @click="emit('group')"
          >
            组合
          </button>
          <button
            :disabled="!canUngroup"
            :title="`取消组合（${shortcutLabel(ACTIONS.UNGROUP, platform)}）`"
            @click="emit('ungroup')"
          >
            取消组合
          </button>
        </div>

        <div class="btn-group" role="group" aria-label="复制与粘贴">
          <button
            :disabled="!hasSelection"
            :title="`复制选中元素（${shortcutLabel(ACTIONS.COPY, platform)}）`"
            @click="emit('copy')"
          >
            复制
          </button>
          <button
            :disabled="!hasSelection"
            :title="`剪切选中元素（${shortcutLabel(ACTIONS.CUT, platform)}）`"
            @click="emit('cut')"
          >
            剪切
          </button>
          <button :title="`粘贴（${shortcutLabel(ACTIONS.PASTE, platform)}）`" @click="emit('paste')">粘贴</button>
        </div>

        <div class="btn-group" role="group" aria-label="整页复制">
          <button :title="`复制整个页面（${shortcutLabel(ACTIONS.COPY_PAGE, platform)}）`" @click="emit('copy-page')">
            复制页面
          </button>
          <button :title="`把复制的页面粘贴为新页（${shortcutLabel(ACTIONS.PASTE_PAGE, platform)}）`" @click="emit('paste-page')">
            粘贴页面
          </button>
        </div>

        <select
          :value="page?.present || 'page'"
          title="页面呈现：整页切换，或叠加为弹窗 / 左侧抽屉 / 右侧抽屉"
          @change="emit('present-change', $event.target.value)"
        >
          <option v-for="(label, key) in PAGE_PRESENTS" :key="key" :value="key">{{ label }}</option>
        </select>

        <select
          :value="bgKey"
          title="页面底色：组件会按底色自动适配深/浅配色"
          @change="$event.target.value !== '__custom' && emit('bg-change', $event.target.value)"
        >
          <option v-for="(presetValue, key) in PAGE_BACKGROUNDS" :key="key" :value="key">
            {{ presetValue.label }}
          </option>
          <option v-if="bgKey === '__custom'" value="__custom" disabled>自定义 {{ page?.bg }}</option>
        </select>

        <input
          class="color-pick"
          type="color"
          :value="customColor"
          title="自定义底色"
          @input="emit('bg-change', $event.target.value)"
        />

        <select
          :value="preset"
          title="页面分辨率预设"
          @change="emit('resolution-change', $event.target.value)"
        >
          <option v-if="!preset" value="" disabled>自定义 {{ page ? `${page.width}×${page.height}` : '' }}</option>
          <option v-for="(value, key) in PAGE_PRESETS" :key="key" :value="key">
            {{ value.label }}
          </option>
        </select>

        <span class="page-size" title="页面分辨率（宽 × 高，可自定义）">
          <input
            type="number"
            min="120"
            step="1"
            aria-label="页面宽度"
            :value="page ? page.width : 1440"
            @change="emit('size-change', { width: Number($event.target.value) })"
          />
          <span class="page-size-x">×</span>
          <input
            type="number"
            min="120"
            step="1"
            aria-label="页面高度"
            :value="page ? page.height : 900"
            @change="emit('size-change', { height: Number($event.target.value) })"
          />
        </span>

        <button title="缩小" @click="emit('zoom-out')">−</button>
        <button title="点一下循环切换缩放档位" @click="nextZoom">{{ zoomText }}</button>
        <button title="放大" @click="emit('zoom-in')">＋</button>
        <button title="适应窗口" @click="emit('fit')">适应</button>
      </template>

      <button title="查看全部快捷键" @click="emit('toggle-help')">⌨ 快捷键</button>
      <button title="立即保存到 docs/ 与 spec.json（平时会自动保存）" @click="emit('save')">保存</button>
      <button title="用当前内容生成导出页并直接交互预览（不写产物）" @click="emit('preview')">预览导出</button>
      <button class="primary" title="构建自包含只读页面并打包为 zip（双击 spec.html 即可离线查看）" @click="emit('export-bundle')">
        导出交付包
      </button>
      <template v-if="isPrototype">
        <button title="导出可双击打开、可二次开发的多页面 HTML 原型工程（zip）" @click="emit('export-prototype')">
          导出原型工程
        </button>
        <button @click="emit('export-png')">导出 PNG</button>
        <button @click="emit('export-svg')">导出 SVG</button>
      </template>
    </div>
  </header>
</template>
