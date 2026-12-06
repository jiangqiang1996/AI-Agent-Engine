import { esc, num, fmt, objects, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-accordion",
  kind: "component",
  group: "导航与布局",
  name: "折叠面板",
  size: {"w":300,"h":160},
  defaultProps: {
  "items": [
    {
      "title": "面板一",
      "body": "内容一"
    },
    {
      "title": "面板二",
      "body": "内容二"
    }
  ]
},
  propSchema: [
  {
    "key": "items",
    "label": "面板 JSON",
    "type": "json"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    const rows = items.map((it, i) => { const item = it && typeof it === 'object' ? it : {}; const panel = 'acc-' + i; return '<div style="border:1px solid ' + c.line + ';border-radius:7px;overflow:hidden"><div ' + ctrl('accordion', item.title, { act: 'toggle', toggle: 'open', panel, open: true }) + ' style="padding:7px 10px;font-size:13px;font-weight:600;cursor:pointer;color:' + c.ink + ';background:' + (c.dark ? 'rgba(80,140,220,.1)' : '#fbfcfe') + '"><span data-caret style="margin-right:4px">▾</span>' + field('items.' + i + '.title', item.title) + '</div><div data-ctrl-panel="' + panel + '" style="padding:8px 10px;font-size:12px;color:' + c.muted + '">' + field('items.' + i + '.body', item.body) + '</div></div>' })
    return box('<div style="width:100%;display:flex;flex-direction:column;gap:6px">' + rows.join('') + '</div>', {})
  },

}
