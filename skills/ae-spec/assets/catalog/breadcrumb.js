import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-breadcrumb",
  kind: "component",
  group: "导航与布局",
  name: "面包屑",
  size: {"w":320,"h":30},
  defaultProps: {
  "items": [
    "首页",
    "列表",
    "详情"
  ]
},
  propSchema: [
  {
    "key": "items",
    "label": "路径 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:6px">' + items.map((it, i) => '<span style="font-size:12px;color:' + (i === items.length - 1 ? c.ink : c.muted) + '">' + field('items.' + i, it) + '</span>').join('<span style="color:' + c.faint + '">/</span>') + '</div>', {})
  },

}
