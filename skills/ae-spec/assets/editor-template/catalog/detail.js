import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 键值详情 / 描述列表：详情页右侧信息卡、抽屉里的只读信息都用它。
 * items 支持 { label, value, span, tag, tone, link }。
 */

const TONES = {
  success: ['#e6f7ee', '#0aa46b', '#5ff0a8'],
  warning: ['#fff4e0', '#d97706', '#fbbf24'],
  danger: ['#fdeaea', '#dc2626', '#f87171'],
  info: ['#e8f0ff', '#3b6ef5', '#7dd3fc'],
  neutral: ['#f1f3f7', '#52606d', '#94a3b8'],
}

export default {
  id: 'comp-detail',
  kind: 'component',
  group: '数据展示',
  name: '详情列表',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h7" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  size: { w: 520, h: 260 },
  defaultProps: {
    title: '基本信息',
    items: [
      { label: '订单编号', value: 'NO-20261128-001' },
      { label: '下单时间', value: '2026-11-28 09:12' },
      { label: '客户名称', value: '云枢科技' },
      { label: '订单金额', value: '¥ 2,680.00', strong: true },
      { label: '支付状态', value: '已支付', tag: true, tone: 'success' },
      { label: '备注', value: '需在 12 月 5 日前发货', span: 2 },
    ],
    columns: 2,
    bordered: true,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'items', label: '条目 JSON', type: 'json' },
    { key: 'columns', label: '列数', type: 'number' },
    { key: 'bordered', label: '显示边框', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const items = Array.isArray(props.items) ? props.items : []
    const columns = Math.max(1, num(props.columns, 2))
    const ink = dark ? '#dbe7f5' : '#374151'
    const muted = dark ? '#94a3b8' : '#6b7280'
    const line = dark ? 'rgba(120,160,220,.18)' : '#e3e6ec'

    const head = props.title
      ? '<div style="padding:8px 12px;border-bottom:1px solid ' + line + ';font-size:13px;font-weight:600;color:' + (dark ? '#dbe7f5' : '#1f2430') + '">' + field('title', props.title) + '</div>'
      : ''

    const cells = items.map((item, index) => {
      item = item && typeof item === 'object' ? item : {}
      const span = Math.max(1, Math.min(columns, num(item.span, 1)))
      let value = esc(item && item.value == null ? '' : item.value)
      if (item && item.tag) {
        const tone = TONES[item.tone] ? item.tone : 'neutral'
        value = '<span style="display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;background:' + (dark ? 'rgba(148,163,184,.16)' : TONES[tone][0]) + ';color:' + (dark ? TONES[tone][2] : TONES[tone][1]) + '">' + esc(item.value) + '</span>'
      } else if (item && item.link) {
        value = '<span ' + ctrl('link', item.value, { act: 'nav' }) + ' style="color:' + (dark ? '#7dd3fc' : '#3b6ef5') + ';cursor:pointer">' + esc(item.value) + '</span>'
      } else if (item && item.strong) {
        value = '<strong style="font-size:13px;color:' + ink + '">' + esc(item.value) + '</strong>'
      }
      const bordered = props.bordered !== false
      return (
        '<div style="grid-column:span ' + span + ';display:flex;min-width:0;' + (bordered ? 'border-bottom:1px solid ' + line + ';' : 'padding:3px 0') + '">' +
        '<div style="flex:0 0 96px;padding:8px 10px;font-size:12px;color:' + muted + ';background:' + (bordered ? (dark ? 'rgba(80,140,220,.08)' : '#f7f9fc') : 'transparent') + '">' + field('items.' + index + '.label', item && item.label) + '</div>' +
        '<div style="flex:1;min-width:0;padding:8px 10px;font-size:12px;color:' + ink + '">' + value + '</div>' +
        '</div>'
      )
    }).join('')

    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden">' + head +
      '<div style="flex:1;overflow:auto;display:grid;grid-template-columns:repeat(' + columns + ',minmax(0,1fr))">' + cells + '</div></div>',
      {
        bg: dark ? 'rgba(12,32,54,.5)' : '#ffffff',
        border: '1px solid ' + (dark ? 'rgba(120,160,220,.2)' : '#e3e6ec'),
        radius: 8,
      },
    )
  },
}
