import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-card",
  kind: "component",
  group: "数据展示",
  name: "卡片",
  size: {"w":280,"h":170},
  defaultProps: {
  "title": "卡片标题",
  "body": "卡片内容描述文字。"
},
  propSchema: [
  {
    "key": "title",
    "label": "标题",
    "type": "text"
  },
  {
    "key": "body",
    "label": "正文",
    "type": "text"
  }
],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const body = dark ? '#b6cde6' : '#4b5563'
    return box('<div style="width:100%;height:100%;border:1px solid ' + (dark ? 'rgba(120,160,220,.22)' : '#e3e6ec') + ';border-radius:10px;background:' + (dark ? 'rgba(12,32,54,.72)' : '#fff') + ';display:flex;flex-direction:column"><div style="padding:10px 12px;border-bottom:1px solid ' + (dark ? 'rgba(120,160,220,.16)' : '#eef1f6') + ';font-weight:600;color:' + ink + '">' + field('title', props.title) + '</div><div style="padding:12px;font-size:13px;color:' + body + ';flex:1">' + field('body', props.body) + '</div></div>', {}) },
}
