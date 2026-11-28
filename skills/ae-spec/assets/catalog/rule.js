import { esc, field, box, colorsOf } from './_helpers.js'

const TONES = { accent: '#3b6ef5', ok: '#0a7a3d', warn: '#ea8a04', danger: '#dc2626' }

export default {
  id: "comp-rule",
  kind: "component",
  group: "需求标注",
  name: "规则标注",
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3 3h10v7H8l-2 2v-2H3z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  size: { w: 300, h: 72 },
  defaultProps: {
    "title": "页面规则",
    "text": "点击后进入详情页",
    "items": [],
    "tone": "accent"
  },
  propSchema: [
    { "key": "title", "label": "分组标题", "type": "text" },
    { "key": "text", "label": "规则文字", "type": "text" },
    { "key": "items", "label": "规则列表 JSON", "type": "json" },
    { "key": "tone", "label": "色调", "type": "select", "options": ["accent", "ok", "warn", "danger"] }
  ],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    const color = c.dark && props.tone === 'accent' ? '#7dd3fc' : (TONES[props.tone] || TONES.accent)
    const tag = '<span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;color:' + color + ';border:1px solid ' + color + ';border-radius:10px;padding:0 6px">◆ 规则</span>'
    const title = props.title ? '<div style="font-weight:700;font-size:12px;color:' + color + ';margin:5px 0 3px">' + esc(props.title) + '</div>' : ''
    const items = Array.isArray(props.items) ? props.items.filter((it) => String(it == null ? '' : it).trim() !== '') : []
    const body = items.length
      ? '<ol style="margin:0;padding-left:16px">' + items.map((it) => '<li style="font-size:12px;line-height:1.6;color:' + c.body + '">' + esc(it) + '</li>').join('') + '</ol>'
      : '<div style="font-size:12px;line-height:1.6;color:' + c.body + '">' + field('text', props.text) + '</div>'
    return box('<div style="height:100%;overflow:auto">' + tag + title + body + '</div>', { bg: c.dark ? 'rgba(30,58,92,.5)' : '#f7f9ff', border: '1px dashed ' + color, radius: 8, padding: 8 })
  },

}
