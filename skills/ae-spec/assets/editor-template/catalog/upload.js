import { esc, num, fmt, field, box, colorsOf, ctrl } from './_helpers.js'

export default {
  id: "comp-upload",
  kind: "component",
  group: "表单",
  name: "上传占位",
  size: {"w":240,"h":110},
  defaultProps: {
  "label": "上传文件",
  "hint": "拖拽或点击上传"
},
  propSchema: [
  {
    "key": "label",
    "label": "标签",
    "type": "text"
  },
  {
    "key": "hint",
    "label": "提示",
    "type": "text"
  }
],
  render: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<div ' + ctrl('upload', props.label, { act: 'local' }) + ' style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px dashed ' + (c.dark ? 'rgba(120,160,220,.4)' : '#9aa4b2') + ';border-radius:8px;cursor:pointer;color:' + c.muted + ';font-size:13px;background:' + (c.dark ? 'rgba(10,24,42,.4)' : '#fbfcfe') + '"><div style="font-size:20px">⬆</div>' + field('label', props.label) + '<span style="font-size:11px;opacity:.75">' + esc(props.hint || '') + '</span></div>', {})
  },
  /** 导出开发工程：真实文件选择 */
  interactive: function (props, ctx) {
    const c = colorsOf(ctx)
    return box('<label style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px dashed ' + (c.dark ? 'rgba(120,160,220,.4)' : '#9aa4b2') + ';border-radius:8px;cursor:pointer;color:' + c.muted + ';font-size:13px;background:' + (c.dark ? 'rgba(10,24,42,.4)' : '#fbfcfe') + '"><div style="font-size:20px">⬆</div><span>' + esc(props.label || '上传文件') + '</span><span style="font-size:11px;opacity:.75">' + esc(props.hint || '') + '</span><input type="file" style="display:none"></label>', {})
  },

}
