import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-title",
  kind: "component",
  group: "基础",
  name: "标题",
  size: {"w":260,"h":44},
  defaultProps: {
  "text": "标题",
  "style": {
    "fs": 22,
    "weight": 700,
    "color": ""
  }
},
  propSchema: [
  {
    "key": "text",
    "label": "文本",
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
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<div style="width:100%;display:flex;align-items:center;font-size:' + num(props.style && props.style.fs, 22) + 'px;font-weight:700;' + (props.style && props.style.color ? '' : 'color:' + c.ink + ';') + '">' + field('text', props.text) + '</div>', props.style)
  },

}
