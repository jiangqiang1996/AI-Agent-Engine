import { esc, num, fmt, field, box } from './_helpers.js'

export default {
  id: "comp-rating",
  kind: "component",
  group: "数据展示",
  name: "评分",
  size: {"w":170,"h":34},
  defaultProps: {
  "value": 4,
  "max": 5
},
  propSchema: [
  {
    "key": "value",
    "label": "得分",
    "type": "number"
  },
  {
    "key": "max",
    "label": "满分",
    "type": "number"
  }
],
  render: function (props) { let stars = ''; for (let i = 0; i < num(props.max, 5); i += 1) stars += '<span style="color:' + (i < num(props.value, 0) ? '#ea8a04' : '#d8dde6') + ';font-size:18px">★</span>'; return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:2px">' + stars + '</div>', {}) },
}
