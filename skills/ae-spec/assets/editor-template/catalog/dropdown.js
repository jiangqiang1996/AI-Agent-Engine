import { esc, ctrl, colorsOf } from './_helpers.js'

/**
 * 下拉菜单（Element Plus Dropdown）：
 * 触发器 + 菜单面板，菜单项可带目标页；导出运行时里点菜单项会跳转或给出提示。
 */

function normalizeItems(value) {
  return (Array.isArray(value) ? value : []).map((item, index) => {
    const row = item && typeof item === 'object' ? item : { label: item }
    return {
      label: String(row.label == null ? row.text == null ? '' : row.text : row.label),
      page: row.page ? String(row.page) : '',
      disabled: Boolean(row.disabled),
      divider: Boolean(row.divider),
      danger: Boolean(row.danger),
      key: String(row.key == null ? index : row.key),
    }
  })
}

function renderDropdown(props, ctx, native) {
  const c = colorsOf(ctx)
  const items = normalizeItems(props.items)
  const open = props.open !== false
  const triggerText = props.trigger || '更多操作'
  if (native) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:4px;padding:12px">
      <label style="font-size:12px;color:${c.muted}">${esc(props.label || '操作')}</label>
      <select style="height:32px;border:1px solid ${c.border};border-radius:6px;background:${c.field};color:${c.ink};font:inherit;font-size:12px;padding:0 8px">
        ${items.filter((item) => !item.divider).map((item) => `<option${item.disabled ? ' disabled' : ''}>${esc(item.label)}</option>`).join('')}
      </select>
    </div>`
  }
  return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;padding:12px;background:transparent;overflow:hidden">
    <span ${ctrl('button', triggerText, { act: 'toggle', toggle: 'open', panel: 'dropdown-panel', open })} style="display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:1px solid ${c.border};border-radius:6px;background:${c.panel};color:${c.ink};font-size:12px;cursor:pointer">${esc(triggerText)}<span data-caret style="font-size:9px;color:${c.faint}">${open ? '▾' : '▸'}</span></span>
    <div data-ctrl-panel="dropdown-panel" style="margin-top:5px;width:176px;padding:4px;border:1px solid ${c.line};border-radius:6px;background:${c.panel};box-shadow:0 8px 22px rgba(15,23,42,.12);display:flex;flex-direction:column;gap:1px" ${open ? '' : 'hidden'}>
      ${items.map((item) => item.divider
        ? `<span style="height:1px;margin:4px 6px;background:${c.softLine}"></span>`
        : `<span ${ctrl('button', item.label, { act: item.page ? 'nav' : 'local', page: item.page || undefined })} style="display:flex;align-items:center;gap:6px;padding:5px 9px;border-radius:4px;font-size:12px;cursor:${item.disabled ? 'not-allowed' : 'pointer'};color:${item.disabled ? c.faint : item.danger ? '#dc2626' : c.body}">${esc(item.label)}${item.page ? `<span style="margin-left:auto;color:${c.faint};font-size:9px">›</span>` : ''}</span>`).join('')}
    </div>
  </div>`
}

export default {
  id: 'comp-dropdown',
  kind: 'component',
  group: '导航与布局',
  name: '下拉菜单',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="3" width="12" height="3" rx="1" fill="none" stroke="currentColor"/><rect x="2" y="8" width="12" height="5" rx="1" fill="none" stroke="currentColor"/><path d="M11 9.5h2" stroke="currentColor"/></svg>',
  size: { w: 240, h: 220 },
  defaultProps: {
    trigger: '更多操作',
    open: true,
    items: [
      { label: '编辑资料' },
      { label: '复制链接' },
      { divider: true },
      { label: '停用账号', danger: true },
    ],
  },
  propSchema: [
    { key: 'trigger', label: '触发器文字', type: 'text' },
    {
      key: 'items',
      label: '菜单项',
      type: 'list',
      addLabel: '＋ 添加菜单项',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '名称', type: 'text' },
          { key: 'page', label: '目标页面', type: 'page' },
          { key: 'divider', label: '分隔线', type: 'boolean' },
          { key: 'danger', label: '危险色', type: 'boolean' },
          { key: 'disabled', label: '禁用', type: 'boolean' },
        ],
      },
    },
    { key: 'open', label: '默认展开', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    return renderDropdown(props || {}, ctx, false)
  },
  interactive(props, ctx) {
    return renderDropdown(props || {}, ctx, true)
  },
}
