import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-columns",
  kind: "component",
  group: "导航与布局",
  name: "分栏",
  size: {"w":340,"h":170},
  defaultProps: {
  "count": 3
},
  propSchema: [
  {
    "key": "count",
    "label": "栏数",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const count = Math.max(1, num(props.count, 3))
    const cols = []
    for (let i = 0; i < count; i += 1) cols.push('<div style="flex:1;border:1px dashed ' + c.border + ';border-radius:6px"></div>')
    return box('<div style="width:100%;height:100%;display:flex;gap:8px">' + cols.join('') + '</div>', {})
  },

}
