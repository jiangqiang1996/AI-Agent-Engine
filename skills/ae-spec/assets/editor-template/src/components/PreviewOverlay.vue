<script setup>
/**
 * 导出预览浮层：iframe 里就是交付的只读页（同源渲染），
 * 原型内的跳转 / 弹窗 / 抽屉 / 返回 / 全屏都能直接点。
 *
 * 「显示可点区域」把可交互节点描边：Figma 的 hotspot hints，
 * 用来快速确认哪些按钮真的有响应。
 */
import { ref } from 'vue'

defineProps({
  html: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

const emit = defineEmits(['close', 'refresh', 'export'])

const frame = ref(null)
const hints = ref(false)

const HINT_CSS = [
  '[data-ctrl],[data-goto],[data-link],.hotspot,.ui-ctrl{outline:2px dashed rgba(244,63,94,.85)!important;outline-offset:1px!important}',
  '.hotspot{background:rgba(244,63,94,.12)!important}',
].join('\n')

/** 往同源 iframe 里注入 / 移除提示样式 */
function applyHints() {
  const doc = frame.value && frame.value.contentDocument
  if (!doc) return
  const existing = doc.getElementById('spec-hint-style')
  if (!hints.value) {
    if (existing) existing.remove()
    return
  }
  if (existing) return
  const style = doc.createElement('style')
  style.id = 'spec-hint-style'
  style.textContent = HINT_CSS
  ;(doc.head || doc.documentElement).appendChild(style)
}

function toggleHints() {
  hints.value = !hints.value
  applyHints()
}
</script>

<template>
  <div class="preview-overlay" role="dialog" aria-modal="true" aria-label="导出预览">
    <header class="preview-head">
      <strong class="preview-title">导出预览</strong>
      <span class="preview-hint">与交付的 spec.html 同源渲染；原型内按钮可直接交互，编辑后点「刷新」更新。</span>
      <span v-if="error" class="preview-error">生成失败：{{ error }}</span>
      <span v-else-if="loading" class="preview-loading">正在生成…</span>
      <button :class="{ active: hints }" title="给可点击的控件 / 热区描边" @click="toggleHints">显示可点区域</button>
      <button :disabled="loading" @click="emit('refresh')">刷新</button>
      <button
        class="primary"
        title="把交付包（spec.html + spec.json + docs + assets + catalog）打成 zip 下载"
        @click="emit('export')"
      >
        导出 zip
      </button>
      <button @click="emit('close')">关闭预览</button>
    </header>
    <div class="preview-body">
      <iframe
        v-if="html"
        ref="frame"
        class="preview-frame"
        :srcdoc="html"
        title="导出页预览"
        allow="fullscreen"
        allowfullscreen
        @load="applyHints"
      />
      <div v-else class="preview-empty">
        {{ error ? '生成失败，可关闭预览后检查规格。' : '正在生成导出预览…' }}
      </div>
    </div>
  </div>
</template>
