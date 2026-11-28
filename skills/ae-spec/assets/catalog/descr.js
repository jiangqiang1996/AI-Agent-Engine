import { esc, num, fmt, objects, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-descr",
  kind: "component",
  group: "数据展示",
  name: "描述列表",
  size: {"w":320,"h":150},
  defaultProps: {
  "items": [
    {
      "label": "订单号",
      "value": "NO-1001"
    },
    {
      "label": "状态",
      "value": "已支付"
    },
    {
      "label": "金额",
      "value": "¥ 268.00"
    }
  ]
},
  propSchema: [
  {
    "key": "items",
    "label": "条目 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    const rows = items.map((it, i) => { const item = it && typeof it === 'object' ? it : {}; return '<div style="display:flex;gap:8px;font-size:13px;padding:4px 0"><div style="width:88px;color:' + c.muted + '">' + field('items.' + i + '.label', item.label) + '</div><div style="color:' + c.body + '">' + field('items.' + i + '.value', item.value) + '</div></div>' })
    return box('<div style="width:100%">' + rows.join('') + '</div>', {})
  },

}
