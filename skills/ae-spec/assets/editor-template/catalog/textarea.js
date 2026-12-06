import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-textarea",
  kind: "component",
  group: "表单",
  name: "文本域",
  size: {"w":240,"h":96},
  defaultProps: {
  "label": "文本域",
  "placeholder": "多行输入"
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "placeholder",
    "label": "占位",
    "type": "text"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<div style="width:100%;height:100%"><div style="font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + field('label', props.label) + '</div><div style="height:100%;min-height:48px;padding:8px 10px;border:1px solid ' + c.border + ';border-radius:7px;color:' + c.faint + ';background:' + c.field + ';font-size:13px;box-sizing:border-box">' + field('placeholder', props.placeholder) + '</div></div>', {})
  },

}
