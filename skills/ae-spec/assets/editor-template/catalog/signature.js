import { esc, num, field, box } from './_helpers.js'

/**
 * 签字板：合同签署、审批确认、交付验收的签名占位。
 * 支持几条示例笔迹、签名线与辅助功能键。
 */

function strokePath(seed, width, height) {
  const pts = []
  const n = 14
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * width
    const y = height / 2 + Math.sin((i + seed) * 0.9) * height * 0.28 * Math.cos(i * 0.4 + seed)
    pts.push([x, y])
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 1; i < pts.length; i += 1) {
    const [px, py] = pts[i - 1]
    const [cx, cy] = pts[i]
    const mx = (px + cx) / 2
    const my = (py + cy) / 2
    d += `Q${px.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`
  }
  return d
}

export default {
  id: 'comp-signature',
  kind: 'component',
  group: '表单',
  name: '签字画板',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2.5 12.5c2-4 3.5-7 4.5-7s.5 3 1.5 3 1.5-4 2.5-4 1 5 2.5 8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M2.5 14h11" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  size: { w: 420, h: 220 },
  defaultProps: {
    title: '签署确认',
    hint: '请在此区域手写签名',
    signed: false,
    signer: '张三',
    date: '2026-11-28',
    accent: '#1f2430',
    showTools: true,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'hint', label: '提示文字', type: 'text' },
    { key: 'signed', label: '已签名', type: 'boolean' },
    { key: 'signer', label: '签署人', type: 'text' },
    { key: 'date', label: '签署日期', type: 'text' },
    { key: 'accent', label: '笔迹颜色', type: 'color' },
    { key: 'showTools', label: '显示工具键', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#9aa4b2'
    const stroke = props.signed ? (props.accent || (dark ? '#e6edf7' : '#1f2430')) : ''

    const write = props.signed
      ? '<svg viewBox="0 0 100 40" preserveAspectRatio="none" width="100%" height="100%" style="position:absolute;inset:0">' +
        `<path d="${strokePath(2, 100, 40)}" fill="none" stroke="${esc(stroke)}" stroke-width="1.4" stroke-linecap="round" opacity="0.92"/>` +
        `<path d="${strokePath(6, 100, 40)}" fill="none" stroke="${esc(stroke)}" stroke-width="1.1" stroke-linecap="round" opacity="0.6"/>` +
        '</svg>'
      : ''

    const tools = props.showTools === false
      ? ''
      : '<div style="display:flex;gap:6px">' +
        '<span style="font-size:11px;color:' + muted + ';border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';border-radius:5px;padding:1px 7px">撤销</span>' +
        '<span style="font-size:11px;color:' + muted + ';border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';border-radius:5px;padding:1px 7px">清空</span>' +
        '</div>'

    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;gap:6px;overflow:hidden">' +
      '<div style="display:flex;align-items:center;gap:8px">' +
      '<span style="font-size:13px;font-weight:600;color:' + ink + '">' + field('title', props.title) + '</span>' +
      '<span style="margin-left:auto">' + tools + '</span>' +
      '</div>' +
      '<div style="position:relative;flex:1;min-height:0;border-radius:8px;border:1px ' + (props.signed ? 'solid' : 'dashed') + ' ' + (dark ? 'rgba(120,160,220,.4)' : '#c3cbd9') + ';background:' + (dark ? 'rgba(10,24,42,.5)' : '#fcfdff') + ';overflow:hidden">' +
      '<div style="position:absolute;left:0;right:0;bottom:26px;border-top:1px dashed ' + (dark ? 'rgba(120,160,220,.3)' : '#dfe4ec') + '"></div>' +
      (props.signed
        ? write
        : '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;color:' + muted + '">' + field('hint', props.hint) + '</div>') +
      '<div style="position:absolute;left:10px;right:10px;bottom:6px;display:flex;justify-content:space-between;font-size:11px;color:' + muted + '">' +
      '<span>' + field('signer', props.signer) + '</span><span>' + field('date', props.date) + '</span>' +
      '</div>' +
      '</div></div>',
      {},
    )
  },
}
