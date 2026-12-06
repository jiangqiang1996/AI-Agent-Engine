import { esc, num, field, box } from './_helpers.js'

/**
 * 全局消息（右上角浮层）与确认框：写操作后的反馈与二次确认。
 */

const TONES = {
  success: { icon: '✓', color: '#0aa46b', dark: '#5ff0a8' },
  error: { icon: '✕', color: '#dc2626', dark: '#f87171' },
  warning: { icon: '!', color: '#d97706', dark: '#fbbf24' },
  info: { icon: 'i', color: '#3b6ef5', dark: '#7dd3fc' },
}

export default {
  id: 'comp-toast',
  kind: 'component',
  group: '反馈',
  name: '全局消息',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="4.5" width="12" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M5 8h6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  size: { w: 320, h: 52 },
  defaultProps: {
    items: [
      { tone: 'success', text: '保存成功' },
      { tone: 'error', text: '删除失败：存在关联数据' },
    ],
    stacked: true,
  },
  propSchema: [
    { key: 'items', label: '消息 JSON', type: 'json' },
    { key: 'stacked', label: '纵向堆叠', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const items = Array.isArray(props.items) ? props.items : []
    const stacked = props.stacked !== false
    const cards = items.map((item, index) => {
      const tone = TONES[item && item.tone] ? item.tone : 'info'
      const style = TONES[tone]
      return '<div style="display:flex;align-items:center;gap:7px;padding:8px 12px;border-radius:8px;background:' + (dark ? 'rgba(13,33,53,.95)' : '#ffffff') + ';border:1px solid ' + (dark ? 'rgba(120,160,220,.25)' : '#e3e6ec') + ';box-shadow:0 6px 18px rgba(15,23,42,.16);min-width:180px">' +
        '<span style="width:15px;height:15px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#fff;background:' + (dark ? style.dark : style.color) + '">' + style.icon + '</span>' +
        '<span style="font-size:12px;color:' + (dark ? '#dbe7f5' : '#374151') + '">' + field('items.' + index + '.text', item && item.text) + '</span>' +
        '</div>'
    }).join('')
    return box('<div style="width:100%;height:100%;display:flex;flex-direction:' + (stacked ? 'column' : 'row') + ';align-items:flex-end;justify-content:flex-start;gap:8px;overflow:hidden">' + cards + '</div>', {})
  },
}
