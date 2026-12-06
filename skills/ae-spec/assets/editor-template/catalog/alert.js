import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 消息提示：成功 / 失败 / 警告 / 普通提示，以及顶部全局提示条。
 * 真实后台的每个写操作都要给反馈，这一块在评审里是必看项。
 */

const TONES = {
  success: { icon: '✓', color: '#0aa46b', soft: '#e6f7ee', dark: '#5ff0a8' },
  error: { icon: '✕', color: '#dc2626', soft: '#fdeaea', dark: '#f87171' },
  warning: { icon: '!', color: '#d97706', soft: '#fff4e0', dark: '#fbbf24' },
  info: { icon: 'i', color: '#3b6ef5', soft: '#e8f0ff', dark: '#7dd3fc' },
}

export default {
  id: 'comp-alert',
  kind: 'component',
  group: '反馈',
  name: '提示条',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M8 5v3.6M8 10.6v.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  size: { w: 480, h: 44 },
  defaultProps: {
    tone: 'info',
    text: '共有 3 条待处理告警，请及时查看。',
    closable: true,
    title: '',
    note: '',
  },
  propSchema: [
    { key: 'tone', label: '类型', type: 'select', options: ['info', 'success', 'warning', 'error'] },
    { key: 'title', label: '标题（可空）', type: 'text' },
    { key: 'text', label: '正文', type: 'text' },
    { key: 'note', label: '补充说明', type: 'text' },
    { key: 'closable', label: '可关闭', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const tone = TONES[props.tone] ? props.tone : 'info'
    const style = TONES[tone]
    const bg = dark ? 'rgba(12,32,54,.7)' : style.soft
    const fg = dark ? style.dark : style.color
    const ink = dark ? '#dbe7f5' : '#374151'
    return box(
      '<div style="width:100%;height:100%;display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:7px;background:' + bg + ';border:1px solid ' + (dark ? 'rgba(120,160,220,.2)' : style.color + '33') + ';overflow:hidden">' +
      '<span style="width:16px;height:16px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:#fff;background:' + fg + '">' + style.icon + '</span>' +
      '<div style="flex:1;min-width:0;font-size:12px;line-height:1.65;color:' + ink + '">' +
      (props.title ? '<div style="font-weight:600;color:' + fg + '">' + field('title', props.title) + '</div>' : '') +
      '<div>' + field('text', props.text) + '</div>' +
      (props.note ? '<div style="color:' + (dark ? '#94a3b8' : '#6b7280') + ';font-size:11px;margin-top:2px">' + esc(props.note) + '</div>' : '') +
      '</div>' +
      (props.closable === false ? '' : '<span ' + ctrl('close', '关闭提示', { act: 'hide' }) + ' style="font-size:11px;cursor:pointer;color:' + (dark ? '#94a3b8' : '#9aa4b2') + '">✕</span>') +
      '</div>',
      {},
    )
  },
}
