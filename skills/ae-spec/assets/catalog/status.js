import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-status",
  kind: "component",
  group: "数据展示",
  name: "状态灯",
  size: {"w":150,"h":30},
  defaultProps: {
  "status": "ok",
  "label": "运行中"
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "status",
    "label": "状态",
    "type": "select",
    "options": [
      "ok",
      "warn",
      "error",
      "idle"
    ]
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const map = { ok: '#0aa46b', warn: '#ea8a04', error: '#dc2626', idle: '#9aa4b2' }
    const color = map[props.status] || map.idle
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:6px;font-size:13px;color:' + c.body + '"><span style="width:10px;height:10px;border-radius:50%;background:' + color + ';box-shadow:0 0 0 3px ' + color + '22"></span>' + field('label', props.label) + '</div>', {})
  },

}
