import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 穿梭框（Element Plus Transfer）：
 * 左右两栏列表 + 勾选 + 中间移动按钮，适合「角色授权」「字段选择」这类二选一集合。
 */

function normalizeItems(props) {
  const list = Array.isArray(props.items) ? props.items : []
  return list.map((item, index) => {
    const value = item && typeof item === 'object' ? item : { label: item }
    return {
      key: String(value.key == null ? index : value.key),
      label: String(value.label == null ? value.text == null ? '' : value.text : value.label),
      disabled: Boolean(value.disabled),
    }
  })
}

function checkedSet(props) {
  return new Set((Array.isArray(props.value) ? props.value : []).map(String))
}

function renderRow(item, checked, c) {
  const box = checked
    ? `<span style="width:13px;height:13px;border-radius:3px;background:${c.accent};color:#fff;font-size:9px;display:inline-flex;align-items:center;justify-content:center">✓</span>`
    : `<span style="width:13px;height:13px;border-radius:3px;border:1px solid ${c.border};display:inline-block"></span>`
  return `<div ${ctrl('button', item.label, { act: 'local' })} style="display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:5px;font-size:12px;color:${item.disabled ? c.faint : c.body};cursor:${item.disabled ? 'not-allowed' : 'pointer'};${checked ? `background:${c.dark ? 'rgba(59,110,245,.18)' : '#eef4ff'};` : ''}">${box}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.label)}</span></div>`
}

function renderPanel(title, items, checked, c, searchable, emptyText) {
  const search = searchable
    ? `<div style="display:flex;align-items:center;gap:6px;margin:6px 8px;padding:0 8px;height:26px;border:1px solid ${c.border};border-radius:5px;background:${c.field};color:${c.faint};font-size:11px"><span>⌕</span><span>搜索</span></div>`
    : ''
  const rows = items.length
    ? items.map((item) => renderRow(item, checked.has(item.key), c)).join('')
    : `<div style="padding:12px;text-align:center;color:${c.faint};font-size:11px">${esc(emptyText)}</div>`
  return [
    `<div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;border:1px solid ${c.line};border-radius:6px;background:${c.field};overflow:hidden">`,
    `<div style="display:flex;align-items:center;gap:6px;padding:7px 9px;border-bottom:1px solid ${c.softLine};font-size:12px;font-weight:600;color:${c.ink}">${esc(title)}<span style="margin-left:auto;font-weight:400;color:${c.muted};font-size:10px">${items.length} 项</span></div>`,
    search,
    `<div style="flex:1;overflow:auto;padding:2px 4px 6px">${rows}</div>`,
    '</div>',
  ].join('')
}

function renderTransfer(props, ctx, native) {
  const c = colorsOf(ctx)
  const items = normalizeItems(props)
  const checked = checkedSet(props)
  const left = items.filter((item) => !checked.has(item.key))
  const right = items.filter((item) => checked.has(item.key))
  const buttonStyle = `width:100%;height:26px;border:1px solid ${c.border};border-radius:5px;background:${c.panel};color:${c.body};font:inherit;font-size:11px;cursor:pointer`
  const middle = native
    ? `<button type="button" ${ctrl('button', '移到右侧', { act: 'local' })} style="${buttonStyle}">→</button><button type="button" ${ctrl('button', '移到左侧', { act: 'local' })} style="${buttonStyle}">←</button>`
    : `<span ${ctrl('button', '移到右侧', { act: 'local' })} style="${buttonStyle};display:flex;align-items:center;justify-content:center">→</span><span ${ctrl('button', '移到左侧', { act: 'local' })} style="${buttonStyle};display:flex;align-items:center;justify-content:center">←</span>`
  return [
    `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:hidden">`,
    `<div style="display:flex;align-items:baseline;gap:8px"><span style="font-size:13px;font-weight:600;color:${c.ink}">${esc(props.title || '穿梭框')}</span><span style="font-size:10px;color:${c.muted}">${checked.size} 项已选</span></div>`,
    '<div style="flex:1;min-height:0;display:flex;align-items:stretch;gap:8px">',
    renderPanel(props.leftTitle || '待选列表', left, new Set(), c, props.searchable !== false, '没有待选项'),
    `<div style="flex:0 0 42px;display:flex;flex-direction:column;justify-content:center;gap:6px">${middle}</div>`,
    renderPanel(props.rightTitle || '已选列表', right, new Set(right.map((item) => item.key)), c, props.searchable !== false, '还没有选择'),
    '</div>',
    `<div style="display:flex;align-items:center;gap:8px;font-size:10px;color:${c.muted}"><span>共 ${items.length} 项</span><span style="margin-left:auto">点击条目切换选中</span></div>`,
    '</div>',
  ].join('')
}

export default {
  id: 'comp-transfer',
  kind: 'component',
  group: '表单',
  name: '穿梭框',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="2.5" width="5" height="11" rx="1" fill="none" stroke="currentColor"/><rect x="9.5" y="2.5" width="5" height="11" rx="1" fill="none" stroke="currentColor"/><path d="M7 6l1.5 0M7 10l1.5 0" stroke="currentColor"/></svg>',
  size: { w: 640, h: 340 },
  defaultProps: {
    title: '角色授权',
    leftTitle: '待选权限',
    rightTitle: '已选权限',
    searchable: true,
    items: [
      { key: 'user:read', label: '用户查看' },
      { key: 'user:write', label: '用户编辑' },
      { key: 'role:read', label: '角色查看' },
      { key: 'role:write', label: '角色编辑' },
      { key: 'order:read', label: '订单查看', disabled: true },
    ],
    value: ['user:read', 'role:read'],
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'items', label: '数据 JSON', type: 'json', group: '数据' },
    { key: 'value', label: '已选 key JSON', type: 'json', group: '数据' },
    { key: 'leftTitle', label: '左栏标题', type: 'text' },
    { key: 'rightTitle', label: '右栏标题', type: 'text' },
    { key: 'searchable', label: '显示搜索', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    return renderTransfer(props || {}, ctx, false)
  },
  /** 导出原型工程：输出真实复选框与按钮 */
  interactive(props, ctx) {
    const c = colorsOf(ctx)
    const items = normalizeItems(props || {})
    const checked = checkedSet(props || {})
    const row = (item) => `<label style="display:flex;align-items:center;gap:7px;padding:5px 8px;font-size:12px;color:${c.body}"><input type="checkbox"${checked.has(item.key) ? ' checked' : ''} style="accent-color:${c.accent}">${esc(item.label)}</label>`
    return `<div style="width:100%;height:100%;display:grid;grid-template-columns:1fr 42px 1fr;gap:8px;padding:12px;background:${c.panel};border:1px solid ${c.line};border-radius:8px;overflow:auto">
      <div><div style="font-size:12px;font-weight:600;color:${c.ink};margin-bottom:4px">${esc((props || {}).leftTitle || '待选列表')}</div>${items.filter((item) => !checked.has(item.key)).map(row).join('')}</div>
      <div style="display:flex;flex-direction:column;justify-content:center;gap:6px"><button type="button" ${ctrl('button', '移到右侧', { act: 'local' })}>→</button><button type="button" ${ctrl('button', '移到左侧', { act: 'local' })}>←</button></div>
      <div><div style="font-size:12px;font-weight:600;color:${c.ink};margin-bottom:4px">${esc((props || {}).rightTitle || '已选列表')}</div>${items.filter((item) => checked.has(item.key)).map(row).join('')}</div>
    </div>`
  },
}
