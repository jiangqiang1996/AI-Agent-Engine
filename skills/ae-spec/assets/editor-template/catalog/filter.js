import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 搜索筛选栏：真实后台列表页的第一屏。
 * fields 支持 input / select / date / daterange / number，右侧放「搜索 / 重置 / 展开」按钮。
 */

const WIDTH_MAP = { sm: 150, md: 200, lg: 260 }

function controlHtml(item, index, theme, native) {
  const dark = theme === 'dark'
  const border = '1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d0d7e6')
  const bg = dark ? 'rgba(10,24,42,.7)' : '#ffffff'
  const color = dark ? '#cbd5e1' : '#374151'
  const placeholder = dark ? '#64748b' : '#9aa4b2'
  const kind = item.type === 'select' || item.type === 'date' || item.type === 'daterange' || item.type === 'number' ? item.type : 'input'
  const value = item.value == null ? '' : String(item.value)

  if (native) {
    const base = 'width:100%;box-sizing:border-box;height:32px;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + color + ';font-size:12px;font-family:inherit;outline:none'
    if (kind === 'daterange') {
      return '<div style="display:flex;align-items:center;gap:4px"><input type="date" style="flex:1;' + base + '"><span style="color:' + placeholder + '">~</span><input type="date" style="flex:1;' + base + '"></div>'
    }
    if (kind === 'select') {
      const options = Array.isArray(item.options) ? item.options : []
      return '<select style="' + base + '">' + options.map((option) => '<option' + (String(option) === value ? ' selected' : '') + '>' + esc(option) + '</option>').join('') + '</select>'
    }
    if (kind === 'date') return '<input type="date" value="' + esc(value) + '" style="' + base + '">'
    return '<input type="' + (kind === 'number' ? 'number' : 'text') + '" placeholder="' + esc(item.placeholder || '请输入') + '"' + (value ? ' value="' + esc(value) + '"' : '') + ' style="' + base + '">'
  }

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

/** 筛选栏布局：画布 mock 与导出的真实控件共用同一套栅格 */
function renderFilter(props, ctx, native) {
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
        (label ? '<div style="font-size:12px;color:' + labelColor + ';margin-bottom:4px">' + (native ? esc(label) : field('items.' + index + '.label', label)) + '</div>' : '') +
        controlHtml(item || {}, index, theme, native) +
        '</div>'
      )
    })
    .join('')

  const action = (key, text, style) => {
    if (text === '') return ''
    const nativeStyle = 'height:32px;display:inline-flex;align-items:center;padding:0 16px;border-radius:6px;cursor:pointer;font-family:inherit;font-size:12px;' + style
    return native
      ? '<button type="button" ' + ctrl('button', text, { act: 'local' }) + ' style="' + nativeStyle + '">' + esc(text) + '</button>'
      : '<span ' + ctrl('button', text, { act: 'local' }) + ' style="' + nativeStyle + '">' + field(key, text) + '</span>'
  }

  const buttons = [
    action('searchText', props.searchText === '' ? '' : (props.searchText || '搜索'), 'background:#3b6ef5;color:#fff;border:0'),
    action('resetText', props.resetText === '' ? '' : (props.resetText || '重置'), 'border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';color:' + (dark ? '#cbd5e1' : '#374151') + ';background:' + (dark ? 'rgba(10,24,42,.6)' : '#fff')),
    action('expandText', props.expandText || '', 'border:0;color:#3b6ef5;background:transparent'),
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
    {
      key: 'items',
      label: '筛选项',
      type: 'list',
      addLabel: '＋ 添加筛选项',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '标签', type: 'text' },
          { key: 'type', label: '类型', type: 'select', options: ['input', 'select', 'daterange'] },
          { key: 'placeholder', label: '占位文字', type: 'text' },
          { key: 'value', label: '默认值', type: 'text' },
          { key: 'options', label: '选项', type: 'list', item: { type: 'text' } },
        ],
      },
    },
    { key: 'columns', label: '每行列数', type: 'number' },
    { key: 'searchText', label: '搜索按钮', type: 'text' },
    { key: 'resetText', label: '重置按钮', type: 'text' },
    { key: 'expandText', label: '展开按钮（留空隐藏）', type: 'text' },
  ],
  render(props, ctx) {
    return renderFilter(props, ctx, false)
  },
  /** 导出开发工程：筛选项与按钮是真实控件 */
  interactive(props, ctx) {
    return renderFilter(props, ctx, true)
  },
}
