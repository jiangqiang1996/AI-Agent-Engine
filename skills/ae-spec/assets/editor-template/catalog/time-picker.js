import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 时间选择器（Element Plus TimePicker）：
 * 触发器 + 时 / 分 / 秒三列面板，选中项写回触发器显示值。
 */

function pad(value) {
  return String(value).padStart(2, '0')
}

function parseTime(value) {
  const match = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(String(value || ''))
  if (!match) return [9, 30, 0]
  return [Number(match[1]) || 0, Number(match[2]) || 0, Number(match[3]) || 0]
}

function column(title, count, selected, group, c, display) {
  const rows = Array.from({ length: count }, (_, index) => {
    const active = index === selected
    return `<div ${ctrl('button', `${title} ${pad(index)}`, { act: 'toggle', toggle: 'group', group, active })} data-option-value="${esc(display(index))}" style="padding:3px 8px;border-radius:4px;text-align:center;font-size:11px;cursor:pointer;color:${active ? c.accent : c.body};${active ? `background:${c.dark ? 'rgba(59,110,245,.22)' : '#eef4ff'};font-weight:600;` : ''}">${pad(index)}</div>`
  }).join('')
  return `<div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px"><div style="font-size:10px;color:${c.muted};text-align:center;padding-bottom:2px;border-bottom:1px solid ${c.softLine}">${title}</div><div style="overflow:auto;max-height:150px;padding:2px">${rows}</div></div>`
}

function renderTimePicker(props, ctx, native) {
  const c = colorsOf(ctx)
  const [hour, minute, second] = parseTime(props.value)
  const text = `${pad(hour)}:${pad(minute)}${props.showSeconds ? ':' + pad(second) : ''}`
  if (native) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:4px;padding:12px">
      ${props.label ? `<label style="font-size:12px;color:${c.muted}">${esc(props.label)}</label>` : ''}
      <input type="time" value="${text}" step="${props.showSeconds ? 1 : 60}" style="height:32px;border:1px solid ${c.border};border-radius:6px;background:${c.field};color:${c.ink};font:inherit;font-size:12px;padding:0 8px">
    </div>`
  }
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;padding:12px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    ${props.label ? `<div style="font-size:11px;color:${c.muted};margin-bottom:5px">${esc(props.label)}</div>` : ''}
    <div ${ctrl('button', text, { act: 'toggle', toggle: 'open', panel: 'time-panel', open: true })} style="display:flex;align-items:center;gap:8px;height:32px;padding:0 9px;border:1px solid ${c.border};border-radius:6px;background:${c.field};cursor:pointer;font-size:12px;color:${c.ink}">
      <span data-select-value>${text}</span><span style="margin-left:auto;color:${c.faint};font-size:9px">▼</span>
    </div>
    <div data-ctrl-panel="time-panel" style="flex:1;min-height:0;margin-top:6px;display:flex;gap:6px;border:1px solid ${c.line};border-radius:6px;padding:6px;background:${c.panel}">
      ${column('时', 24, hour, 'time-hour', c, (index) => `${pad(index)}:${pad(minute)}${props.showSeconds ? ':' + pad(second) : ''}`)}
      ${column('分', 60, minute, 'time-minute', c, (index) => `${pad(hour)}:${pad(index)}${props.showSeconds ? ':' + pad(second) : ''}`)}
      ${props.showSeconds ? column('秒', 60, second, 'time-second', c, (index) => `${pad(hour)}:${pad(minute)}:${pad(index)}`) : ''}
    </div>
  </div>`
}

export default {
  id: 'comp-time-picker',
  kind: 'component',
  group: '表单',
  name: '时间选择器',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor"/><path d="M8 4.8V8l2.2 1.4" stroke="currentColor"/></svg>',
  size: { w: 260, h: 230 },
  defaultProps: {
    label: '预约时间',
    value: '09:30',
    showSeconds: false,
  },
  propSchema: [
    { key: 'label', label: '标签', type: 'text' },
    { key: 'value', label: '当前时间', type: 'text' },
    { key: 'showSeconds', label: '显示秒', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    return renderTimePicker(props || {}, ctx, false)
  },
  interactive(props, ctx) {
    return renderTimePicker(props || {}, ctx, true)
  },
}
