import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-arrow",
  kind: "component",
  group: "基础",
  name: "箭头",
  size: {"w":180,"h":12},
  defaultProps: {
  "color": "#3b6ef5"
},
  propSchema: [
  {
    "key": "color",
    "label": "颜色",
    "type": "color"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;position:relative"><div style="position:absolute;left:0;right:12px;top:50%;border-top:2px solid ' + cssValue(props.color, '#3b6ef5') + '"></div><div style="position:absolute;right:0;top:50%;transform:translateY(-50%);width:0;height:0;border:9px solid transparent;border-left-color:' + cssValue(props.color, '#3b6ef5') + '"></div></div>', {}) },
}
