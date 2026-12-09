import { esc, colorsOf } from './_helpers.js'

/**
 * 文字提示（Element Plus Tooltip）：
 * 深色气泡 + 箭头，标注图标、截断文字或字段含义。
 */

function renderTooltip(props, ctx) {
  const c = colorsOf(ctx)
  const placement = ['top', 'bottom', 'left', 'right'].includes(props.placement) ? props.placement : 'top'
  const horizontal = placement === 'left' || placement === 'right'
  const bubbleFirst = placement === 'top' || placement === 'left'
  const bg = props.dark === false ? (c.dark ? '#1e3a5f' : '#ffffff') : '#1f2430'
  const color = props.dark === false ? c.ink : '#ffffff'
  const border = props.dark === false ? `border:1px solid ${c.border};` : ''
  const arrow = `<span style="position:absolute;width:7px;height:7px;background:${bg};transform:rotate(45deg);${placement === 'top' ? 'left:50%;bottom:-3px;margin-left:-3.5px' : placement === 'bottom' ? 'left:50%;top:-3px;margin-left:-3.5px' : placement === 'left' ? 'right:-3px;top:50%;margin-top:-3.5px' : 'left:-3px;top:50%;margin-top:-3.5px'}"></span>`
  const bubble = `<span style="position:relative;display:inline-block;max-width:100%;padding:5px 9px;border-radius:5px;background:${bg};${border}color:${color};font-size:11px;line-height:1.5;box-shadow:0 6px 16px rgba(15,23,42,.16)">${esc(props.text || '')}${arrow}</span>`
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:${horizontal ? 'row' : 'column'};align-items:center;justify-content:center;gap:8px;padding:12px">
    ${bubbleFirst ? bubble : ''}
    <span style="display:inline-flex;align-items:center;gap:5px;color:${c.body};font-size:12px"><span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;border:1px solid ${c.border};color:${c.muted};font-size:10px">?</span>${esc(props.trigger || '悬停查看提示')}</span>
    ${bubbleFirst ? '' : bubble}
  </div>`
}

export default {
  id: 'comp-tooltip',
  kind: 'component',
  group: '反馈',
  name: '文字提示',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="2.5" width="12" height="7" rx="1.5" fill="none" stroke="currentColor"/><path d="M8 9.5v2M8 12.5h0" stroke="currentColor"/></svg>',
  size: { w: 260, h: 90 },
  defaultProps: {
    text: '这里是字段的补充说明',
    trigger: '悬停查看提示',
    placement: 'top',
    dark: true,
  },
  propSchema: [
    { key: 'text', label: '提示文字', type: 'text' },
    { key: 'trigger', label: '触发文字', type: 'text' },
    { key: 'placement', label: '方位', type: 'select', options: ['top', 'bottom', 'left', 'right'] },
    { key: 'dark', label: '深色气泡', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    return renderTooltip(props || {}, ctx)
  },
}
