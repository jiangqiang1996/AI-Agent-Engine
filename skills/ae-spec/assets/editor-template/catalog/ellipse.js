import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-ellipse",
  kind: "component",
  group: "基础",
  name: "圆",
  size: {"w":120,"h":120},
  defaultProps: {
  "text": "圆",
  "style": {
    "bg": "#e8f0ff",
    "border": "1px solid #3b6ef5"
  }
},
  propSchema: [
  {
    "key": "text",
    "label": "文本",
    "type": "text"
  },
  {
    "key": "style.bg",
    "label": "填充",
    "type": "color"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-align:center;padding:6px;background:' + cssValue(props.style && props.style.bg, '#e8f0ff') + ';border:1px solid #3b6ef5;border-radius:50%">' + field('text', props.text) + '</div>', {}) },
}
