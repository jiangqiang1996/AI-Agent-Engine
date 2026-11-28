import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-modal",
  kind: "component",
  group: "导航与布局",
  name: "模态框占位",
  size: {"w":320,"h":190},
  defaultProps: {
  "title": "确认操作",
  "body": "确定要执行该操作吗？"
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
  render: function (props) { return box('<div style="width:100%;height:100%;border:1px solid #e3e6ec;border-radius:12px;background:#fff;box-shadow:0 8px 28px rgba(20,30,60,.18);display:flex;flex-direction:column"><div style="padding:12px 14px;font-weight:600;border-bottom:1px solid #eef1f6">' + field('title', props.title) + '</div><div style="padding:14px;font-size:13px;color:#4b5563;flex:1">' + field('body', props.body) + '</div><div style="padding:10px 14px;display:flex;justify-content:flex-end;gap:8px"><span style="padding:5px 12px;border:1px solid #d0d7e6;border-radius:7px;font-size:13px">取消</span><span style="padding:5px 12px;background:#3b6ef5;color:#fff;border-radius:7px;font-size:13px">确定</span></div></div>', {}) },
}
