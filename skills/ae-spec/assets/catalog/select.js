import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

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
    return box('<div style="width:100%"><div style="font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + field('label', props.label) + '</div><div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border:1px solid ' + c.border + ';border-radius:7px;font-size:13px;background:' + c.field + ';color:' + c.ink + '"><span>' + esc(props.value || (props.options || [])[0] || '') + '</span><span style="color:' + c.faint + '">▾</span></div></div>', {})
  },

}
