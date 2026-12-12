import { num, colorsOf, cssValue } from './_helpers.js'

/**
 * 骨架屏（Element Plus Skeleton）：
 * 首屏加载占位：头像 + 标题 + 若干行，保持与真实内容相近的节奏。
 */

function bar(width, height, c, radius) {
  const base = c.dark ? 'rgba(120,160,220,.22)' : '#eef1f6'
  const shine = c.dark ? 'rgba(148,190,240,.34)' : '#f7f9fc'
  return `<span style="display:block;width:${width};height:${height}px;border-radius:${radius == null ? 4 : radius}px;background:linear-gradient(90deg,${base} 0%,${base} 35%,${shine} 50%,${base} 65%,${base} 100%);background-size:220% 100%;"></span>`
}

function renderSkeleton(props, ctx) {
  const c = colorsOf(ctx)
  const rows = Math.max(1, Math.min(12, Math.round(num(props.rows, 3))))
  const avatar = props.avatar !== false
  const title = props.title !== false
  const rowWidths = Array.isArray(props.rowWidths) ? props.rowWidths : []
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;gap:12px;padding:14px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    ${avatar ? `<span style="flex:0 0 auto;width:${num(props.avatarSize, 44)}px;height:${num(props.avatarSize, 44)}px;border-radius:50%;background:${c.dark ? 'rgba(120,160,220,.22)' : '#eef1f6'}"></span>` : ''}
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:9px">
      ${title ? bar(cssValue(props.titleWidth, '46%'), 14, c, 4) : ''}
      ${Array.from({ length: rows }, (_, index) => bar(cssValue(rowWidths[index], `${Math.max(38, 96 - index * 12)}%`), 10, c)).join('')}
    </div>
  </div>`
}

export default {
  id: 'comp-skeleton',
  kind: 'component',
  group: '反馈',
  name: '骨架屏',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="3" width="12" height="2" rx="1" fill="currentColor" opacity=".7"/><rect x="2" y="7" width="8" height="2" rx="1" fill="currentColor" opacity=".5"/><rect x="2" y="11" width="10" height="2" rx="1" fill="currentColor" opacity=".3"/></svg>',
  size: { w: 380, h: 150 },
  defaultProps: {
    rows: 3,
    avatar: true,
    avatarSize: 44,
    title: true,
    titleWidth: '46%',
    rowWidths: ['92%', '78%', '56%'],
  },
  propSchema: [
    { key: 'rows', label: '行数', type: 'number' },
    { key: 'avatar', label: '头像', type: 'boolean', group: '显示' },
    { key: 'avatarSize', label: '头像尺寸', type: 'number', group: '显示' },
    { key: 'title', label: '标题行', type: 'boolean', group: '显示' },
    { key: 'titleWidth', label: '标题宽度', type: 'text', group: '显示' },
    { key: 'rowWidths', label: '行宽 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    return renderSkeleton(props || {}, ctx)
  },
}
