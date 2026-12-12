import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 分段控制器（Element Plus Segmented）：
 * 一组紧挨着的互斥选项，用来切换视图 / 时间范围 / 数据口径。
 */

function normalizeOptions(value) {
  return (Array.isArray(value) ? value : []).map((option, index) => {
    const item = option && typeof option === 'object' ? option : { label: option }
    return { label: String(item.label == null ? item.text == null ? '' : item.text : item.label), value: String(item.value == null ? index : item.value) }
  })
}

function renderSegmented(props, ctx, native) {
  const c = colorsOf(ctx)
  const options = normalizeOptions(props.options)
  const value = String(props.value == null ? (options[0] ? options[0].value : '') : props.value)
  const size = props.size === 'large' ? 'height:34px;font-size:13px;padding:0 16px' : props.size === 'small' ? 'height:24px;font-size:11px;padding:0 10px' : 'height:29px;font-size:12px;padding:0 13px'
  if (native) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:10px">
      <div style="display:inline-flex;border:1px solid ${c.border};border-radius:6px;overflow:hidden">
        ${options.map((option) => `<label style="display:inline-flex;align-items:center;gap:4px;padding:6px 12px;font-size:12px;color:${c.body};border-right:1px solid ${c.border}"><input type="radio" name="segmented"${option.value === value ? ' checked' : ''} style="accent-color:${c.accent}">${esc(option.label)}</label>`).join('')}
      </div>
    </div>`
  }
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:10px">
    <div style="display:inline-flex;max-width:100%;padding:2px;border-radius:7px;background:${c.dark ? 'rgba(120,160,220,.14)' : '#f2f4f8'};border:1px solid ${c.line}">
      ${options.map((option) => {
        const active = option.value === value
        return `<span ${ctrl('button', option.label, { act: 'toggle', toggle: 'group', group: 'segmented', active })} data-option-value="${esc(option.value)}" style="display:inline-flex;align-items:center;${size};border-radius:5px;cursor:pointer;white-space:nowrap;${active ? `background:${c.panel};color:${c.ink};box-shadow:0 1px 3px rgba(15,23,42,.14);font-weight:600` : `color:${c.muted}`}">${esc(option.label)}</span>`
      }).join('')}
    </div>
  </div>`
}

export default {
  id: 'comp-segmented',
  kind: 'component',
  group: '导航与布局',
  name: '分段控制器',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="4.5" width="13" height="7" rx="2" fill="none" stroke="currentColor"/><path d="M5.5 4.5v7M10.5 4.5v7" stroke="currentColor"/><rect x="1.8" y="4.8" width="3.4" height="6.4" rx="1.6" fill="currentColor" opacity=".25"/></svg>',
  size: { w: 320, h: 60 },
  defaultProps: {
    options: [
      { label: '每日', value: 'day' },
      { label: '每周', value: 'week' },
      { label: '每月', value: 'month' },
    ],
    value: 'day',
    size: 'default',
  },
  propSchema: [
    {
      key: 'options',
      label: '选项',
      type: 'list',
      addLabel: '＋ 添加选项',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '显示文字', type: 'text' },
          { key: 'value', label: '值', type: 'text' },
        ],
      },
    },
    { key: 'value', label: '当前值', type: 'text' },
    { key: 'size', label: '尺寸', type: 'select', options: ['small', 'default', 'large'] },
  ],
  render(props, ctx) {
    return renderSegmented(props || {}, ctx, false)
  },
  interactive(props, ctx) {
    return renderSegmented(props || {}, ctx, true)
  },
}
