import { esc, num, field, box } from './_helpers.js'

/**
 * 许可证看板 / 状态矩阵：多个服务的健康度、各区域可用性矩阵。
 * 大屏与运维看板常用，比单纯 KPI 更能说明「哪个点坏了」。
 */

const STATE = {
  ok: { color: '#0aa46b', dark: '#5ff0a8', label: '正常' },
  warn: { color: '#d97706', dark: '#fbbf24', label: '告警' },
  error: { color: '#dc2626', dark: '#f87171', label: '故障' },
  idle: { color: '#9aa4b2', dark: '#94a3b8', label: '空闲' },
}

export default {
  id: 'comp-statusgrid',
  kind: 'component',
  group: '数据展示',
  name: '状态矩阵',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="2.5" width="3.4" height="3.4" rx=".8" fill="currentColor"/><rect x="6.6" y="2.5" width="3.4" height="3.4" rx=".8" fill="currentColor" opacity=".45"/><rect x="11.2" y="2.5" width="3" height="3.4" rx=".8" fill="currentColor" opacity=".2"/><rect x="2" y="6.9" width="3.4" height="3.4" rx=".8" fill="currentColor" opacity=".45"/><rect x="6.6" y="6.9" width="3.4" height="3.4" rx=".8" fill="currentColor"/><rect x="11.2" y="6.9" width="3" height="3.4" rx=".8" fill="currentColor" opacity=".45"/><rect x="2" y="11.3" width="3.4" height="3" rx=".8" fill="currentColor" opacity=".2"/><rect x="6.6" y="11.3" width="3.4" height="3" rx=".8" fill="currentColor" opacity=".45"/><rect x="11.2" y="11.3" width="3" height="3" rx=".8" fill="currentColor"/></svg>',
  size: { w: 520, h: 200 },
  defaultProps: {
    title: '服务健康度',
    rows: ['用户中心', '订单服务', '支付网关', '消息队列'],
    columns: ['华东', '华北', '华南', '西南'],
    cells: [
      ['ok', 'ok', 'warn', 'ok'],
      ['ok', 'error', 'ok', 'ok'],
      ['warn', 'ok', 'ok', 'idle'],
      ['ok', 'ok', 'ok', 'ok'],
    ],
    showLegend: true,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'rows', label: '行标签 JSON', type: 'json' },
    { key: 'columns', label: '列标签 JSON', type: 'json' },
    { key: 'cells', label: '状态矩阵 JSON', type: 'json', group: '数据' },
    { key: 'showLegend', label: '显示图例', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const rows = Array.isArray(props.rows) ? props.rows : []
    const columns = Array.isArray(props.columns) ? props.columns : []
    const cells = Array.isArray(props.cells) ? props.cells : []
    const ink = dark ? '#dbe7f5' : '#374151'
    const muted = dark ? '#94a3b8' : '#6b7280'
    const line = dark ? 'rgba(120,160,220,.18)' : '#eef1f6'

    const head = '<div style="display:grid;grid-template-columns:88px repeat(' + columns.length + ',minmax(0,1fr));gap:4px;margin-bottom:4px">' +
      '<span></span>' +
      columns.map((column) => '<span style="font-size:11px;color:' + muted + ';text-align:center">' + esc(column) + '</span>').join('') +
      '</div>'

    const body = rows.map((row, rowIndex) => {
      const list = Array.isArray(cells[rowIndex]) ? cells[rowIndex] : []
      return '<div style="display:grid;grid-template-columns:88px repeat(' + columns.length + ',minmax(0,1fr));gap:4px;align-items:center;padding:3px 0;border-top:1px solid ' + line + '">' +
        '<span style="font-size:12px;color:' + ink + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + field('rows.' + rowIndex, row) + '</span>' +
        columns.map((_, colIndex) => {
          const state = STATE[list[colIndex]] ? list[colIndex] : 'idle'
          const style = STATE[state]
          return '<span title="' + style.label + '" style="height:22px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;color:#fff;background:' + (dark ? style.dark : style.color) + ';opacity:' + (state === 'idle' ? '.35' : '.92') + '">' + (state === 'ok' ? '✓' : state === 'idle' ? '' : '!') + '</span>'
        }).join('') +
        '</div>'
    }).join('')

    const legend = props.showLegend === false
      ? ''
      : '<div style="display:flex;gap:12px;margin-top:8px">' + Object.keys(STATE).map((key) =>
        '<span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:' + muted + '"><span style="width:8px;height:8px;border-radius:2px;background:' + (dark ? STATE[key].dark : STATE[key].color) + '"></span>' + STATE[key].label + '</span>',
      ).join('') + '</div>'

    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;overflow:auto">' +
      (props.title ? '<div style="font-size:13px;font-weight:600;color:' + (dark ? '#dbe7f5' : '#1f2430') + ';margin-bottom:8px">' + field('title', props.title) + '</div>' : '') +
      head + body + legend + '</div>',
      {},
    )
  },
}
