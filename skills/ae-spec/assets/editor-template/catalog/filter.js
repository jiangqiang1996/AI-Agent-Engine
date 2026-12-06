import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 搜索筛选栏：真实后台列表页的第一屏。
 * fields 支持 input / select / date / daterange / number，右侧放「搜索 / 重置 / 展开」按钮。
 */

const WIDTH_MAP = { sm: 150, md: 200, lg: 260 }

function controlHtml(item, index, theme) {
  const dark = theme === 'dark'
  const border = '1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d0d7e6')
  const bg = dark ? 'rgba(10,24,42,.7)' : '#ffffff'
  const color = dark ? '#cbd5e1' : '#374151'
  const placeholder = dark ? '#64748b' : '#9aa4b2'
  const kind = item.type === 'select' || item.type === 'date' || item.type === 'daterange' || item.type === 'number' ? item.type : 'input'
  const value = item.value == null ? '' : String(item.value)

  if (kind === 'daterange') {
    const from = item.from == null ? '' : String(item.from)
    const to = item.to == null ? '' : String(item.to)
    return (
      '<div style="display:flex;align-items:center;gap:4px">' +
      '<div style="flex:1;height:32px;display:flex;align-items:center;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (from ? color : placeholder) + ';font-size:12px">' + esc(from || '开始日期') + '</div>' +
      '<span style="color:' + placeholder + '">~</span>' +
      '<div style="flex:1;height:32px;display:flex;align-items:center;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (to ? color : placeholder) + ';font-size:12px">' + esc(to || '结束日期') + '</div>' +
      '</div>'
    )
  }
  if (kind === 'select') {
    return (
      '<div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px">' +
      '<span>' + esc(value || item.placeholder || '全部') + '</span><span style="color:' + placeholder + ';font-size:9px">▼</span></div>'
    )
  }
  if (kind === 'date') {
    return (
      '<div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px">' +
      '<span>' + esc(value || item.placeholder || '选择日期') + '</span><span style="color:' + placeholder + '">▦</span></div>'
    )
  }
  return (
    '<div style="height:32px;display:flex;align-items:center;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px">' +
    esc(value || item.placeholder || '请输入') + '</div>'
  )
}

export default {
  id: 'comp-filter',
  kind: 'component',
  group: '导航与布局',
  name: '搜索筛选栏',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2.5 3.5h11l-4.2 5v4.2l-2.6 1.3V8.5z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
  size: { w: 980, h: 110 },
  defaultProps: {
    items: [
      { label: '用户名称', type: 'input', placeholder: '请输入用户名称' },
      { label: '手机号码', type: 'input', placeholder: '请输入手机号码' },
      { label: '状态', type: 'select', value: '全部', options: ['全部', '正常', '停用'] },
      { label: '创建时间', type: 'daterange' },
    ],
    searchText: '搜索',
    resetText: '重置',
    expandText: '',
    columns: 4,
  },
  propSchema: [
    { key: 'items', label: '筛选项 JSON', type: 'json' },
    { key: 'columns', label: '每行列数', type: 'number' },
    { key: 'searchText', label: '搜索按钮', type: 'text' },
    { key: 'resetText', label: '重置按钮', type: 'text' },
    { key: 'expandText', label: '展开按钮（留空隐藏）', type: 'text' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const items = Array.isArray(props.items) ? props.items : []
    const columns = Math.max(1, num(props.columns, 4))
    const labelColor = dark ? '#94a3b8' : '#6b7280'

    const cells = items
      .map((item, index) => {
        const label = item && item.label ? item.label : ''
        return (
          '<div style="min-width:0">' +
          (label ? '<div style="font-size:12px;color:' + labelColor + ';margin-bottom:4px">' + field('items.' + index + '.label', label) + '</div>' : '') +
          controlHtml(item || {}, index, theme) +
          '</div>'
        )
      })
      .join('')

    const buttons = [
      props.searchText === '' ? '' : '<span ' + ctrl('button', props.searchText || '搜索', { act: 'local' }) + ' style="height:32px;display:inline-flex;align-items:center;padding:0 16px;border-radius:6px;cursor:pointer;background:#3b6ef5;color:#fff;font-size:12px">' + field('searchText', props.searchText || '搜索') + '</span>',
      props.resetText === '' ? '' : '<span ' + ctrl('button', props.resetText || '重置', { act: 'local' }) + ' style="height:32px;display:inline-flex;align-items:center;padding:0 16px;border-radius:6px;cursor:pointer;border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';color:' + (dark ? '#cbd5e1' : '#374151') + ';font-size:12px;background:' + (dark ? 'rgba(10,24,42,.6)' : '#fff') + '">' + field('resetText', props.resetText || '重置') + '</span>',
      props.expandText ? '<span ' + ctrl('button', props.expandText, { act: 'local' }) + ' style="height:32px;display:inline-flex;align-items:center;padding:0 12px;cursor:pointer;color:#3b6ef5;font-size:12px">' + field('expandText', props.expandText) + '</span>' : '',
    ].join('')

    const layoutW = 100 / columns
    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;gap:10px;padding:12px;overflow:hidden">' +
      '<div style="display:grid;grid-template-columns:repeat(' + columns + ',minmax(0,1fr));gap:10px">' + cells + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center;padding-left:calc(' + layoutW + '% - ' + layoutW + '% + 0px)">' + buttons + '</div>' +
      '</div>',
      {
        bg: dark ? 'rgba(12,32,54,.55)' : '#ffffff',
        border: '1px solid ' + (dark ? 'rgba(120,160,220,.2)' : '#e3e6ec'),
        radius: 8,
      },
    )
  },
}
