import { esc, colorsOf } from './_helpers.js'

/**
 * 加载（Element Plus Loading）：
 * 遮罩 + 环形进度 + 说明文字，用于「数据加载中」「提交处理中」。
 */

function renderLoading(props, ctx) {
  const c = colorsOf(ctx)
  const size = Math.max(14, Math.min(64, Number(props.size) || 28))
  const color = props.color || c.accent
  const ring = `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="${color}" stroke-opacity=".18" stroke-width="4"/><path d="M20 4a16 16 0 0 1 16 16" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/></svg>`
  const mask = props.mask === false ? 'transparent' : c.dark ? 'rgba(6,18,34,.55)' : 'rgba(255,255,255,.68)'
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:${mask};overflow:hidden">
    <div style="display:inline-flex;align-items:center;gap:10px;padding:10px 14px;border-radius:8px;background:${c.panel};border:1px solid ${c.line};box-shadow:0 8px 22px rgba(15,23,42,.12)">
      ${ring}
      <span style="font-size:12px;color:${c.body}">${esc(props.text || '加载中…')}</span>
    </div>
  </div>`
}

export default {
  id: 'comp-loading',
  kind: 'component',
  group: '反馈',
  name: '加载中',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 2a6 6 0 1 1-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  size: { w: 260, h: 120 },
  defaultProps: {
    text: '正在加载数据…',
    size: 28,
    mask: true,
  },
  propSchema: [
    { key: 'text', label: '说明文字', type: 'text' },
    { key: 'size', label: '图标尺寸', type: 'number', group: '显示' },
    { key: 'mask', label: '显示遮罩', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    return renderLoading(props || {}, ctx)
  },
}
