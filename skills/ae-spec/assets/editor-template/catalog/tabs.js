import { esc, num, fmt, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-tabs",
  kind: "component",
  group: "导航与布局",
  name: "标签页",
  size: {"w":320,"h":42},
  defaultProps: {
  "items": [
    "标签一",
    "标签二",
    "标签三"
  ],
  "active": 0
},
  propSchema: [
  {
    "key": "items",
    "label": "标签",
    "type": "list",
    "addLabel": "＋ 添加标签",
    "item": { "type": "text" }
  },
  {
    "key": "active",
    "label": "选中索引",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    const active = num(props.active, 0)
    return box('<div style="width:100%;height:100%;display:flex;align-items:flex-end;border-bottom:1px solid ' + c.line + '">' + items.map((it, i) => '<div ' + ctrl('tab', it, { act: 'toggle', toggle: 'group', group: 'tabs', active: i === active }) + ' style="padding:8px 12px;cursor:pointer;font-size:' + num(props.style && props.style.fs, 13) + 'px;' + (i === active ? 'color:' + c.accent + ';border-bottom:2px solid ' + c.accent + ';font-weight:600' : 'color:' + c.muted) + '">' + field('items.' + i, it) + '</div>').join('') + '</div>', {})
  },

}
