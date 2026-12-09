import { esc, num, fmt, field, box, colorsOf, nativeField, nativeLabel } from './_helpers.js'

export default {
  id: "comp-date",
  kind: "component",
  group: "表单",
  name: "日期选择",
  size: {"w":220,"h":60},
  defaultProps: {
  "label": "日期",
  "value": "2026-01-01"
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "value",
    "label": "值",
    "type": "text"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<div style="width:100%"><div style="font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + field('label', props.label) + '</div><div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;border:1px solid ' + c.border + ';border-radius:7px;font-size:13px;background:' + c.field + ';color:' + c.ink + '"><span>' + esc(props.value || '') + '</span><span style="color:' + c.faint + '">▦</span></div></div>', {})
  },
  /** 导出开发工程：真实日期选择 */
  interactive: function (props, ctx) {
    return box('<div style="width:100%">' + nativeLabel(ctx, props.label) + '<input type="date" value="' + esc(props.value || '') + '" style="' + nativeField(ctx) + '"></div>', {})
  },

}
