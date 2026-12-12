import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-line",
  kind: "component",
  group: "基础",
  name: "线",
  size: {"w":180,"h":12},
  defaultProps: {
  "text": "",
  "color": "#3b6ef5",
  "thickness": 2
},
  propSchema: [
  {
    "key": "color",
    "label": "颜色",
    "type": "color"
  },
  {
    "key": "thickness",
    "label": "粗细",
    "type": "number"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center"><div style="width:100%;border-top:' + num(props.thickness, 2) + 'px solid ' + cssValue(props.color, '#3b6ef5') + '"></div></div>', {}) },
}
