import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 树木组件：组织架构、菜单树、分类树、权限树都用它。
 * nodes 采用嵌套结构，支持折叠、选中、勾选与图标。
 */

function renderNodes(nodes, options, depth, basePath) {
  const { theme, guides, checkable, activeId, expanded } = options
  const dark = theme === 'dark'
  return nodes
    .map((node, index) => {
      if (!node || typeof node !== 'object') return ''
      const children = Array.isArray(node.children) ? node.children : []
      const open = expanded.has(node.id) || node.expanded === true
      const active = node.id != null && String(node.id) === activeId
      const pad = 6 + depth * 16
      const nodePath = basePath + '.' + index
      const panelId = 'tree-' + nodePath.replace(/\./g, '-')
      const caret = children.length
        ? '<span style="width:12px;display:inline-flex;justify-content:center;color:' + (dark ? '#7dd3fc' : '#9aa4b2') + ';font-size:9px"><span data-caret>' + (open ? '▼' : '▶') + '</span></span>'
        : '<span style="width:12px"></span>'
      const checkbox = checkable
        ? '<span style="width:12px;height:12px;border-radius:3px;border:1px solid ' + (node.checked ? '#3b6ef5' : dark ? '#4b5563' : '#c3cbd9') + ';background:' + (node.checked ? '#3b6ef5' : 'transparent') + ';color:#fff;font-size:9px;display:inline-flex;align-items:center;justify-content:center;margin-right:2px">' + (node.checked ? '✓' : '') + '</span>'
        : ''
      const icon = node.icon ? '<span style="margin-right:4px;font-size:12px">' + esc(node.icon) + '</span>' : ''
      const count = node.count != null ? '<span style="margin-left:6px;font-size:11px;color:' + (dark ? '#7f97b8' : '#9aa4b2') + '">' + esc(node.count) + '</span>' : ''
      const row =
        '<div ' + (children.length
          ? ctrl('tree', node.label, { act: 'toggle', toggle: 'open', panel: panelId, open })
          : ctrl('tree', node.label, { act: 'toggle', toggle: 'group', group: 'tree-select', active })) +
        ' style="display:flex;align-items:center;gap:2px;cursor:pointer;padding:4px 6px 4px ' + pad + 'px;border-radius:5px;font-size:' + (13 - Math.min(2, depth)) + 'px;' +
        (active ? 'background:' + (dark ? 'rgba(88,200,255,.18)' : '#e4ebfd') + ';color:' + (dark ? '#bfe3ff' : '#3b6ef5') + ';font-weight:600' : 'color:' + (dark ? '#cbd5e1' : '#4b5563')) +
        '">' + caret + checkbox + icon + field(nodePath + '.label', node.label) + count + '</div>'
      const childHtml = children.length
        ? '<div data-ctrl-panel="' + panelId + '"' + (open ? '' : ' hidden') + '>' + renderNodes(children, options, depth + 1, nodePath + '.children') + '</div>'
        : ''
      return row + childHtml
    })
    .join('')
}

export default {
  id: 'comp-tree',
  kind: 'component',
  group: '数据展示',
  name: '树',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 3v10M4 6h6M4 10.5h6" stroke="currentColor" stroke-width="1.1" fill="none"/><rect x="9.5" y="4.5" width="4.5" height="3" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="9.5" y="9" width="4.5" height="3" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 220, h: 300 },
  defaultProps: {
    title: '组织架构',
    nodes: [
      {
        id: 'org',
        label: '云枢科技',
        expanded: true,
        children: [
          {
            id: 'rd',
            label: '研发部',
            expanded: true,
            children: [
              { id: 'rd-fe', label: '前端组' },
              { id: 'rd-be', label: '后端组' },
              { id: 'rd-qa', label: '测试组' },
            ],
          },
          { id: 'pd', label: '产品部', count: 12 },
          { id: 'op', label: '运营部', count: 8 },
        ],
      },
    ],
    activeId: 'rd',
    expanded: ['org', 'rd'],
    checkable: false,
    guides: true,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    {
      key: 'nodes',
      label: '节点',
      type: 'tree',
      addLabel: '＋ 添加节点',
      nodeFields: [
        { key: 'label', label: '名称', type: 'text' },
        { key: 'count', label: '计数', type: 'number' },
        { key: 'expanded', label: '默认展开', type: 'boolean' },
        { key: 'checked', label: '勾选', type: 'boolean' },
      ],
    },
    { key: 'activeId', label: '选中节点', type: 'text', group: '数据' },
    { key: 'expanded', label: '展开节点 ID', type: 'list', item: { type: 'text' }, group: '数据' },
    { key: 'checkable', label: '显示复选框', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const nodes = Array.isArray(props.nodes) ? props.nodes : []
    const expanded = new Set((Array.isArray(props.expanded) ? props.expanded : []).map(String))
    const head = props.title
      ? '<div style="padding:8px 10px;border-bottom:1px solid ' + (dark ? 'rgba(120,160,220,.18)' : '#eef1f6') + ';font-size:13px;font-weight:600;color:' + (dark ? '#dbe7f5' : '#1f2430') + '">' + field('title', props.title) + '</div>'
      : ''
    const body = nodes.length
      ? renderNodes(nodes, { theme, checkable: props.checkable === true, activeId: props.activeId == null ? '' : String(props.activeId), expanded }, 0, 'nodes')
      : '<div style="padding:20px 10px;text-align:center;font-size:12px;color:' + (dark ? '#64748b' : '#9aa4b2') + '">暂无节点</div>'
    return box('<div style="width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden">' + head + '<div style="flex:1;overflow:auto;padding:6px">' + body + '</div></div>', {
      bg: dark ? 'rgba(12,32,54,.6)' : '#ffffff',
      border: '1px solid ' + (dark ? 'rgba(120,160,220,.2)' : '#e3e6ec'),
      radius: 8,
    })
  },
}
