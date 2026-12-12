import { esc, num, fmt, field, box, colorsOf, cssValue } from './_helpers.js'

export default {
  id: "comp-text",
  kind: "component",
  group: "基础",
  name: "正文",
  size: {"w":280,"h":56},
  defaultProps: {
  "text": "正文内容",
  "style": {
    "fs": 14,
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
    // 显式设了颜色才用，否则跟随页面底色
    const color = cssValue(props.style && props.style.color, c.body)
    const s = props.style || {}
    return box(
      '<div style="width:100%;font-size:' + num(s.fs, 14) + 'px;line-height:1.6;color:' + color + ';white-space:pre-wrap">' + field('text', props.text) + '</div>',
      { fs: s.fs, weight: s.weight },
    )
  },

}
