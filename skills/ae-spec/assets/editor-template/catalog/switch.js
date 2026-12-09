import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-switch",
  kind: "component",
  group: "表单",
  name: "开关",
  size: {"w":170,"h":34},
  defaultProps: {
  "label": "开关",
  "checked": true
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "checked",
    "label": "开启",
    "type": "boolean"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:8px;font-size:13px;color:' + c.body + '"><span style="width:34px;height:18px;border-radius:9px;background:' + (props.checked ? '#3b6ef5' : (c.dark ? '#334155' : '#c3cbd9')) + ';position:relative;display:inline-block"><span style="position:absolute;top:2px;left:' + (props.checked ? '18px' : '2px') + ';width:14px;height:14px;border-radius:50%;background:#fff"></span></span>' + field('label', props.label) + '</div>', {})
  },
  /** 导出开发工程：真实开关（原生复选框） */
  interactive: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<label style="width:100%;height:100%;display:flex;align-items:center;gap:8px;font-size:13px;color:' + c.body + ';cursor:pointer"><input type="checkbox"' + (props.checked ? ' checked' : '') + ' style="width:16px;height:16px;accent-color:#3b6ef5">' + esc(props.label || '') + '</label>', {})
  },

}
