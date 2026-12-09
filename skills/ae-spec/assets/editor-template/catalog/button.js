import { esc, num, fmt, field, box, ctrl } from './_helpers.js'

export default {
  id: "comp-button",
  kind: "component",
  group: "基础",
  name: "按钮",
  size: {"w":100,"h":36},
  defaultProps: {
  "text": "按钮",
  "tone": "primary",
  "style": {
    "radius": 8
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
      "primary",
      "default",
      "ghost"
    ]
  }
],
  render: function (props) {
      const map = { primary: 'background:#3b6ef5;color:#fff;border:1px solid #3b6ef5', default: 'background:#fff;color:#1f2430;border:1px solid #d0d7e6', ghost: 'background:transparent;color:#3b6ef5;border:1px solid transparent' }
      return box('<div ' + ctrl('button', props.text, { act: 'nav' }) + ' style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:8px;cursor:pointer;font-size:' + num(props.style && props.style.fs, 14) + 'px;' + (map[props.tone] || map.primary) + '">' + field('text', props.text) + '</div>', props.style)
    },
  /** 导出开发工程：真实按钮（可聚焦、可键盘触发） */
  interactive: function (props) {
    const map = { primary: 'background:#3b6ef5;color:#fff;border:1px solid #3b6ef5', default: 'background:#fff;color:#1f2430;border:1px solid #d0d7e6', ghost: 'background:transparent;color:#3b6ef5;border:1px solid transparent' }
    return '<button type="button" ' + ctrl('button', props.text, { act: 'nav' }) + ' style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:' + num(props.style && props.style.radius, 8) + 'px;cursor:pointer;font-family:inherit;font-size:' + num(props.style && props.style.fs, 14) + 'px;' + (map[props.tone] || map.primary) + '">' + esc(props.text) + '</button>'
  },
}
