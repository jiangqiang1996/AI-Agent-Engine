import { esc, num, fmt, field, box, colorsOf, ctrl } from './_helpers.js'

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
    "label": "路径",
    "type": "list",
    "addLabel": "＋ 添加路径节点",
    "item": { "type": "text" }
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:6px">' + items.map((it, i) => '<span ' + ctrl('link', it, i === items.length - 1 ? { act: 'local' } : { act: 'nav' }) + ' style="font-size:12px;cursor:pointer;color:' + (i === items.length - 1 ? c.ink : c.muted) + '">' + field('items.' + i, it) + '</span>').join('<span style="color:' + c.faint + '">/</span>') + '</div>', {})
  },

}
