import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 通知（Element Plus Notification）：
 * 悬浮在页面右上角的全局提示卡，带类型图标、标题、正文与关闭。
 */

const TONES = {
  success: { mark: '✓', color: '#0aa46b' },
  warning: { mark: '!', color: '#ea8a04' },
  info: { mark: 'i', color: '#3b6ef5' },
  error: { mark: '×', color: '#dc2626' },
}

function renderNotification(props, ctx) {
  const c = colorsOf(ctx)
  const type = TONES[props.type] ? props.type : 'info'
  const tone = TONES[type]
  const close = props.closable === false
    ? ''
    : `<span ${ctrl('button', '关闭通知', { act: 'hide' })} style="margin-left:auto;cursor:pointer;color:${c.faint};font-size:14px;line-height:1">×</span>`
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:flex-start;justify-content:flex-end;padding:6px;overflow:hidden">
    <div data-card="notification" style="width:${Number(props.width) || 300}px;max-width:100%;display:flex;gap:9px;padding:11px 12px;border:1px solid ${c.line};border-left:3px solid ${tone.color};border-radius:8px;background:${c.panel};box-shadow:0 10px 28px rgba(15,23,42,.14)">
      <span style="flex:0 0 auto;width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:${tone.color}1a;color:${tone.color};font-size:11px;font-weight:700">${tone.mark}</span>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:6px"><span style="font-size:12px;font-weight:600;color:${c.ink}">${esc(props.title || '通知')}</span>${close}</div>
        <div style="margin-top:3px;font-size:11px;line-height:1.6;color:${c.body}">${esc(props.message || '')}</div>
        ${props.time ? `<div style="margin-top:4px;font-size:10px;color:${c.faint}">${esc(props.time)}</div>` : ''}
      </div>
    </div>
  </div>`
}

export default {
  id: 'comp-notification',
  kind: 'component',
  group: '反馈',
  name: '通知',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 2a4 4 0 0 1 4 4v3l1 2H3l1-2V6a4 4 0 0 1 4-4Z" fill="none" stroke="currentColor"/><path d="M6.5 13a1.6 1.6 0 0 0 3 0" fill="none" stroke="currentColor"/></svg>',
  size: { w: 340, h: 110 },
  defaultProps: {
    type: 'success',
    title: '保存成功',
    message: '需求规格已写入 spec.json 与 docs/，可以继续编辑。',
    time: '刚刚',
    closable: true,
    width: 300,
  },
  propSchema: [
    { key: 'type', label: '类型', type: 'select', options: ['success', 'warning', 'info', 'error'] },
    { key: 'title', label: '标题', type: 'text' },
    { key: 'message', label: '正文', type: 'text' },
    { key: 'time', label: '时间文字', type: 'text' },
    { key: 'closable', label: '可关闭', type: 'boolean', group: '显示' },
    { key: 'width', label: '宽度', type: 'number', group: '显示' },
  ],
  render(props, ctx) {
    return renderNotification(props || {}, ctx)
  },
}
