import { esc, num, fmt, objects, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-list",
  kind: "component",
  group: "数据展示",
  name: "列表",
  itemLayout: "column",
  size: {"w":300,"h":160},
  defaultProps: {
  "items": [
    {
      "title": "列表项一",
      "desc": "描述文字"
    },
    {
      "title": "列表项二",
      "desc": "描述文字"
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
    const rows = items.map((it, i) => { const item = it && typeof it === 'object' ? it : {}; const page = item.page ? String(item.page) : ''; const attrs = ctrl('menu', item.title, page ? { act: 'nav', page } : { act: 'toggle', toggle: 'group', group: 'list' }); return '<div ' + attrs + ' style="display:flex;gap:8px;padding:6px 0;cursor:pointer;border-bottom:1px solid ' + c.softLine + '"><div style="flex:1"><div style="font-size:13px;font-weight:600;color:' + c.ink + '">' + field('items.' + i + '.title', item.title) + '</div><div style="font-size:12px;color:' + c.muted + '">' + field('items.' + i + '.desc', item.desc) + '</div></div><div style="color:' + c.faint + '">›</div></div>' })
    return box('<div style="width:100%">' + rows.join('') + '</div>', {})
  },

}
