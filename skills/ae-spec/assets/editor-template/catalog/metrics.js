import { esc, num, fmt, objects, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-metrics",
  kind: "component",
  group: "数据展示",
  name: "统计指标组",
  size: {"w":320,"h":96},
  defaultProps: {
  "items": [
    {
      "label": "转化率",
      "value": "3.2",
      "unit": "%"
    },
    {
      "label": "客单价",
      "value": "268",
      "unit": "元"
    },
    {
      "label": "复购率",
      "value": "41",
      "unit": "%"
    }
  ]
},
  propSchema: [
  {
    "key": "items",
    "label": "指标",
    "type": "list",
    "addLabel": "＋ 添加指标",
    "item": {
      "type": "object",
      "fields": [
        { "key": "label", "label": "名称", "type": "text" },
        { "key": "value", "label": "数值", "type": "text" },
        { "key": "unit", "label": "单位", "type": "text" }
      ]
    }
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    const cells = items.map((m, i) => { const item = m && typeof m === 'object' ? m : {}; return '<div style="flex:1;text-align:center;padding:6px"><div style="font-size:18px;font-weight:700;color:' + c.ink + '">' + field('items.' + i + '.value', item.value) + '<span style="font-size:11px;opacity:.7">' + esc(item.unit || '') + '</span></div><div style="font-size:12px;color:' + c.muted + '">' + field('items.' + i + '.label', item.label) + '</div></div>' })
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;border:1px solid ' + c.line + ';border-radius:10px;background:' + c.panel + '">' + cells.join('<div style="width:1px;height:60%;background:' + c.softLine + '"></div>') + '</div>', {})
  },

}
