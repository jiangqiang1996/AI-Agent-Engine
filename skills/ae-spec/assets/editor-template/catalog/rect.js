import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-rect",
  kind: "component",
  group: "基础",
  name: "矩形",
  size: {"w":180,"h":100},
  defaultProps: {
  "text": "矩形",
  "style": {
    "bg": "#eef3ff",
    "border": "1px solid #3b6ef5",
    "radius": 6,
    "color": "#1f2430"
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
  },
  {
    "key": "style.radius",
    "label": "圆角",
    "type": "number"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-align:center;padding:6px;background:' + cssValue(props.style && props.style.bg, '#eef3ff') + ';border:1px solid #3b6ef5;border-radius:' + num(props.style && props.style.radius, 6) + 'px">' + field('text', props.text) + '</div>', { radius: num(props.style && props.style.radius, 6) }) },
}
