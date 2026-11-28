import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-map",
  kind: "component",
  group: "大屏装饰",
  name: "地图占位",
  size: {"w":380,"h":250},
  defaultProps: {
  "label": "地图"
},
  propSchema: [
  {
    "key": "label",
    "label": "文字",
    "type": "text"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;position:relative;border:1px solid rgba(80,180,255,.35);border-radius:8px;background:radial-gradient(circle at 50% 55%,#123a63,#0a1c33);display:flex;align-items:center;justify-content:center;color:#6fb6e6;font-size:13px;letter-spacing:2px">' + field('label', props.label) + '</div>', {}) },
}
