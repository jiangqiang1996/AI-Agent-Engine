import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 锚点导航（Element Plus Anchor）：
 * 文档 / 长页右侧的层级目录，当前项高亮并带一条竖向轨道。
 */

function normalizeItems(value) {
  return (Array.isArray(value) ? value : []).map((item, index) => {
    const row = item && typeof item === 'object' ? item : { label: item }
    return {
      label: String(row.label == null ? row.text == null ? '' : row.text : row.label),
      href: String(row.href || `#sec-${index + 1}`),
      level: Math.max(1, Math.min(4, Number(row.level) || 1)),
    }
  })
}

function renderAnchor(props, ctx) {
  const c = colorsOf(ctx)
  const items = normalizeItems(props.items)
  const active = String(props.active || (items[0] ? items[0].label : ''))
  return `<nav style="width:100%;height:100%;box-sizing:border-box;display:flex;gap:10px;padding:12px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:auto">
    <div style="position:relative;flex:0 0 1px;background:${c.line};margin:4px 0 4px 5px"></div>
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1px">
      ${items.map((item) => {
        const on = item.label === active
        return `<span ${ctrl('button', item.label, { act: 'toggle', toggle: 'group', group: 'anchor', active: on })} style="display:flex;align-items:center;gap:8px;padding:4px 6px 4px ${(item.level - 1) * 12 + 6}px;border-radius:4px;font-size:12px;cursor:pointer;${on ? `color:${c.accent};font-weight:600;background:${c.dark ? 'rgba(59,110,245,.18)' : '#eef4ff'}` : `color:${c.body}`}">
          <span style="width:5px;height:5px;border-radius:50%;flex:0 0 auto;background:${on ? c.accent : c.faint}"></span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.label)}</span>
        </span>`
      }).join('')}
    </div>
  </nav>`
}

export default {
  id: 'comp-anchor',
  kind: 'component',
  group: '导航与布局',
  name: '锚点导航',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 2.5v11" stroke="currentColor"/><circle cx="4" cy="4.5" r="1.4" fill="currentColor"/><circle cx="4" cy="8" r="1.4" fill="none" stroke="currentColor"/><path d="M7 4.5h6M7 8h5M7 11.5h4" stroke="currentColor"/></svg>',
  size: { w: 220, h: 260 },
  defaultProps: {
    active: '2. 交互流程',
    items: [
      { label: '1. 需求背景', href: '#bg' },
      { label: '2. 交互流程', href: '#flow' },
      { label: '2.1 页面跳转', href: '#flow-nav', level: 2 },
      { label: '2.2 状态变化', href: '#flow-state', level: 2 },
      { label: '3. 数据口径', href: '#data' },
      { label: '4. 验收标准', href: '#accept' },
    ],
  },
  propSchema: [
    {
      key: 'items',
      label: '锚点',
      type: 'list',
      addLabel: '＋ 添加锚点',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '标题', type: 'text' },
          { key: 'href', label: '锚点', type: 'text' },
          { key: 'level', label: '层级', type: 'number' },
        ],
      },
    },
    { key: 'active', label: '当前高亮', type: 'text' },
  ],
  render(props, ctx) {
    return renderAnchor(props || {}, ctx)
  },
}
