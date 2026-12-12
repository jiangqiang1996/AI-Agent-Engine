import { esc, num, fmt, field, box, cssValue } from './_helpers.js'

export default {
  id: "comp-icon",
  kind: "component",
  group: "基础",
  name: "图标占位",
  size: {"w":44,"h":44},
  defaultProps: {
  "text": "★",
  "style": {
    "fs": 26,
    "color": "#3b6ef5"
  }
},
  propSchema: [
  {
    "key": "text",
    "label": "字符",
    "type": "text"
  },
  {
    "key": "style.fs",
    "label": "字号",
    "type": "number"
  },
  {
    "key": "style.color",
    "label": "颜色",
    "type": "color"
  }
],
  render: function (props) { return box('<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:' + num(props.style && props.style.fs, 26) + 'px;color:' + cssValue(props.style && props.style.color, '#3b6ef5') + '">' + field('text', props.text) + '</div>', props.style) },
}
