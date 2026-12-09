import { esc, num, colorsOf } from './_helpers.js'

/**
 * 分割面板（Element Plus Splitter）：
 * 两栏 / 上下分栏 + 可拖分隔条，适合「列表 + 详情」「目录 + 内容」工作台。
 */

function pane(title, hint, c, lines) {
  return `<div style="flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:6px;padding:10px;overflow:hidden">
    <div style="display:flex;align-items:baseline;gap:6px"><span style="font-size:12px;font-weight:600;color:${c.ink}">${esc(title)}</span><span style="font-size:10px;color:${c.faint}">${esc(hint)}</span></div>
    ${Array.from({ length: lines }, (_, index) => `<span style="display:block;height:8px;border-radius:4px;width:${Math.max(34, 94 - index * 14)}%;background:${c.dark ? 'rgba(120,160,220,.2)' : '#eef1f6'}"></span>`).join('')}
  </div>`
}

function renderSplitter(props, ctx) {
  const c = colorsOf(ctx)
  const vertical = props.layout === 'vertical'
  const ratio = Math.min(0.85, Math.max(0.15, num(props.ratio, 0.35)))
  const bar = vertical
    ? `<div style="flex:0 0 7px;display:flex;align-items:center;justify-content:center;background:${c.dark ? 'rgba(120,160,220,.12)' : '#f2f5fa'};border-top:1px solid ${c.line};border-bottom:1px solid ${c.line};cursor:row-resize"><span style="width:24px;height:2px;border-radius:1px;background:${c.faint}"></span></div>`
    : `<div style="flex:0 0 7px;display:flex;align-items:center;justify-content:center;background:${c.dark ? 'rgba(120,160,220,.12)' : '#f2f5fa'};border-left:1px solid ${c.line};border-right:1px solid ${c.line};cursor:col-resize"><span style="height:24px;width:2px;border-radius:1px;background:${c.faint}"></span></div>`
  const first = `<div style="flex:0 0 ${Math.round(ratio * 100)}%;min-width:0;min-height:0;display:flex;background:${c.field};border-radius:6px;overflow:hidden">${pane(props.firstTitle || '列表', props.firstHint || '可拖动分隔条', c, 5)}</div>`
  const second = `<div style="flex:1;min-width:0;min-height:0;display:flex;background:${c.panel};border-radius:6px;overflow:hidden">${pane(props.secondTitle || '详情', props.secondHint || '右侧内容', c, 7)}</div>`
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:${vertical ? 'column' : 'row'};padding:8px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    ${first}${bar}${second}
  </div>`
}

export default {
  id: 'comp-splitter',
  kind: 'component',
  group: '导航与布局',
  name: '分割面板',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="none" stroke="currentColor"/><path d="M6 2.5v11" stroke="currentColor"/><path d="M4 8h.5M8 8h.5" stroke="currentColor"/></svg>',
  size: { w: 560, h: 320 },
  defaultProps: {
    layout: 'horizontal',
    ratio: 0.35,
    firstTitle: '工单列表',
    firstHint: '12 条',
    secondTitle: '工单详情',
    secondHint: '只读预览',
  },
  propSchema: [
    { key: 'layout', label: '方向', type: 'select', options: ['horizontal', 'vertical'] },
    { key: 'ratio', label: '第一栏比例', type: 'number' },
    { key: 'firstTitle', label: '第一栏标题', type: 'text' },
    { key: 'firstHint', label: '第一栏说明', type: 'text' },
    { key: 'secondTitle', label: '第二栏标题', type: 'text' },
    { key: 'secondHint', label: '第二栏说明', type: 'text' },
  ],
  render(props, ctx) {
    return renderSplitter(props || {}, ctx)
  },
}
