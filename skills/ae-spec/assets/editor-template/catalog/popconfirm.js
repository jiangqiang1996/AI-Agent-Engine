import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 气泡确认（Element Plus Popconfirm）：
 * 点危险操作前的小确认卡：一句说明 + 确认 / 取消。
 */

function renderPopconfirm(props, ctx) {
  const c = colorsOf(ctx)
  const placement = props.placement === 'bottom' ? 'bottom' : 'top'
  const bubble = `<div style="position:relative;width:${Number(props.width) || 214}px;padding:10px 12px;border:1px solid ${c.line};border-radius:8px;background:${c.panel};box-shadow:0 10px 28px rgba(15,23,42,.16)">
    <div style="display:flex;gap:7px;font-size:12px;color:${c.ink};line-height:1.5">
      <span style="flex:0 0 auto;width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:${props.danger === false ? '#eef4ff' : '#fef2f2'};color:${props.danger === false ? c.accent : '#dc2626'};font-size:10px;font-weight:700">!</span>
      <span style="flex:1;min-width:0"><b>${esc(props.title || '确定执行该操作？')}</b>${props.message ? `<div style="margin-top:2px;color:${c.muted};font-size:11px">${esc(props.message)}</div>` : ''}</span>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:9px">
      <span ${ctrl('button', props.cancelText || '取消', { act: 'local' })} style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:4px;border:1px solid ${c.border};background:${c.panel};color:${c.body};font-size:11px;cursor:pointer">${esc(props.cancelText || '取消')}</span>
      <span ${ctrl('button', props.confirmText || '确定', { act: 'nav' })} style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:4px;background:${props.danger === false ? c.accent : '#dc2626'};color:#fff;font-size:11px;cursor:pointer">${esc(props.confirmText || '确定')}</span>
    </div>
    <span style="position:absolute;left:50%;${placement === 'top' ? 'bottom:-4px' : 'top:-4px'};width:8px;height:8px;margin-left:-4px;background:${c.panel};border:1px solid ${c.line};border-top:${placement === 'top' ? '0' : '1px solid ' + c.line};border-left:${placement === 'top' ? '0' : '1px solid ' + c.line};transform:rotate(45deg)"></span>
  </div>`
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:10px">
    ${placement === 'top' ? bubble : ''}
    <span ${ctrl('button', props.trigger || '删除', { act: 'local' })} style="display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:6px;border:1px solid ${props.danger === false ? c.border : '#f6c2c2'};background:${props.danger === false ? c.panel : '#fdecec'};color:${props.danger === false ? c.ink : '#b91c1c'};font-size:12px;cursor:pointer">${esc(props.trigger || '删除')}</span>
    ${placement === 'bottom' ? bubble : ''}
  </div>`
}

export default {
  id: 'comp-popconfirm',
  kind: 'component',
  group: '反馈',
  name: '气泡确认',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="2" width="12" height="8" rx="1.5" fill="none" stroke="currentColor"/><path d="M8 10v2.5" stroke="currentColor"/><path d="M9 12l3 1.5-3 1.5z" fill="currentColor"/></svg>',
  size: { w: 280, h: 180 },
  defaultProps: {
    trigger: '删除该记录',
    title: '确定删除这条记录？',
    message: '删除后不可恢复，关联的附件也会一并清理。',
    confirmText: '删除',
    cancelText: '取消',
    danger: true,
    placement: 'top',
    width: 214,
  },
  propSchema: [
    { key: 'trigger', label: '触发按钮', type: 'text' },
    { key: 'title', label: '确认标题', type: 'text' },
    { key: 'message', label: '补充说明', type: 'text' },
    { key: 'confirmText', label: '确认按钮', type: 'text' },
    { key: 'cancelText', label: '取消按钮', type: 'text' },
    { key: 'danger', label: '危险操作', type: 'boolean', group: '显示' },
    { key: 'placement', label: '方位', type: 'select', options: ['top', 'bottom'], group: '显示' },
    { key: 'width', label: '气泡宽度', type: 'number', group: '显示' },
  ],
  render(props, ctx) {
    return renderPopconfirm(props || {}, ctx)
  },
}
