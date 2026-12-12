import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-divider",
  kind: "component",
  group: "基础",
  name: "分割线",
  size: {"w":260,"h":12},
  defaultProps: {
  "color": "#dfe3ea"
},
  propSchema: [
  {
    "key": "color",
    "label": "颜色",
    "type": "color"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center"><div style="width:100%;border-top:1px solid ' + cssValue(props.color, '#dfe3ea') + '"></div></div>', {}) },
}
