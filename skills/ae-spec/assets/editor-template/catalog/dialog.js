import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 对话框（Element Plus Dialog）：
 * 页内弹窗：遮罩 + 标题栏 + 内容 + 底部按钮。
 * 与「整页作为弹窗呈现」不同，这是画在某个页面内部的嵌套对话框。
 */

function renderDialog(props, ctx) {
  const c = colorsOf(ctx)
  const width = Number(props.width) || 360
  const actions = Array.isArray(props.actions) ? props.actions : ['取消', '确定']
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:${c.dark ? 'rgba(3,10,20,.5)' : 'rgba(15,23,42,.3)'};overflow:hidden;padding:8px">
    <div style="width:${width}px;max-width:100%;max-height:100%;display:flex;flex-direction:column;border-radius:10px;background:${c.panel};border:1px solid ${c.line};box-shadow:0 18px 46px rgba(15,23,42,.28);overflow:hidden">
      <div style="display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid ${c.softLine}">
        <span style="font-size:13px;font-weight:600;color:${c.ink}">${esc(props.title || '对话框')}</span>
        <span ${ctrl('button', '关闭', { act: 'hide' })} style="margin-left:auto;color:${c.faint};font-size:16px;line-height:1;cursor:pointer">×</span>
      </div>
      <div style="flex:1;min-height:0;padding:14px;overflow:auto;font-size:12px;line-height:1.7;color:${c.body}">${esc(props.content || '')}</div>
      <div style="display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-top:1px solid ${c.softLine}">
        ${actions.map((action, index) => {
          const text = typeof action === 'object' && action ? String(action.label || action.text || '') : String(action)
          const primary = typeof action === 'object' && action ? Boolean(action.primary) : index === actions.length - 1
          return `<span ${ctrl('button', text, { act: primary ? 'nav' : 'local' })} style="display:inline-flex;align-items:center;height:28px;padding:0 14px;border-radius:5px;font-size:12px;cursor:pointer;${primary ? `background:${c.accent};color:#fff` : `border:1px solid ${c.border};color:${c.body}`}">${esc(text)}</span>`
        }).join('')}
      </div>
    </div>
  </div>`
}

export default {
  id: 'comp-dialog',
  kind: 'component',
  group: '反馈',
  name: '对话框',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="currentColor"/><path d="M2 6h12M5 11h6" stroke="currentColor"/></svg>',
  size: { w: 520, h: 320 },
  defaultProps: {
    title: '新建需求',
    content: '需求名称、所属模块与优先级会写入 spec.json 的 meta 与章节目录；正文请写在 docs/ 下的 Markdown 文件里。',
    actions: ['取消', { label: '创建', primary: true }],
    width: 360,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'content', label: '内容', type: 'text' },
    { key: 'actions', label: '底部按钮 JSON', type: 'json', group: '数据' },
    { key: 'width', label: '宽度', type: 'number', group: '显示' },
  ],
  render(props, ctx) {
    return renderDialog(props || {}, ctx)
  },
}
