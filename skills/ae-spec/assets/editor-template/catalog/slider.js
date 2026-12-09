import { esc, num, ctrl, colorsOf } from './_helpers.js'

/**
 * 滑块（Element Plus Slider）：
 * 轨道 + 已填充部分 + 滑块 + 数值气泡，支持刻度与分段标记。
 */

function renderSlider(props, ctx, native) {
  const c = colorsOf(ctx)
  const min = num(props.min, 0)
  const max = Math.max(min + 1, num(props.max, 100))
  const value = Math.min(max, Math.max(min, num(props.value, 40)))
  const percent = ((value - min) / (max - min)) * 100
  const vertical = Boolean(props.vertical)
  const marks = Array.isArray(props.marks) ? props.marks : []
  const trackColor = c.dark ? 'rgba(120,160,220,.24)' : '#e5e9f2'
  const fill = c.accent

  if (native) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:6px;padding:12px;color:${c.ink};font-size:12px">
      <div style="display:flex;justify-content:space-between"><span>${esc(props.label || '数值')}</span><span>${esc(String(value))}</span></div>
      <input type="range" min="${min}" max="${max}" value="${value}" step="${num(props.step, 1)}" style="width:100%;accent-color:${c.accent}">
    </div>`
  }

  const thumb = `<span ${ctrl('dot', props.label || '滑块', { act: 'local' })} style="position:absolute;${vertical ? `left:50%;bottom:${percent}%;transform:translate(-50%,50%)` : `top:50%;left:${percent}%;transform:translate(-50%,-50%)`};width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid ${fill};box-shadow:0 1px 4px rgba(15,23,42,.25);cursor:pointer"></span>`
  const bubble = `<span style="position:absolute;${vertical ? `left:calc(50% + 14px);bottom:${percent}%;transform:translateY(50%)` : `left:${percent}%;top:-20px;transform:translateX(-50%)`};padding:1px 6px;border-radius:4px;background:${c.dark ? '#1e3a5f' : '#1f2430'};color:#fff;font-size:10px;white-space:nowrap">${esc(String(value))}</span>`

  const stops = props.showStops
    ? Array.from({ length: 5 }, (_, index) => `<span style="position:absolute;${vertical ? `left:50%;bottom:${(index / 4) * 100}%;transform:translate(-50%,50%)` : `top:50%;left:${(index / 4) * 100}%;transform:translate(-50%,-50%)`};width:5px;height:5px;border-radius:50%;background:${(index / 4) * 100 <= percent ? fill : trackColor}"></span>`).join('')
    : ''

  const markHtml = marks.length
    ? `<div style="position:relative;${vertical ? 'height:100%;margin-left:22px' : 'height:16px;margin-top:4px'}">${marks.map((mark) => {
      const point = mark && typeof mark === 'object' ? mark : { value: mark }
      const at = ((num(point.value, min) - min) / (max - min)) * 100
      return `<span style="position:absolute;${vertical ? `top:${100 - at}%;left:0` : `left:${at}%;top:0`};transform:${vertical ? 'translateY(-50%)' : 'translateX(-50%)'};font-size:10px;color:${c.muted};white-space:nowrap">${esc(point.label == null ? String(point.value) : point.label)}</span>`
    }).join('')}</div>`
    : ''

  const bar = `<div style="position:relative;flex:1;border-radius:999px;background:${trackColor};${vertical ? 'width:6px;height:100%' : 'height:6px;width:100%'}">
    <div style="position:absolute;${vertical ? `left:0;right:0;bottom:0;height:${percent}%;` : `left:0;top:0;bottom:0;width:${percent}%;`}border-radius:999px;background:${fill}"></div>
    ${stops}${thumb}${bubble}
  </div>`

  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;padding:16px 18px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:12px;color:${c.ink}"><span style="font-weight:600">${esc(props.label || '数值')}</span><span style="margin-left:auto;color:${c.muted}">${esc(String(value))} / ${esc(String(max))}</span></div>
    <div style="${vertical ? 'flex:1;min-height:0;display:flex;align-items:stretch;gap:8px' : 'flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center'}">
      ${bar}
      ${markHtml}
    </div>
  </div>`
}

export default {
  id: 'comp-slider',
  kind: 'component',
  group: '表单',
  name: '滑块',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 8h12" stroke="currentColor"/><circle cx="10" cy="8" r="2.6" fill="#fff" stroke="currentColor"/></svg>',
  size: { w: 320, h: 96 },
  defaultProps: {
    label: '音量',
    value: 40,
    min: 0,
    max: 100,
    step: 1,
    showStops: true,
    vertical: false,
    marks: [{ value: 0, label: '静音' }, { value: 100, label: '最大' }],
  },
  propSchema: [
    { key: 'label', label: '标签', type: 'text' },
    { key: 'value', label: '当前值', type: 'number' },
    { key: 'min', label: '最小值', type: 'number', group: '范围' },
    { key: 'max', label: '最大值', type: 'number', group: '范围' },
    { key: 'step', label: '步长', type: 'number', group: '范围' },
    { key: 'vertical', label: '垂直方向', type: 'boolean', group: '显示' },
    { key: 'showStops', label: '显示停靠点', type: 'boolean', group: '显示' },
    { key: 'marks', label: '刻度 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    return renderSlider(props || {}, ctx, false)
  },
  /** 导出原型工程：真实 range 控件 */
  interactive(props, ctx) {
    return renderSlider(props || {}, ctx, true)
  },
}
