import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-clock",
  kind: "component",
  group: "大屏装饰",
  name: "时钟/时间",
  size: {"w":190,"h":50},
  defaultProps: {
  "format": "HH:mm:ss"
},
  propSchema: [
  {
    "key": "format",
    "label": "格式",
    "type": "select",
    "options": [
      "HH:mm:ss",
      "HH:mm"
    ]
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-family:ui-monospace,Consolas,monospace;font-size:26px;letter-spacing:3px;color:#7fd6ff;text-shadow:0 0 12px rgba(80,180,255,.6)">' + (props.format === 'HH:mm' ? '09:41' : '09:41:07') + '</div>', {}) },
}
