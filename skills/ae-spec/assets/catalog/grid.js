import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-grid",
  kind: "component",
  group: "导航与布局",
  name: "栅格容器",
  size: {"w":340,"h":220},
  defaultProps: {
  "cols": 4,
  "rows": 3
},
  propSchema: [
  {
    "key": "cols",
    "label": "列数",
    "type": "number"
  },
  {
    "key": "rows",
    "label": "行数",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const cols = num(props.cols, 4), rows = num(props.rows, 3)
    const cells = []
    for (let i = 0; i < cols * rows; i += 1) cells.push('<div style="border:1px dashed ' + c.border + ';border-radius:6px"></div>')
    return box('<div style="width:100%;height:100%;display:grid;grid-template-columns:repeat(' + cols + ',1fr);grid-auto-rows:1fr;gap:6px">' + cells.join('') + '</div>', {})
  },

}
