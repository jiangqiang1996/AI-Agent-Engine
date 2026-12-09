import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 标签（Element Plus Tag）：
 * 一组可关闭的小标签，按类型着色，适合状态、分类、筛选条件。
 */

const TONES = {
  primary: { light: ['#eef4ff', '#3b6ef5', '#c7d8ff'], dark: ['rgba(59,110,245,.22)', '#93c5fd', 'rgba(59,110,245,.45)'] },
  success: { light: ['#e8f8ef', '#0a7a3d', '#bcebd0'], dark: ['rgba(10,164,107,.22)', '#6ee7b7', 'rgba(10,164,107,.45)'] },
  warning: { light: ['#fff6e6', '#a35c00', '#f7d9a3'], dark: ['rgba(234,138,4,.22)', '#fcd34d', 'rgba(234,138,4,.45)'] },
  danger: { light: ['#fdecec', '#b91c1c', '#f6c2c2'], dark: ['rgba(220,38,38,.22)', '#fca5a5', 'rgba(220,38,38,.45)'] },
  info: { light: ['#f1f3f7', '#52606d', '#dbe0e8'], dark: ['rgba(120,160,220,.18)', '#cbd5e1', 'rgba(120,160,220,.35)'] },
}

function normalizeTags(props) {
  const list = Array.isArray(props.tags) ? props.tags : Array.isArray(props.items) ? props.items : []
  return list.map((tag, index) => {
    const item = tag && typeof tag === 'object' ? tag : { text: tag }
    return {
      text: String(item.text == null ? item.label == null ? '' : item.label : item.text),
      type: TONES[item.type] ? item.type : 'primary',
      closable: item.closable !== false,
      key: String(item.key == null ? index : item.key),
    }
  })
}

function renderTag(tag, c, size) {
  const tone = TONES[tag.type][c.dark ? 'dark' : 'light']
  const pad = size === 'large' ? '2px 10px' : size === 'small' ? '0 6px' : '1px 8px'
  const fs = size === 'large' ? 13 : size === 'small' ? 10 : 11
  const close = tag.closable
    ? `<span ${ctrl('button', `关闭 ${tag.text}`, { act: 'hide' })} style="margin-left:5px;cursor:pointer;opacity:.7">×</span>`
    : ''
  return `<span data-card="tag" style="display:inline-flex;align-items:center;max-width:100%;padding:${pad};border-radius:4px;font-size:${fs}px;line-height:1.7;background:${tone[0]};color:${tone[1]};border:1px solid ${tone[2]};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(tag.text)}${close}</span>`
}

function renderTags(props, ctx) {
  const c = colorsOf(ctx)
  const tags = normalizeTags(props)
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-wrap:wrap;align-content:flex-start;gap:6px;padding:10px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:auto">
    ${tags.length ? tags.map((tag) => renderTag(tag, c, props.size)).join('') : `<span style="font-size:11px;color:${c.faint}">暂无标签</span>`}
  </div>`
}

export default {
  id: 'comp-tag',
  kind: 'component',
  group: '基础',
  name: '标签组',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 3.5h7l3 3-4.5 4.5L2 7.5z" fill="none" stroke="currentColor"/><circle cx="5" cy="5.5" r=".9" fill="currentColor"/></svg>',
  size: { w: 300, h: 80 },
  defaultProps: {
    size: 'default',
    tags: [
      { text: '已上线', type: 'success' },
      { text: '待审核', type: 'warning' },
      { text: '高优先级', type: 'danger', closable: false },
      { text: '前端', type: 'primary' },
      { text: '草稿', type: 'info' },
    ],
  },
  propSchema: [
    { key: 'tags', label: '标签 JSON', type: 'json' },
    { key: 'size', label: '尺寸', type: 'select', options: ['small', 'default', 'large'] },
  ],
  render(props, ctx) {
    return renderTags(props || {}, ctx)
  },
}
