import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-badge",
  kind: "component",
  group: "基础",
  name: "标签/徽章",
  size: {"w":80,"h":26},
  defaultProps: {
  "text": "标签",
  "tone": "info",
  "style": {
    "radius": 10
  }
},
  propSchema: [
  {
    "key": "text",
    "label": "文本",
    "type": "text"
  },
  {
    "key": "tone",
    "label": "色调",
    "type": "select",
    "options": [
      "info",
      "success",
      "warning",
      "danger"
    ]
  }
],
  render: function (props) {
    const map = { info: ['#e8f0ff', '#3b6ef5'], success: ['#e6f7ee', '#0aa46b'], warning: ['#fff4e0', '#ea8a04'], danger: ['#fdeaea', '#dc2626'] }
    const c = map[props.tone] || map.info
    return box('<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:2px 10px;border-radius:10px;font-size:12px;background:' + c[0] + ';color:' + c[1] + '">' + field('text', props.text) + '</div>', props.style)
  },

}
