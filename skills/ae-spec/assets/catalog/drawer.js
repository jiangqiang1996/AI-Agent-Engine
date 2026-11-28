import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-drawer",
  kind: "component",
  group: "导航与布局",
  name: "抽屉占位",
  size: {"w":300,"h":230},
  defaultProps: {
  "title": "抽屉标题",
  "body": "抽屉内容描述。"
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
  render: function (props) { return box('<div style="width:100%;height:100%;border-left:3px solid #3b6ef5;background:#fff;box-shadow:-6px 0 24px rgba(20,30,60,.12);display:flex;flex-direction:column"><div style="padding:12px 14px;font-weight:600;border-bottom:1px solid #eef1f6">' + field('title', props.title) + '</div><div style="padding:14px;font-size:13px;color:#4b5563;flex:1">' + field('body', props.body) + '</div></div>', {}) },
}
