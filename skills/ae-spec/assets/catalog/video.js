import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-video",
  kind: "component",
  group: "大屏装饰",
  name: "视频占位",
  size: {"w":380,"h":210},
  defaultProps: {
  "label": "视频"
},
  propSchema: [
  {
    "key": "label",
    "label": "文字",
    "type": "text"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;position:relative;border:1px solid rgba(80,180,255,.35);border-radius:8px;background:#0a1c33;display:flex;align-items:center;justify-content:center;color:#6fb6e6"><span style="font-size:30px">▶</span><span style="position:absolute;bottom:8px;left:10px;font-size:12px">' + field('label', props.label) + '</span></div>', {}) },
}
