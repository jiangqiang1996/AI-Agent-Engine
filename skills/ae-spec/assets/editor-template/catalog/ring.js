import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-ring",
  kind: "component",
  group: "数据展示",
  name: "环形进度",
  size: {"w":130,"h":130},
  defaultProps: {
  "label": "完成度",
  "value": 72,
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
  render: function (props) { const pct = Math.max(0, Math.min(1, num(props.value, 0) / (num(props.max, 100) || 100))); const r = 42; const circ = 2 * Math.PI * r; return box('<svg viewBox="0 0 120 120" width="100%" height="100%" preserveAspectRatio="xMidYMid meet"><circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#eef1f6" stroke-width="10"/><circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#3b6ef5" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + fmt(circ) + '" stroke-dashoffset="' + fmt(circ * (1 - pct)) + '" transform="rotate(-90 60 60)"/><text x="60" y="58" text-anchor="middle" font-size="22" fill="#1f2430" dominant-baseline="middle">' + fmt(Math.round(pct * 100)) + '%</text><text x="60" y="80" text-anchor="middle" font-size="11" fill="#6b7280">' + esc(props.label || '') + '</text></svg>', {}) },
}
