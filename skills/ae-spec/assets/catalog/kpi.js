import { esc, num, fmt, field, box, colorsOf } from './_helpers.js'

export default {
  id: "comp-kpi",
  kind: "component",
  group: "数据展示",
  name: "KPI 数字卡",
  size: {"w":220,"h":120},
  defaultProps: {
  "label": "今日订单",
  "value": "1,286",
  "unit": "单",
  "delta": "+12.4%"
},
  propSchema: [
  {
    "key": "label",
    "label": "标题",
    "type": "text"
  },
  {
    "key": "value",
    "label": "数值",
    "type": "text"
  },
  {
    "key": "unit",
    "label": "单位",
    "type": "text"
  },
  {
    "key": "delta",
    "label": "变化",
    "type": "text"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const bg = c.dark
      ? 'linear-gradient(135deg,rgba(16,40,68,.92),rgba(10,26,46,.92))'
      : '#ffffff'
    const border = c.dark ? '1px solid rgba(88,200,255,.28)' : '1px solid #e3e6ec'
    const deltaColor = c.dark ? '#5ff0a8' : '#0aa46b'
    return box('<div style="width:100%;height:100%;padding:12px;border-radius:10px;background:' + bg + ';border:' + border + ';color:' + c.ink + ';display:flex;flex-direction:column;justify-content:center;gap:4px;overflow:hidden"><div style="font-size:12px;color:' + c.muted + '">' + field('label', props.label) + '</div><div style="font-size:26px;font-weight:700;color:' + c.ink + ';font-family:ui-monospace,Consolas,monospace;line-height:1.15">' + field('value', props.value) + '<span style="font-size:12px;margin-left:4px;font-weight:400;color:' + c.muted + '">' + esc(props.unit || '') + '</span></div><div style="font-size:12px;color:' + deltaColor + '">' + field('delta', props.delta) + '</div></div>', {})
  },

}
