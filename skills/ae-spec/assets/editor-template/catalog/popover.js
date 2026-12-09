import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 弹出框（Element Plus Popover）：
 * 触发器 + 带标题的浮层卡片，比 tooltip 承载更多内容，可放按钮。
 */

function renderPopover(props, ctx) {
  const c = colorsOf(ctx)
  const open = props.open !== false
  const placement = props.placement === 'top' ? 'top' : props.placement === 'left' ? 'left' : props.placement === 'right' ? 'right' : 'bottom'
  const trigger = props.trigger || '查看详情'
  const actions = Array.isArray(props.actions) ? props.actions : []
  const horizontal = placement === 'left' || placement === 'right'
  const cardFirst = placement === 'top' || placement === 'left'

  const card = `<div data-ctrl-panel="popover-panel" style="width:${Number(props.width) || 220}px;padding:10px 12px;border:1px solid ${c.line};border-radius:8px;background:${c.panel};box-shadow:0 10px 28px rgba(15,23,42,.16);font-size:12px;color:${c.body}" ${open ? '' : 'hidden'}>
    ${props.title ? `<div style="font-size:12px;font-weight:600;color:${c.ink};margin-bottom:4px">${esc(props.title)}</div>` : ''}
    <div style="line-height:1.6">${esc(props.content || '')}</div>
    ${actions.length ? `<div style="display:flex;gap:6px;justify-content:flex-end;margin-top:8px">${actions.map((action, index) => {
      const text = typeof action === 'object' && action ? String(action.label || action.text || '') : String(action)
      const primary = typeof action === 'object' && action ? Boolean(action.primary) : index === actions.length - 1
      return `<span ${ctrl('button', text, { act: 'local' })} style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:4px;font-size:11px;cursor:pointer;${primary ? `background:${c.accent};color:#fff` : `border:1px solid ${c.border};color:${c.body}`}">${esc(text)}</span>`
    }).join('')}</div>` : ''}
  </div>`

  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:${horizontal ? 'row' : 'column'};align-items:center;justify-content:center;gap:6px;padding:10px;overflow:hidden">
    ${cardFirst ? card : ''}
    <span ${ctrl('button', trigger, { act: 'toggle', toggle: 'open', panel: 'popover-panel', open })} style="display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 12px;border:1px solid ${c.border};border-radius:6px;background:${c.panel};color:${c.ink};font-size:12px;cursor:pointer">${esc(trigger)}</span>
    ${cardFirst ? '' : card}
  </div>`
}

export default {
  id: 'comp-popover',
  kind: 'component',
  group: '反馈',
  name: '弹出框',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="2" width="8" height="4" rx="1" fill="none" stroke="currentColor"/><path d="M5.5 6l1 1.5 1-1.5" fill="none" stroke="currentColor"/><rect x="3" y="8" width="11" height="6" rx="1" fill="none" stroke="currentColor"/></svg>',
  size: { w: 300, h: 200 },
  defaultProps: {
    trigger: '查看详情',
    title: '审批说明',
    content: '该工单已通过部门负责人审批，等待财务复核。',
    placement: 'bottom',
    open: true,
    width: 220,
    actions: ['关闭', { label: '去处理', primary: true }],
  },
  propSchema: [
    { key: 'trigger', label: '触发器文字', type: 'text' },
    { key: 'title', label: '浮层标题', type: 'text' },
    { key: 'content', label: '浮层内容', type: 'text' },
    { key: 'actions', label: '操作按钮 JSON', type: 'json', group: '数据' },
    { key: 'placement', label: '方位', type: 'select', options: ['top', 'bottom', 'left', 'right'], group: '显示' },
    { key: 'open', label: '默认展开', type: 'boolean', group: '显示' },
    { key: 'width', label: '浮层宽度', type: 'number', group: '显示' },
  ],
  render(props, ctx) {
    return renderPopover(props || {}, ctx)
  },
}
