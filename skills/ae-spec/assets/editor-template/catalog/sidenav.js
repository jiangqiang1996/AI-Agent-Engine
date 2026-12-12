import { esc, num, fmt, objects, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-sidenav",
  kind: "component",
  group: "导航与布局",
  name: "侧边导航",
  itemLayout: "column",
  size: {"w":190,"h":280},
  defaultProps: {
  "title": "导航",
  "items": [
    {
      "label": "概览",
      "active": true
    },
    {
      "label": "订单"
    },
    {
      "label": "用户"
    },
    {
      "label": "设置"
    }
  ]
},
  propSchema: [
  {
    "key": "title",
    "label": "标题",
    "type": "text"
  },
  {
    "key": "items",
    "label": "菜单项",
    "type": "list",
    "addLabel": "＋ 添加菜单项",
    "item": {
      "type": "object",
      "fields": [
        { "key": "label", "label": "名称", "type": "text" },
        { "key": "page", "label": "目标页面 ID", "type": "text" },
        { "key": "active", "label": "选中", "type": "boolean" }
      ]
    }
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    const rows = items.map((it, i) => { const item = it && typeof it === 'object' ? it : {}; const page = item.page ? String(item.page) : ''; const attrs = ctrl('menu', item.label, page ? { act: 'nav', page } : { act: 'toggle', toggle: 'group', group: 'sidenav', active: item.active }); return '<div ' + attrs + ' style="padding:7px 10px;border-radius:7px;font-size:13px;cursor:pointer;' + (item.active ? 'background:' + (c.dark ? 'rgba(88,200,255,.18)' : '#e4ebfd') + ';color:' + c.accent + ';font-weight:600' : 'color:' + c.body) + '">' + field('items.' + i + '.label', item.label) + '</div>' })
    return box('<div style="width:100%;height:100%;padding:10px;background:' + (c.dark ? '#0b1e33' : '#fbfcfe') + ';border-right:1px solid ' + c.line + '"><div style="font-weight:600;margin-bottom:8px;color:' + c.ink + '">' + field('title', props.title) + '</div><div style="display:flex;flex-direction:column;gap:4px">' + rows.join('') + '</div></div>', {})
  },

}
