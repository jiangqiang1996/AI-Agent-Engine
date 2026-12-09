import { esc, num, fmt, field, box, colorsOf, nativeLabel } from './_helpers.js'

export default {
  id: "comp-checkbox",
  kind: "component",
  group: "表单",
  name: "复选",
  size: {"w":200,"h":78},
  defaultProps: {
  "label": "复选",
  "values": [
    "选项 A"
  ],
  "options": [
    "选项 A",
    "选项 B"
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
  },
  {
    "key": "values",
    "label": "选中 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const options = Array.isArray(props.options) ? props.options : []
    const values = Array.isArray(props.values) ? props.values : []
    const rows = options.map((o) => { const on = values.indexOf(o) >= 0; return '<label style="display:flex;align-items:center;gap:6px;font-size:13px;color:' + c.body + '"><span style="width:14px;height:14px;border-radius:3px;border:1px solid ' + (on ? '#3b6ef5' : c.border) + ';background:' + (on ? '#3b6ef5' : 'transparent') + ';color:#fff;font-size:10px;display:inline-flex;align-items:center;justify-content:center">' + (on ? '✓' : '') + '</span>' + esc(o) + '</label>' })
    return box('<div style="width:100%"><div style="font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + field('label', props.label) + '</div><div style="display:flex;flex-direction:column;gap:4px">' + rows.join('') + '</div></div>', {})
  },
  /** 导出开发工程：真实复选框 */
  interactive: function (props, ctx) {
    const c = colorsOf(ctx)
    const options = Array.isArray(props.options) ? props.options : []
    const values = Array.isArray(props.values) ? props.values : []
    const rows = options.map((o) => '<label style="display:flex;align-items:center;gap:6px;font-size:13px;color:' + c.body + '"><input type="checkbox"' + (values.indexOf(o) >= 0 ? ' checked' : '') + ' style="width:14px;height:14px;accent-color:#3b6ef5">' + esc(o) + '</label>')
    return box('<div style="width:100%">' + nativeLabel(ctx, props.label) + '<div style="display:flex;flex-direction:column;gap:4px">' + rows.join('') + '</div></div>', {})
  },

}
