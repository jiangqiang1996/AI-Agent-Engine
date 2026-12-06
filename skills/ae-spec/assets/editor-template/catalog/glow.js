import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-glow",
  kind: "component",
  group: "大屏装饰",
  name: "光效/扫描线占位",
  size: {"w":220,"h":130},
  defaultProps: {},
  propSchema: [],
  render: function () { return box('<div style="width:100%;height:100%;background:radial-gradient(ellipse at center,rgba(80,180,255,.45),rgba(80,180,255,0) 70%)"></div>', {}) },
}
