import { esc, ctrl, colorsOf, DEFAULT_PALETTE } from './_helpers.js'

/**
 * 颜色选择器（Element Plus ColorPicker）：
 * 色块触发器 + 预设色板，点选后把色值写回触发器。
 */

function isColor(value) {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(value || '').trim())
}

function renderColorPicker(props, ctx, native) {
  const c = colorsOf(ctx)
  const value = isColor(props.value) ? String(props.value) : '#3b6ef5'
  const colors = Array.isArray(props.colors) && props.colors.length ? props.colors.filter(isColor) : DEFAULT_PALETTE
  if (native) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:4px;padding:12px">
      ${props.label ? `<label style="font-size:12px;color:${c.muted}">${esc(props.label)}</label>` : ''}
      <input type="color" value="${esc(value)}" style="width:100%;height:32px;border:1px solid ${c.border};border-radius:6px;background:${c.field};padding:2px">
    </div>`
  }
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;padding:12px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    ${props.label ? `<div style="font-size:11px;color:${c.muted};margin-bottom:5px">${esc(props.label)}</div>` : ''}
    <div ${ctrl('button', '选择颜色', { act: 'toggle', toggle: 'open', panel: 'color-panel', open: true })} style="display:flex;align-items:center;gap:8px;height:32px;padding:0 9px;border:1px solid ${c.border};border-radius:6px;background:${c.field};cursor:pointer;font-size:12px;color:${c.ink}">
      <span style="width:18px;height:18px;border-radius:4px;background:${esc(value)};border:1px solid rgba(15,23,42,.15)"></span>
      <span data-select-value>${esc(value)}</span>
      <span style="margin-left:auto;color:${c.faint};font-size:9px">▼</span>
    </div>
    <div data-ctrl-panel="color-panel" style="margin-top:6px;display:grid;grid-template-columns:repeat(8,1fr);gap:5px;padding:6px;border:1px solid ${c.line};border-radius:6px;background:${c.panel}">
      ${colors.map((color, index) => `<span ${ctrl('button', color, { act: 'toggle', toggle: 'group', group: 'color-swatch', active: color.toLowerCase() === value.toLowerCase() })} data-option-value="${esc(color)}" title="${esc(color)}" style="cursor:pointer;height:20px;border-radius:4px;background:${esc(color)};border:2px solid ${color.toLowerCase() === value.toLowerCase() ? c.accent : 'transparent'}"></span>`).join('')}
    </div>
    <div style="margin-top:auto;font-size:10px;color:${c.muted}">预设 ${colors.length} 色 · 当前 ${esc(value)}</div>
  </div>`
}

export default {
  id: 'comp-color-picker',
  kind: 'component',
  group: '表单',
  name: '颜色选择器',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 1.8a6.2 6.2 0 1 0 0 12.4c1 0 1.6-.6 1.6-1.5 0-.5-.2-.8-.5-1.1-.3-.3-.5-.6-.5-1 0-.8.7-1.5 1.5-1.5h1.2c1.6 0 2.9-1.3 2.9-2.9C13.9 4.2 11.3 1.8 8 1.8Z" fill="none" stroke="currentColor"/><circle cx="5.4" cy="6" r=".9" fill="currentColor"/><circle cx="8" cy="4.8" r=".9" fill="currentColor"/><circle cx="10.5" cy="6" r=".9" fill="currentColor"/></svg>',
  size: { w: 260, h: 150 },
  defaultProps: {
    label: '主题色',
    value: '#3b6ef5',
    colors: ['#3b6ef5', '#0aa46b', '#ea8a04', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#1f2430', '#6b7280', '#94a3b8', '#e3e6ec', '#ffffff', '#fef3c7', '#dbeafe', '#dcfce7'],
  },
  propSchema: [
    { key: 'label', label: '标签', type: 'text' },
    { key: 'value', label: '当前颜色', type: 'color' },
    { key: 'colors', label: '预设色 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    return renderColorPicker(props || {}, ctx, false)
  },
  interactive(props, ctx) {
    return renderColorPicker(props || {}, ctx, true)
  },
}
