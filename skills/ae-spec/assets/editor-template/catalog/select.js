import { esc, num, fmt, field, box, colorsOf, ctrl, nativeField, nativeLabel } from './_helpers.js'

export default {
  id: "comp-select",
  kind: "component",
  group: "表单",
  name: "下拉选择",
  size: {"w":220,"h":60},
  defaultProps: {
  "label": "下拉选择",
  "value": "选项一",
  "options": [
    "选项一",
    "选项二",
    "选项三"
  ]
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "options",
    "label": "选项 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const options = Array.isArray(props.options) ? props.options : []
    const value = props.value || options[0] || ''
    const optionHtml = options.map((option) =>
      '<div ' + ctrl('option', option, { act: 'toggle', toggle: 'group', group: 'select-options', active: option === value }) +
      ' data-option-value="' + esc(option) + '" data-close-panel="select-options" style="padding:6px 10px;border-radius:5px;cursor:pointer;font-size:12px;color:' + c.body + '">' + esc(option) + '</div>',
    ).join('')
    return box('<div style="width:100%"><div style="font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + field('label', props.label) + '</div>' +
      '<div style="position:relative">' +
      '<div ' + ctrl('button', props.label, { act: 'toggle', toggle: 'open', panel: 'select-options', open: false }) + ' style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border:1px solid ' + c.border + ';border-radius:7px;cursor:pointer;font-size:13px;background:' + c.field + ';color:' + c.ink + '"><span data-select-value>' + esc(value) + '</span><span style="color:' + c.faint + '">▾</span></div>' +
      '<div data-ctrl-panel="select-options" hidden style="position:absolute;left:0;right:0;top:36px;z-index:3;padding:4px;border:1px solid ' + c.border + ';border-radius:7px;background:' + c.field + ';box-shadow:0 10px 24px rgba(15,23,42,.16)">' + optionHtml + '</div>' +
      '</div></div>', {})
  },
  /** 导出开发工程：真实的下拉选择 */
  interactive: function (props, ctx) {
    const options = Array.isArray(props.options) ? props.options : []
    const value = props.value || options[0] || ''
    const optionHtml = options.map((option) => '<option' + (option === value ? ' selected' : '') + '>' + esc(option) + '</option>').join('')
    return box('<div style="width:100%">' + nativeLabel(ctx, props.label) + '<select style="' + nativeField(ctx) + '">' + optionHtml + '</select></div>', {})
  },

}
