import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-carousel",
  kind: "component",
  group: "大屏装饰",
  name: "轮播占位",
  size: {"w":380,"h":210},
  defaultProps: {
  "items": [
    "幻灯片一",
    "幻灯片二",
    "幻灯片三"
  ]
},
  propSchema: [
  {
    "key": "items",
    "label": "幻灯片 JSON",
    "type": "json"
  }
],
  render: function (props) { const items = Array.isArray(props.items) ? props.items : []; const dots = items.map((it, i) => '<span style="width:7px;height:7px;border-radius:50%;background:' + (i === 0 ? '#fff' : 'rgba(255,255,255,.5)') + '"></span>').join(''); return box('<div style="width:100%;height:100%;position:relative;border-radius:8px;background:linear-gradient(135deg,#123a63,#0a1c33);color:#cfe8ff;display:flex;align-items:center;justify-content:center;font-size:14px">' + field('items.0', items[0] || '幻灯片') + '<div style="position:absolute;bottom:8px;display:flex;gap:6px">' + dots + '</div></div>', {}) },
}
