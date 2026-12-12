import { esc, num, fmt, objects, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-timeline",
  kind: "component",
  group: "数据展示",
  name: "时间线",
  itemLayout: "column",
  size: {"w":300,"h":170},
  defaultProps: {
  "items": [
    {
      "time": "09:00",
      "text": "创建订单"
    },
    {
      "time": "10:30",
      "text": "完成支付"
    },
    {
      "time": "11:15",
      "text": "商品出库"
    }
  ]
},
  propSchema: [
  {
    "key": "items",
    "label": "节点 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    const dot = c.dark ? '#58c8ff' : '#3b6ef5'
    const rows = items.map((it, i) => { const item = it && typeof it === 'object' ? it : {}; return '<div style="display:flex;gap:8px;padding:4px 0"><div style="width:8px;height:8px;border-radius:50%;background:' + dot + ';margin-top:5px"></div><div style="font-size:12px;color:' + c.faint + ';width:42px">' + esc(item.time || '') + '</div><div style="font-size:13px;color:' + c.body + '">' + field('items.' + i + '.text', item.text) + '</div></div>' })
    return box('<div style="width:100%">' + rows.join('') + '</div>', {})
  },

}
