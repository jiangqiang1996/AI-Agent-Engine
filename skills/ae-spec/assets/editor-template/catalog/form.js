import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 表单区块：把多个字段按栅格排好，是「新增/编辑弹窗」与「详情表单页」的主体。
 * fields 支持 text / password / number / select / textarea / date / switch / radio / checkbox / upload。
 */

const LABEL_STYLE = 'font-size:12px;margin-bottom:4px;display:block'

function fieldControl(field, index, theme, native, group) {
  const dark = theme === 'dark'
  const border = '1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6')
  const bg = dark ? 'rgba(10,24,42,.7)' : '#ffffff'
  const color = dark ? '#cbd5e1' : '#374151'
  const placeholder = dark ? '#64748b' : '#9aa4b2'
  const value = field.value == null ? '' : String(field.value)
  const type = field.type || 'text'

  if (native) return nativeControl(field, index, theme, group)

  if (type === 'textarea') {
    return '<div style="min-height:' + num(field.rows, 3) * 22 + 'px;padding:8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px;line-height:1.6">' +
      (value ? esc(value) : esc(field.placeholder || '请输入')) + '</div>'
  }
  if (type === 'select') {
    return '<div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px">' +
      '<span>' + esc(value || field.placeholder || '请选择') + '</span><span style="color:' + placeholder + ';font-size:9px">▼</span></div>'
  }
  if (type === 'date') {
    return '<div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px">' +
      '<span>' + esc(value || field.placeholder || '选择日期') + '</span><span style="color:' + placeholder + '">▦</span></div>'
  }
  if (type === 'switch') {
    return '<div style="height:32px;display:flex;align-items:center;gap:6px;font-size:12px;color:' + color + '">' +
      '<span style="width:34px;height:18px;border-radius:9px;background:' + (field.value ? '#3b6ef5' : dark ? '#334155' : '#c3cbd9') + ';position:relative;display:inline-block">' +
      '<span style="position:absolute;top:2px;left:' + (field.value ? '18px' : '2px') + ';width:14px;height:14px;border-radius:50%;background:#fff"></span></span>' +
      esc(field.checkedText || '启用') + '</div>'
  }
  if (type === 'radio' || type === 'checkbox') {
    const options = Array.isArray(field.options) ? field.options : []
    const selected = Array.isArray(field.value) ? field.value.map(String) : [String(field.value ?? '')]
    return '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-height:32px">' + options.map((option) => {
      const on = selected.includes(String(option))
      const shape = type === 'radio'
        ? 'width:13px;height:13px;border-radius:50%;border:1px solid ' + (on ? '#3b6ef5' : dark ? '#4b5563' : '#c3cbd9') + ';display:inline-flex;align-items:center;justify-content:center'
        : 'width:13px;height:13px;border-radius:3px;border:1px solid ' + (on ? '#3b6ef5' : dark ? '#4b5563' : '#c3cbd9') + ';background:' + (on ? '#3b6ef5' : 'transparent') + ';color:#fff;font-size:9px;display:inline-flex;align-items:center;justify-content:center'
      const inner = type === 'radio' ? (on ? '<span style="width:5px;height:5px;border-radius:50%;background:#3b6ef5"></span>' : '') : (on ? '✓' : '')
      return '<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:' + color + '"><span style="' + shape + '">' + inner + '</span>' + esc(option) + '</span>'
    }).join('') + '</div>'
  }
  if (type === 'upload') {
    return '<div style="height:' + num(field.height, 72) + 'px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:1px dashed ' + (dark ? 'rgba(120,160,220,.4)' : '#b6c0d1') + ';border-radius:6px;background:' + (dark ? 'rgba(10,24,42,.4)' : '#fbfcfe') + ';color:' + placeholder + ';font-size:12px">' +
      '<span style="font-size:16px">⬆</span><span>' + esc(field.placeholder || '点击或拖拽上传') + '</span></div>'
  }
  if (type === 'password') {
    return '<div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + placeholder + ';font-size:12px">' +
      '<span>' + esc(value || field.placeholder || '请输入') + '</span><span>👁</span></div>'
  }
  return '<div style="height:32px;display:flex;align-items:center;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + (value ? color : placeholder) + ';font-size:12px">' +
    esc(value || field.placeholder || '请输入') + '</div>'
}

/** 导出开发工程：按字段类型输出真实的原生控件 */
function nativeControl(field, index, theme, group) {
  const dark = theme === 'dark'
  const border = '1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6')
  const bg = dark ? 'rgba(10,24,42,.7)' : '#ffffff'
  const color = dark ? '#cbd5e1' : '#374151'
  const value = field.value == null ? '' : String(field.value)
  const type = field.type || 'text'
  const base = 'width:100%;box-sizing:border-box;height:32px;padding:0 8px;border:' + border + ';border-radius:6px;background:' + bg + ';color:' + color + ';font-size:12px;font-family:inherit;outline:none;'

  if (type === 'textarea') {
    return '<textarea placeholder="' + esc(field.placeholder || '请输入') + '" style="' + base + 'height:' + num(field.rows, 3) * 22 + 'px;padding:8px;line-height:1.6;resize:vertical">' + esc(value) + '</textarea>'
  }
  if (type === 'select') {
    const options = Array.isArray(field.options) ? field.options : []
    return '<select style="' + base + '">' + options.map((option) => '<option' + (String(option) === value ? ' selected' : '') + '>' + esc(option) + '</option>').join('') + '</select>'
  }
  if (type === 'date') {
    return '<input type="date" value="' + esc(value) + '" style="' + base + '">'
  }
  if (type === 'switch') {
    return '<label style="height:32px;display:flex;align-items:center;gap:6px;font-size:12px;color:' + color + ';cursor:pointer"><input type="checkbox"' + (field.value ? ' checked' : '') + ' style="width:16px;height:16px;accent-color:#3b6ef5">' + esc(field.checkedText || '启用') + '</label>'
  }
  if (type === 'radio' || type === 'checkbox') {
    const options = Array.isArray(field.options) ? field.options : []
    const selected = Array.isArray(field.value) ? field.value.map(String) : [String(field.value ?? '')]
    const name = (group || 'form') + '-' + index
    return '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-height:32px">' + options.map((option, optionIndex) =>
      '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:' + color + '"><input type="' + type + '" name="' + esc(name + '-' + optionIndex) + '" value="' + esc(option) + '"' + (selected.includes(String(option)) ? ' checked' : '') + ' style="accent-color:#3b6ef5">' + esc(option) + '</label>',
    ).join('') + '</div>'
  }
  if (type === 'upload') {
    return '<input type="file" style="width:100%;font-size:12px;color:' + color + '">'
  }
  if (type === 'password') {
    return '<input type="password" placeholder="' + esc(field.placeholder || '请输入') + '" style="' + base + '">'
  }
  const inputType = type === 'number' ? 'number' : 'text'
  return '<input type="' + inputType + '" placeholder="' + esc(field.placeholder || '请输入') + '"' + (value ? ' value="' + esc(value) + '"' : '') + ' style="' + base + '">'
}

/** 表单区块布局：画布 mock 与导出的真实控件共用同一套栅格 */
function renderForm(props, ctx, native) {
  const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
  const dark = theme === 'dark'
  const items = Array.isArray(props.items) ? props.items : []
  const columns = Math.max(1, num(props.columns, 2))
  const labelColor = dark ? '#94a3b8' : '#52606d'
  const group = 'form-' + String((ctx && ctx.elementId) || 'element')

  const cells = items
    .map((item, index) => {
      const span = Math.max(1, Math.min(columns, num(item && item.span, 1)))
      const label = item && item.label ? item.label : ''
      const required = item && item.required ? '<span style="color:#dc2626;margin-right:2px">*</span>' : ''
      const labelHtml = label
        ? '<label style="' + LABEL_STYLE + ';color:' + labelColor + '">' + required + (native ? esc(label) : field('items.' + index + '.label', label)) + '</label>'
        : ''
      return (
        '<div style="grid-column:span ' + span + ';min-width:0">' +
        labelHtml +
        fieldControl(item || {}, index, theme, native, group) +
        (item && item.help ? '<div style="font-size:11px;color:' + (dark ? '#64748b' : '#9aa4b2') + ';margin-top:3px">' + esc(item.help) + '</div>' : '') +
        '</div>'
      )
    })
    .join('')

  const action = (text, primary) => {
    const style = 'height:32px;display:inline-flex;align-items:center;padding:0 18px;border-radius:6px;cursor:pointer;font-size:12px;font-family:inherit;' +
      (primary
        ? 'background:#3b6ef5;color:#fff;border:0'
        : 'border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';color:' + (dark ? '#cbd5e1' : '#374151') + ';background:transparent')
    return native
      ? '<button type="button" ' + ctrl('button', text, { act: 'nav' }) + ' style="' + style + '">' + esc(text) + '</button>'
      : '<span ' + ctrl('button', text, { act: 'nav' }) + ' style="' + style + '">' + field(primary ? 'okText' : 'cancelText', text) + '</span>'
  }

  const footer = props.showFooter === false
    ? ''
    : '<div style="display:flex;justify-content:flex-end;gap:8px;padding-top:12px;border-top:1px solid ' + (dark ? 'rgba(120,160,220,.18)' : '#eef1f6') + '">' +
      action(props.cancelText || '取消', false) +
      action(props.okText || '确定', true) +
      '</div>'

  return box(
    '<div style="width:100%;height:100%;display:flex;flex-direction:column;gap:12px;padding:14px;overflow:auto">' +
    '<div style="display:grid;grid-template-columns:repeat(' + columns + ',minmax(0,1fr));gap:12px">' + cells + '</div>' +
    (footer ? '<div style="margin-top:auto">' + footer + '</div>' : '') +
    '</div>',
    {
      bg: dark ? 'rgba(12,32,54,.5)' : '#ffffff',
      border: '1px solid ' + (dark ? 'rgba(120,160,220,.2)' : '#e3e6ec'),
      radius: 8,
    },
  )
}

export default {
  id: 'comp-form',
  kind: 'component',
  group: '表单',
  name: '表单区块',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2.5" y="3" width="11" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M5 6h6M5 8.5h6M5 11h3" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 560, h: 360 },
  defaultProps: {
    items: [
      { label: '用户名称', type: 'text', placeholder: '请输入登录账号', required: true, span: 1 },
      { label: '用户昵称', type: 'text', placeholder: '请输入昵称', required: true, span: 1 },
      { label: '手机号码', type: 'text', placeholder: '请输入手机号码', span: 1 },
      { label: '邮箱', type: 'text', placeholder: '请输入邮箱', span: 1 },
      { label: '归属部门', type: 'select', value: '研发部门', options: ['总裁办', '研发部门', '产品部门'], span: 1 },
      { label: '岗位', type: 'select', value: '普通员工', options: ['普通员工', '部门主管'], span: 1 },
      { label: '性别', type: 'radio', value: '男', options: ['男', '女', '未知'], span: 1 },
      { label: '账号启用', type: 'switch', value: true, span: 1 },
      { label: '备注', type: 'textarea', placeholder: '请输入备注信息', span: 2 },
    ],
    columns: 2,
    labelWidth: 0,
    showFooter: true,
    cancelText: '取消',
    okText: '确定',
  },
  propSchema: [
    { key: 'items', label: '字段 JSON', type: 'json' },
    { key: 'columns', label: '列数', type: 'number' },
    { key: 'showFooter', label: '显示底部按钮', type: 'boolean', group: '显示' },
    { key: 'cancelText', label: '取消按钮', type: 'text', group: '显示' },
    { key: 'okText', label: '确定按钮', type: 'text', group: '显示' },
  ],
  render(props, ctx) {
    return renderForm(props, ctx, false)
  },
  /** 导出开发工程：表单字段是真实的原生控件 */
  interactive(props, ctx) {
    return renderForm(props, ctx, true)
  },
}
