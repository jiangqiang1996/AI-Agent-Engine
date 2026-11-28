import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-qrcode",
  kind: "component",
  group: "大屏装饰",
  name: "二维码占位",
  size: {"w":130,"h":130},
  defaultProps: {
  "value": "https://example.com"
},
  propSchema: [
  {
    "key": "value",
    "label": "内容",
    "type": "text"
  }
],
  render: function (props) { let cells = ''; const seed = String(props.value || 'qr'); for (let i = 0; i < 81; i += 1) { const on = ((seed.charCodeAt(i % seed.length) + i * 7) % 3) !== 0; cells += '<div style="background:' + (on ? '#0a1c33' : '#fff') + '"></div>' } return box('<div style="width:100%;height:100%;padding:6px;background:#fff;border-radius:6px;display:grid;grid-template-columns:repeat(9,1fr);gap:1px">' + cells + '</div>', {}) },
}
