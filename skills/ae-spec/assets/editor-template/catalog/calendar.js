import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-calendar",
  kind: "component",
  group: "数据展示",
  name: "日历占位",
  size: {"w":300,"h":240},
  defaultProps: {
  "year": 2026,
  "month": 1
},
  propSchema: [
  {
    "key": "year",
    "label": "年",
    "type": "number"
  },
  {
    "key": "month",
    "label": "月",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const cells = ['一', '二', '三', '四', '五', '六', '日'].map((d) => '<div style="text-align:center;font-size:11px;color:' + c.faint + ';padding:2px">' + d + '</div>')
    for (let i = 1; i <= 35; i += 1) cells.push('<div style="text-align:center;font-size:12px;padding:3px;color:' + c.body + ';' + (i === 15 ? 'background:' + (c.dark ? 'rgba(88,200,255,.28)' : '#3b6ef5') + ';color:#fff;border-radius:4px' : '') + '">' + (i > 31 ? '' : i) + '</div>')
    return box('<div style="width:100%"><div style="text-align:center;font-size:13px;font-weight:600;color:' + c.ink + ';margin-bottom:4px">' + num(props.year, 2026) + ' 年 ' + num(props.month, 1) + ' 月</div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px">' + cells.join('') + '</div></div>', {})
  },

}
