import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-taggroup",
  kind: "component",
  group: "数据展示",
  name: "标签组",
  size: {"w":260,"h":34},
  defaultProps: {
  "tags": [
    "标签一",
    "标签二",
    "标签三"
  ]
},
  propSchema: [
  {
    "key": "tags",
    "label": "标签 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const tags = Array.isArray(props.tags) ? props.tags : []
    return box('<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;height:100%">' + tags.map((t, i) => '<span style="padding:2px 8px;border-radius:6px;background:' + (c.dark ? 'rgba(120,170,230,.16)' : '#f0f3fa') + ';color:' + c.body + ';font-size:12px">' + field('tags.' + i, t) + '</span>').join('') + '</div>', {})
  },

}
