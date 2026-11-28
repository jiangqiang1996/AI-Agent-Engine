import { esc, num, field, box, colorsOf } from './_helpers.js'
import { cellHtml } from './_cells.js'

export default {
  id: 'comp-table',
  kind: 'component',
  group: '数据展示',
  name: '表格',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M2 6.5h12M6 6.5V13" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 560, h: 260 },
  defaultProps: {
    columns: ['用户编号', '用户名称', '部门', '状态', '创建时间'],
    rows: [
      ['0001', 'admin', '总裁办', { tag: '正常', tone: 'success' }, '2026-01-05 09:12'],
      ['0002', 'zhangsan', '研发部门', { tag: '停用', tone: 'danger' }, '2026-02-11 10:05'],
      ['0003', 'lisi', '产品部门', { tag: '正常', tone: 'success' }, '2026-02-12 08:41'],
      ['0004', 'wangwu', '运营部门', { tag: '正常', tone: 'success' }, '2026-02-18 16:22'],
    ],
    checkable: false,
    selected: [],
    stripe: true,
    showHead: true,
  },
  propSchema: [
    { key: 'columns', label: '列 JSON', type: 'json' },
    { key: 'rows', label: '行 JSON', type: 'json', group: '数据' },
    { key: 'checkable', label: '显示复选框', type: 'boolean', group: '显示' },
    { key: 'selected', label: '选中行 JSON', type: 'json', group: '数据显示' },
    { key: 'stripe', label: '斑马纹', type: 'boolean', group: '显示' },
    { key: 'showHead', label: '显示表头', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const c = colorsOf(ctx)
    const columns = Array.isArray(props.columns) ? props.columns : []
    const rows = Array.isArray(props.rows) ? props.rows : []
    const checkable = props.checkable === true
    const stripe = props.stripe !== false
    const showHead = props.showHead !== false
    const selected = new Set(Array.isArray(props.selected) ? props.selected.map(Number) : [])
    const headBg = c.dark ? 'rgba(80,140,220,.12)' : '#f5f7fb'
    const stripeBg = c.dark ? 'rgba(120,170,230,.06)' : '#fafbfd'
    const cellPad = 'padding:6px 8px;font-size:12px;'
    const head = showHead
      ? '<thead><tr>' +
        (checkable ? '<th style="' + cellPad + 'border-bottom:1px solid ' + c.line + ';background:' + headBg + ';width:34px"></th>' : '') +
        columns.map((column, index) => {
          const label = column && typeof column === 'object' && !Array.isArray(column) ? (column.label != null ? column.label : column.text || '') : column
          return '<th style="' + cellPad + 'border-bottom:1px solid ' + c.line + ';background:' + headBg + ';color:' + c.muted + ';font-weight:600;text-align:left;white-space:nowrap">' + field('columns.' + index, label) + '</th>'
        }).join('') +
        '</tr></thead>'
      : ''
    const body = rows.map((row, rowIndex) => {
      const cells = Array.isArray(row) ? row : []
      const bg = stripe && rowIndex % 2 === 1 ? 'background:' + stripeBg + ';' : ''
      const checkbox = checkable
        ? '<td style="' + cellPad + 'border-bottom:1px solid ' + c.line + ';' + bg + '"><span style="display:inline-flex;width:13px;height:13px;border-radius:3px;border:1px solid ' + (selected.has(rowIndex) ? '#3b6ef5' : c.faint) + ';background:' + (selected.has(rowIndex) ? '#3b6ef5' : 'transparent') + ';color:#fff;font-size:9px;align-items:center;justify-content:center">' + (selected.has(rowIndex) ? '✓' : '') + '</span></td>'
        : ''
      return '<tr>' + checkbox + cells.map((cell) => '<td style="' + cellPad + 'border-bottom:1px solid ' + c.line + ';color:' + c.body + ';' + bg + '">' + cellHtml(cell, c.dark ? 'dark' : 'light') + '</td>').join('') + '</tr>'
    }).join('')
    const empty = rows.length ? '' : '<tbody><tr><td colspan="' + Math.max(1, columns.length + (checkable ? 1 : 0)) + '" style="' + cellPad + 'padding:28px 8px;text-align:center;color:' + c.faint + '">暂无数据</td></tr></tbody>'
    return box('<div style="width:100%;height:100%;overflow:auto"><table style="width:100%;border-collapse:collapse;table-layout:auto">' + head + (rows.length ? '<tbody>' + body + '</tbody>' : empty) + '</table></div>', {})
  },
}
