import { esc, num, ctrl, colorsOf } from './_helpers.js'

/**
 * 数字输入框（Element Plus InputNumber）：
 * 输入区 + 增减按钮；导出运行时里「＋ / −」是真正会改数值的步进控件。
 */

function renderInputNumber(props, ctx, native) {
  const c = colorsOf(ctx)
  const min = num(props.min, -Infinity)
  const max = num(props.max, Infinity)
  const step = num(props.step, 1)
  const value = Math.min(max, Math.max(min, num(props.value, 1)))
  const right = props.controlsPosition !== 'both'
  const bounds = `${Number.isFinite(min) ? ` data-step-min="${min}"` : ''}${Number.isFinite(max) ? ` data-step-max="${max}"` : ''}`
  const btn = (label, delta) => `<button type="button" ${ctrl('button', label, { act: 'step' })} data-step="${delta}"${bounds} style="width:26px;height:100%;border:0;border-left:1px solid ${c.border};background:${c.dark ? 'rgba(120,160,220,.12)' : '#f7f9fc'};color:${c.body};font:inherit;font-size:13px;cursor:pointer">${delta > 0 ? '＋' : '−'}</button>`
  const nativeBtn = (label, delta) => `<button type="button" ${ctrl('button', label, { act: 'step' })} data-step="${delta}"${bounds} style="width:26px;height:100%;border:0;border-left:1px solid ${c.border};background:${c.dark ? 'rgba(120,160,220,.12)' : '#f7f9fc'};color:${c.body};font:inherit;font-size:13px;cursor:pointer">${delta > 0 ? '＋' : '−'}</button>`

  if (native) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:4px;padding:12px">
      ${props.label ? `<label style="font-size:12px;color:${c.muted}">${esc(props.label)}</label>` : ''}
      <div style="display:flex;height:32px;border:1px solid ${c.border};border-radius:6px;overflow:hidden;background:${c.field}">
        <input type="number" value="${value}" min="${Number.isFinite(min) ? min : ''}" max="${Number.isFinite(max) ? max : ''}" step="${step}" style="flex:1;min-width:0;border:0;outline:none;background:transparent;color:${c.ink};font:inherit;font-size:12px;padding:0 8px">
        ${right ? nativeBtn('减少', -step) + nativeBtn('增加', step) : ''}
      </div>
    </div>`
  }

  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:4px;padding:12px">
    ${props.label ? `<span style="font-size:12px;color:${c.muted}">${esc(props.label)}</span>` : ''}
    <div style="display:flex;height:32px;border:1px solid ${c.border};border-radius:6px;overflow:hidden;background:${c.field}">
      ${right ? '' : btn('减少', -step)}
      <span data-step-value style="flex:1;min-width:0;display:flex;align-items:center;padding:0 9px;color:${c.ink};font-size:12px">${esc(String(value))}</span>
      ${right ? btn('减少', -step) + btn('增加', step) : btn('增加', step)}
    </div>
  </div>`
}

export default {
  id: 'comp-input-number',
  kind: 'component',
  group: '表单',
  name: '数字输入框',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="4" width="12" height="8" rx="1.5" fill="none" stroke="currentColor"/><path d="M10 4v8M10 6.5h2M11 5.5v2" stroke="currentColor"/></svg>',
  size: { w: 220, h: 72 },
  defaultProps: {
    label: '购买数量',
    value: 3,
    min: 1,
    max: 10,
    step: 1,
    controlsPosition: 'right',
  },
  propSchema: [
    { key: 'label', label: '标签', type: 'text' },
    { key: 'value', label: '当前值', type: 'number' },
    { key: 'min', label: '最小值', type: 'number', group: '范围' },
    { key: 'max', label: '最大值', type: 'number', group: '范围' },
    { key: 'step', label: '步长', type: 'number', group: '范围' },
    { key: 'controlsPosition', label: '按钮位置', type: 'select', options: ['right', 'both'], group: '显示' },
  ],
  render(props, ctx) {
    return renderInputNumber(props || {}, ctx, false)
  },
  interactive(props, ctx) {
    return renderInputNumber(props || {}, ctx, true)
  },
}
