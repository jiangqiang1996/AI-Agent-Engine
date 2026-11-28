import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-progress",
  kind: "component",
  group: "数据展示",
  name: "进度条",
  size: {"w":260,"h":44},
  defaultProps: {
  "label": "完成进度",
  "value": 64,
  "max": 100
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "value",
    "label": "当前值",
    "type": "number"
  },
  {
    "key": "max",
    "label": "最大值",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const pct = Math.max(0, Math.min(100, (num(props.value, 0) / (num(props.max, 100) || 100)) * 100))
    return box('<div style="width:100%;display:flex;flex-direction:column;gap:4px"><div style="display:flex;justify-content:space-between;font-size:12px;color:' + c.muted + '"><span>' + field('label', props.label) + '</span><span>' + fmt(pct) + '%</span></div><div style="height:8px;border-radius:4px;background:' + c.softLine + ';overflow:hidden"><div style="width:' + fmt(pct) + '%;height:100%;background:' + (c.dark ? '#58c8ff' : '#3b6ef5') + '"></div></div></div>', {})
  },

}
