import { esc, num, fmt, field, box, colorsOf, nativeField, nativeLabel } from './_helpers.js'

export default {
  id: "comp-input",
  kind: "component",
  group: "表单",
  name: "输入框",
  size: {"w":240,"h":60},
  defaultProps: {
  "label": "输入框",
  "placeholder": "请输入内容"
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
    return box('<div style="width:100%"><div style="font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + field('label', props.label) + '</div><div style="height:32px;display:flex;align-items:center;padding:0 10px;border:1px solid ' + c.border + ';border-radius:7px;color:' + c.faint + ';background:' + c.field + ';font-size:13px">' + field('placeholder', props.placeholder) + '</div></div>', {})
  },
  /** 导出开发工程：真实的单行输入框 */
  interactive: function (props, ctx) {
    return box('<div style="width:100%">' + nativeLabel(ctx, props.label) + '<input type="text" placeholder="' + esc(props.placeholder || '') + '" style="' + nativeField(ctx) + '"></div>', {})
  },

}
