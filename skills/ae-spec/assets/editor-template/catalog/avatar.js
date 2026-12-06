import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-avatar",
  kind: "component",
  group: "数据展示",
  name: "头像",
  size: {"w":56,"h":56},
  defaultProps: {
  "text": "A"
},
  propSchema: [
  {
    "key": "text",
    "label": "字符",
    "type": "text"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#3b6ef5;color:#fff;font-weight:600;font-size:18px">' + field('text', props.text) + '</div>', {}) },
}
