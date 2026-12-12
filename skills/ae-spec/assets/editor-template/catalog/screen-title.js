import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-screen-title",
  kind: "component",
  group: "大屏装饰",
  name: "标题栏",
  size: {"w":560,"h":70},
  defaultProps: {
  "text": "数据可视化大屏",
  "sub": "DATA DASHBOARD",
  "style": {
    "color": "#7fd6ff"
  }
},
  propSchema: [
  {
    "key": "text",
    "label": "主标题",
    "type": "text"
  },
  {
    "key": "sub",
    "label": "副标题",
    "type": "text"
  },
  {
    "key": "style.color",
    "label": "颜色",
    "type": "color"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px"><div style="font-size:30px;font-weight:700;letter-spacing:2px;color:' + cssValue(props.style && props.style.color, '#7fd6ff') + ';text-shadow:0 0 14px rgba(80,180,255,.6)">' + field('text', props.text) + '</div><div style="font-size:12px;letter-spacing:4px;color:#5aa7d8;text-transform:uppercase">' + field('sub', props.sub) + '</div></div>', {}) },
}
