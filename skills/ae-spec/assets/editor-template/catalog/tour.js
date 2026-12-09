import { esc, num, ctrl, colorsOf } from './_helpers.js'

/**
 * 漫游引导（Element Plus Tour）：
 * 分步说明卡：标题、正文、步骤点、上一步 / 下一步，适合新功能引导。
 */

function renderTour(props, ctx) {
  const c = colorsOf(ctx)
  const total = Math.max(1, Math.min(12, Math.round(num(props.total, 3))))
  const current = Math.max(1, Math.min(total, Math.round(num(props.current, 1))))
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px;overflow:hidden">
    <div style="width:${Number(props.width) || 280}px;max-width:100%;padding:12px;border-radius:8px;background:${c.panel};border:1px solid ${c.line};box-shadow:0 12px 30px rgba(15,23,42,.18)">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
        <span style="font-size:12px;font-weight:600;color:${c.ink}">${esc(props.title || '新功能引导')}</span>
        <span style="margin-left:auto;font-size:10px;color:${c.muted}">${current}/${total}</span>
      </div>
      <div style="font-size:11px;line-height:1.7;color:${c.body}">${esc(props.description || '')}</div>
      <div style="display:flex;align-items:center;gap:3px;margin:10px 0 8px">
        ${Array.from({ length: total }, (_, index) => `<span style="width:${index + 1 === current ? 14 : 5}px;height:5px;border-radius:3px;background:${index + 1 === current ? c.accent : c.dark ? 'rgba(120,160,220,.35)' : '#dbe0e8'};transition:width .15s"></span>`).join('')}
      </div>
      <div style="display:flex;justify-content:flex-end;gap:6px">
        ${current > 1 ? `<span ${ctrl('button', '上一步', { act: 'local' })} style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:4px;border:1px solid ${c.border};color:${c.body};font-size:11px;cursor:pointer">上一步</span>` : ''}
        <span ${ctrl('button', current >= total ? '完成' : '下一步', { act: 'local' })} style="display:inline-flex;align-items:center;height:24px;padding:0 12px;border-radius:4px;background:${c.accent};color:#fff;font-size:11px;cursor:pointer">${current >= total ? '完成' : '下一步'}</span>
      </div>
    </div>
    <span style="font-size:10px;color:${c.faint}">引导卡 · 第 ${current} 步</span>
  </div>`
}

export default {
  id: 'comp-tour',
  kind: 'component',
  group: '反馈',
  name: '漫游引导',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="2.5" width="10" height="6" rx="1.5" fill="none" stroke="currentColor"/><path d="M5 8.5l1 2 1-2" fill="none" stroke="currentColor"/><circle cx="12" cy="11" r="2.5" fill="none" stroke="currentColor" stroke-dasharray="1.5 1.2"/></svg>',
  size: { w: 340, h: 200 },
  defaultProps: {
    title: '欢迎使用需求规格编辑器',
    description: '从左侧组件库拖入组件，双击文字即可就地修改；右侧属性面板可以改样式、跳转和热区。',
    current: 1,
    total: 3,
    width: 280,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'description', label: '正文', type: 'text' },
    { key: 'current', label: '当前步骤', type: 'number' },
    { key: 'total', label: '总步骤', type: 'number' },
    { key: 'width', label: '卡片宽度', type: 'number', group: '显示' },
  ],
  render(props, ctx) {
    return renderTour(props || {}, ctx)
  },
}
