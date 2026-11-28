import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-border",
  kind: "component",
  group: "大屏装饰",
  name: "边框/角标",
  size: {"w":340,"h":210},
  defaultProps: {
  "corner": true
},
  propSchema: [
  {
    "key": "corner",
    "label": "角标",
    "type": "boolean"
  }
],
  render: function () { return box('<div style="width:100%;height:100%;position:relative;border:1px solid rgba(80,180,255,.5);background:rgba(20,60,110,.12);border-radius:6px"><span style="position:absolute;left:-1px;top:-1px;width:16px;height:16px;border-left:2px solid #58c8ff;border-top:2px solid #58c8ff"></span><span style="position:absolute;right:-1px;top:-1px;width:16px;height:16px;border-right:2px solid #58c8ff;border-top:2px solid #58c8ff"></span><span style="position:absolute;left:-1px;bottom:-1px;width:16px;height:16px;border-left:2px solid #58c8ff;border-bottom:2px solid #58c8ff"></span><span style="position:absolute;right:-1px;bottom:-1px;width:16px;height:16px;border-right:2px solid #58c8ff;border-bottom:2px solid #58c8ff"></span></div>', {}) },
}
