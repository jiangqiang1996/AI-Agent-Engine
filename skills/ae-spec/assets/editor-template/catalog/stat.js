import { esc, num, field, box } from './_helpers.js'

/**
 * 统计卡片组：工作台首屏的指标区，支持对比、趋势箭头与迷你趋势线。
 */

const TONE = {
  blue: { fg: '#3b6ef5', soft: '#e8f0ff' },
  green: { fg: '#0aa46b', soft: '#e6f7ee' },
  orange: { fg: '#d97706', soft: '#fff4e0' },
  red: { fg: '#dc2626', soft: '#fdeaea' },
  violet: { fg: '#7c3aed', soft: '#f3ebff' },
}

function sparkline(values, color) {
  const list = Array.isArray(values) ? values.map((v) => num(v, 0)) : []
  if (list.length < 2) return ''
  const max = Math.max.apply(null, list)
  const min = Math.min.apply(null, list)
  const span = max - min || 1
  const w = 72
  const h = 24
  const points = list.map((v, i) => ([
    Math.round((i / (list.length - 1)) * w * 10) / 10,
    Math.round((h - ((v - min) / span) * (h - 4) - 2) * 10) / 10,
  ].join(','))).join(' ')
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" preserveAspectRatio="none" style="overflow:visible"><polyline points="' + points + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"></polyline></svg>'
}

export default {
  id: 'comp-stat',
  kind: 'component',
  group: '数据展示',
  name: '统计卡片组',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.8" y="3" width="5.4" height="10" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="8.8" y="3" width="5.4" height="10" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 900, h: 128 },
  defaultProps: {
    items: [
      { label: '今日访问', value: '2,486', unit: '次', delta: '+8.2%', trend: 'up', tone: 'blue', spark: [820, 932, 901, 1290, 1330, 1120, 980] },
      { label: '在线用户', value: '128', unit: '人', delta: '+3.1%', trend: 'up', tone: 'green', spark: [62, 78, 92, 88, 104, 118, 128] },
      { label: '待办任务', value: '16', unit: '项', delta: '-2.0%', trend: 'down', tone: 'orange', spark: [24, 22, 26, 20, 19, 18, 16] },
      { label: '系统告警', value: '3', unit: '条', delta: '+1', trend: 'up', tone: 'red', spark: [1, 2, 1, 4, 3, 2, 3] },
    ],
    columns: 4,
  },
  propSchema: [
    {
      key: 'items',
      label: '指标',
      type: 'list',
      addLabel: '＋ 添加指标',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '名称', type: 'text' },
          { key: 'value', label: '数值', type: 'text' },
          { key: 'unit', label: '单位', type: 'text' },
          { key: 'delta', label: '变化', type: 'text' },
          { key: 'trend', label: '趋势', type: 'select', options: ['up', 'down', 'flat'] },
          { key: 'tone', label: '色调', type: 'select', options: ['blue', 'green', 'orange', 'red', 'purple', 'cyan'] },
          { key: 'spark', label: '迷你趋势', type: 'list', item: { type: 'number' } },
        ],
      },
    },
    { key: 'columns', label: '列数', type: 'number' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const items = Array.isArray(props.items) ? props.items : []
    const columns = Math.max(1, num(props.columns, 4))
    if (!items.length) {
      return box(
        '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed ' +
          (dark ? 'rgba(120,160,220,.4)' : '#cfd6e2') +
          ';border-radius:10px;font-size:12px;color:' +
          (dark ? '#64748b' : '#9aa4b2') +
          '">暂无指标</div>',
        {},
      )
    }
    const ink = dark ? '#eaf4ff' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'
    const gap = 12
    const basis = 'calc((100% - ' + (columns - 1) * gap + 'px) / ' + columns + ')'

    const cards = items.map((item, index) => {
      const tone = TONE[item && item.tone] ? item.tone : 'blue'
      const color = TONE[tone].fg
      const up = item && item.trend !== 'down'
      const deltaColor = up ? '#0aa46b' : '#d97706'
      return '<div style="flex:0 0 ' + basis + ';min-width:0;display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:10px;background:' + (dark ? 'rgba(12,32,54,.72)' : '#ffffff') + ';border:1px solid ' + (dark ? 'rgba(120,160,220,.2)' : '#e3e6ec') + '">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' +
        '<span style="font-size:12px;color:' + muted + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + field('items.' + index + '.label', item && item.label) + '</span>' +
        (item && item.spark ? sparkline(item.spark, color) : '') +
        '</div>' +
        '<div style="display:flex;align-items:baseline;gap:4px">' +
        '<span style="font-size:26px;font-weight:700;color:' + ink + ';font-family:ui-monospace,Consolas,monospace;line-height:1.1">' + field('items.' + index + '.value', item && item.value) + '</span>' +
        (item && item.unit ? '<span style="font-size:12px;color:' + muted + '">' + esc(item.unit) + '</span>' : '') +
        '</div>' +
        (item && item.delta ? '<div style="font-size:12px;color:' + deltaColor + '">' + (up ? '▲' : '▼') + ' ' + esc(item.delta) + '</div>' : '') +
        '</div>'
    }).join('')

    return box('<div style="width:100%;height:100%;display:flex;flex-wrap:wrap;align-content:stretch;justify-content:center;gap:' + gap + 'px;overflow:hidden">' + cards + '</div>', {})
  },
}
