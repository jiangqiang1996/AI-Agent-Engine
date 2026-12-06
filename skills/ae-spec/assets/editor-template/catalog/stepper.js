import { esc, num, fmt, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-stepper",
  kind: "component",
  group: "表单",
  name: "步进器",
  size: {"w":200,"h":40},
  defaultProps: {
  "label": "数量",
  "value": 1,
  "step": 1,
  "min": 0,
  "max": 99
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "value",
    "label": "值",
    "type": "number"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:8px"><div style="font-size:12px;color:' + c.muted + '">' + field('label', props.label) + '</div><div style="display:inline-flex;align-items:center;border:1px solid ' + c.border + ';border-radius:7px;overflow:hidden;color:' + c.body + '"><span ' + ctrl('button', '减少', { act: 'step' }) + ' data-step="-1" data-step-min="' + num(props.min, 0) + '" data-step-max="' + num(props.max, 99) + '" style="padding:4px 10px;cursor:pointer;background:' + (c.dark ? 'rgba(120,170,230,.14)' : '#f5f7fb') + '">−</span><span data-step-value style="padding:4px 12px">' + esc(props.value) + '</span><span ' + ctrl('button', '增加', { act: 'step' }) + ' data-step="1" data-step-min="' + num(props.min, 0) + '" data-step-max="' + num(props.max, 99) + '" style="padding:4px 10px;cursor:pointer;background:' + (c.dark ? 'rgba(120,170,230,.14)' : '#f5f7fb') + '">＋</span></div></div>', {})
  },

}
