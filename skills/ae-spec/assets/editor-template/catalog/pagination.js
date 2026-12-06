import { esc, num, fmt, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-pagination",
  kind: "component",
  group: "导航与布局",
  name: "分页",
  size: {"w":280,"h":36},
  defaultProps: {
  "total": 120,
  "page": 1,
  "pageSize": 10
},
  propSchema: [
  {
    "key": "total",
    "label": "总数",
    "type": "number"
  },
  {
    "key": "page",
    "label": "当前页",
    "type": "number"
  },
  {
    "key": "pageSize",
    "label": "每页",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const pages = Math.max(1, Math.ceil(num(props.total, 100) / (num(props.pageSize, 10) || 10)))
    let btns = ''
    for (let i = 1; i <= Math.min(pages, 5); i += 1) {
      const active = i === num(props.page, 1)
      btns += '<span ' + ctrl('pager', String(i), { act: 'toggle', toggle: 'group', group: 'pager', active }) + ' style="padding:3px 9px;cursor:pointer;border:1px solid ' + (active ? '#3b6ef5' : c.border) + ';border-radius:6px;font-size:12px;' + (active ? 'background:#3b6ef5;color:#fff' : 'color:' + c.body) + '">' + i + '</span>'
    }
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:4px">' + btns + '<span style="font-size:12px;color:' + c.faint + ';margin-left:6px">共 ' + pages + ' 页</span></div>', {})
  },

}
