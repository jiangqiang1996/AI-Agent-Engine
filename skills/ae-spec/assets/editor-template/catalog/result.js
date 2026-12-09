import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 结果页（Element Plus Result）：
 * 大图标 + 标题 + 说明 + 后续操作，适合「提交成功」「支付失败」「无权限」这类终态页。
 */

const STATUS = {
  success: { mark: '✓', color: '#0aa46b' },
  warning: { mark: '!', color: '#ea8a04' },
  info: { mark: 'i', color: '#3b6ef5' },
  error: { mark: '×', color: '#dc2626' },
  '404': { mark: '?', color: '#6b7280' },
  '403': { mark: '!', color: '#ea8a04' },
  '500': { mark: '×', color: '#dc2626' },
}

function renderResult(props, ctx) {
  const c = colorsOf(ctx)
  const status = STATUS[props.status] ? props.status : 'info'
  const tone = STATUS[status]
  const actions = Array.isArray(props.actions) ? props.actions : ['返回首页', '再试一次']
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:22px;text-align:center;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    <span style="width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;color:${tone.color};background:${tone.color}1a;border:1px solid ${tone.color}33">${tone.mark}</span>
    <div style="font-size:16px;font-weight:600;color:${c.ink}">${esc(props.title || '操作完成')}</div>
    <div style="max-width:80%;font-size:12px;line-height:1.6;color:${c.muted}">${esc(props.subtitle || '')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px">
      ${actions.map((action, index) => {
        const text = typeof action === 'object' && action ? String(action.label || action.text || '') : String(action)
        const primary = typeof action === 'object' && action ? Boolean(action.primary) : index === 0
        return `<span ${ctrl('button', text, { act: 'nav' })} style="display:inline-flex;align-items:center;height:30px;padding:0 16px;border-radius:6px;font-size:12px;cursor:pointer;${primary ? 'background:' + c.accent + ';color:#fff;border:1px solid ' + c.accent : `background:${c.panel};color:${c.body};border:1px solid ${c.border}`}">${esc(text)}</span>`
      }).join('')}
    </div>
  </div>`
}

export default {
  id: 'comp-result',
  kind: 'component',
  group: '反馈',
  name: '结果页',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor"/><path d="m5.2 8.2 1.9 1.9 3.8-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  size: { w: 460, h: 300 },
  defaultProps: {
    status: 'success',
    title: '提交成功',
    subtitle: '工单已创建，我们会在 24 小时内处理并通知你。',
    actions: [{ label: '查看工单', primary: true }, '返回列表'],
  },
  propSchema: [
    { key: 'status', label: '状态', type: 'select', options: ['success', 'warning', 'info', 'error', '404', '403', '500'] },
    { key: 'title', label: '标题', type: 'text' },
    { key: 'subtitle', label: '说明', type: 'text' },
    { key: 'actions', label: '操作按钮 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    return renderResult(props || {}, ctx)
  },
}
