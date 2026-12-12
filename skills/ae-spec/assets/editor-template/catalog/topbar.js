import { esc, num, fmt, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-topbar",
  kind: "component",
  group: "导航与布局",
  name: "顶部栏",
  size: {"w":420,"h":54},
  defaultProps: {
  "title": "产品名称",
  "items": [
    "首页",
    "分析",
    "设置"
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
    "item": { "type": "text" }
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const items = Array.isArray(props.items) ? props.items : []
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:18px;padding:0 14px;background:' + (c.dark ? '#0d2135' : '#fff') + ';border-bottom:1px solid ' + c.line + '"><strong style="color:' + c.ink + '">' + field('title', props.title) + '</strong><div style="display:flex;gap:14px">' + items.map((it, i) => '<span ' + ctrl('menu', it, { act: 'toggle', toggle: 'group', group: 'topbar', active: i === 0 }) + ' style="font-size:13px;color:' + c.muted + ';cursor:pointer">' + field('items.' + i, it) + '</span>').join('') + '</div></div>', {})
  },

}
