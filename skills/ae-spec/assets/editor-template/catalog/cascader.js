import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 级联选择器（Element Plus Cascader）：
 * 触发器 + 多列级联面板，适合「省 / 市 / 区」「部门 / 小组」这类树形路径选择。
 */

function normalizeOptions(value) {
  if (!Array.isArray(value)) return []
  return value.map((item, index) => {
    const node = item && typeof item === 'object' ? item : { label: item }
    return {
      value: String(node.value == null ? index : node.value),
      label: String(node.label == null ? node.text == null ? '' : node.text : node.label),
      disabled: Boolean(node.disabled),
      children: normalizeOptions(node.children),
    }
  })
}

/** 按已选路径找到每一级的候选列 */
function columnsOf(options, path) {
  const columns = []
  let level = options
  for (const picked of path) {
    if (!level.length) break
    columns.push(level)
    const hit = level.find((node) => node.value === String(picked))
    level = hit ? hit.children : []
  }
  if (level.length) columns.push(level)
  return columns
}

function renderCascader(props, ctx, native) {
  const c = colorsOf(ctx)
  const options = normalizeOptions(props.options)
  const path = (Array.isArray(props.value) ? props.value : []).map(String)
  const columns = columnsOf(options, path)
  const labelOf = (value) => {
    const found = []
    let level = options
    for (const picked of value) {
      const hit = level.find((node) => node.value === String(picked))
      if (!hit) break
      found.push(hit.label)
      level = hit.children
    }
    return found
  }
  const labels = labelOf(path)
  const placeholder = props.placeholder || '请选择'
  const triggerText = labels.length
    ? labels.map((label) => `<span style="padding:1px 7px;border-radius:999px;background:${c.dark ? 'rgba(59,110,245,.22)' : '#eef4ff'};color:${c.accent};font-size:11px">${esc(label)}</span>`).join('<span style="color:' + c.faint + '"> / </span>')
    : `<span style="color:${c.faint}">${esc(placeholder)}</span>`

  const trigger = native
    ? `<select style="width:100%;height:32px;border:1px solid ${c.border};border-radius:6px;background:${c.field};color:${c.ink};font:inherit;font-size:12px">${options.map((node) => `<option>${esc(node.label)}</option>`).join('')}</select>`
    : `<div ${ctrl('button', labels.join(' / ') || placeholder, { act: 'toggle', toggle: 'open', panel: 'cascader-panel', open: true })} style="display:flex;align-items:center;gap:4px;min-height:32px;padding:3px 9px;border:1px solid ${c.border};border-radius:6px;background:${c.field};cursor:pointer;font-size:12px"><span data-select-value style="display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden">${triggerText}</span><span style="margin-left:auto;color:${c.faint};font-size:9px">▼</span></div>`

  const panel = native
    ? ''
    : `<div data-ctrl-panel="cascader-panel" style="margin-top:6px;display:flex;border:1px solid ${c.line};border-radius:6px;background:${c.panel};box-shadow:0 6px 18px rgba(15,23,42,.08);overflow:hidden;min-height:96px">
      ${columns.map((column, level) => `<div style="flex:1 1 0;min-width:0;border-right:${level < columns.length - 1 ? `1px solid ${c.softLine}` : '0'};padding:4px;overflow:auto">${column.map((node) => {
        const active = path[level] === node.value
        return `<div ${ctrl('button', node.label, { act: 'toggle', toggle: 'group', group: `cascader-${level}`, active })} data-option-value="${esc(node.label)}" style="display:flex;align-items:center;gap:6px;padding:4px 8px;border-radius:4px;font-size:12px;cursor:${node.disabled ? 'not-allowed' : 'pointer'};color:${node.disabled ? c.faint : active ? c.accent : c.body};${active ? `background:${c.dark ? 'rgba(59,110,245,.2)' : '#eef4ff'};font-weight:600;` : ''}"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(node.label)}</span>${node.children.length ? `<span style="color:${c.faint};font-size:10px">›</span>` : ''}</div>`
      }).join('')}</div>`).join('')}
    </div>`

  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;padding:12px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">
    <div style="font-size:11px;color:${c.muted};margin-bottom:5px">${esc(props.label || '所在地区')}</div>
    ${trigger}
    ${panel}
    <div style="margin-top:auto;padding-top:8px;font-size:10px;color:${c.muted}">已选：${esc(labels.join(' / ') || '未选择')}</div>
  </div>`
}

export default {
  id: 'comp-cascader',
  kind: 'component',
  group: '表单',
  name: '级联选择',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 4h5v3H2zM9 4h5v3H9zM6 9h8v3H6z" fill="none" stroke="currentColor"/></svg>',
  size: { w: 360, h: 260 },
  defaultProps: {
    label: '所在地区',
    placeholder: '请选择省 / 市 / 区',
    value: ['广东', '深圳'],
    options: [
      {
        value: '广东',
        label: '广东省',
        children: [
          { value: '深圳', label: '深圳市', children: [{ value: '南山', label: '南山区' }, { value: '福田', label: '福田区' }] },
          { value: '广州', label: '广州市', children: [{ value: '天河', label: '天河区' }, { value: '越秀', label: '越秀区' }] },
        ],
      },
      {
        value: '浙江',
        label: '浙江省',
        children: [
          { value: '杭州', label: '杭州市', children: [{ value: '西湖', label: '西湖区' }, { value: '滨江', label: '滨江区' }] },
          { value: '宁波', label: '宁波市', children: [{ value: '海曙', label: '海曙区' }] },
        ],
      },
      { value: '北京', label: '北京市', children: [{ value: '朝阳', label: '朝阳区' }] },
    ],
  },
  propSchema: [
    { key: 'label', label: '字段名', type: 'text' },
    { key: 'placeholder', label: '占位文字', type: 'text' },
    { key: 'options', label: '选项 JSON', type: 'json', group: '数据' },
    { key: 'value', label: '已选路径 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    return renderCascader(props || {}, ctx, false)
  },
  /** 导出原型工程：用原生下拉展示叶子路径 */
  interactive(props, ctx) {
    return renderCascader(props || {}, ctx, true)
  },
}
