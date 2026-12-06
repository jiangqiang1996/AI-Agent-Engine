import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 列表页骨架：左侧树 + 右侧「筛选栏 + 工具条 + 表格 + 分页」。
 * 真实后台 80% 的页面都是这个结构，用它一次性铺完，避免手摆十几个元素。
 */

export default {
  id: 'screen-crud',
  kind: 'component',
  group: '页面模板',
  name: '列表页脚手架',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.8" y="2.5" width="4" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="7" y="2.5" width="7.2" height="3" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="7" y="6.6" width="7.2" height="6.9" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 1440, h: 900 },
  defaultProps: {
    /* 左侧树 */
    showTree: true,
    treeTitle: '组织架构',
    treeWidth: 220,
    treeNodes: [
      {
        label: '云枢科技',
        expanded: true,
        children: [
          { label: '研发部门', expanded: true, children: [{ label: '前端组' }, { label: '后端组' }] },
          { label: '产品部门' },
          { label: '运营部门' },
        ],
      },
    ],
    treeActive: '研发部门',

    /* 筛选 */
    filters: [
      { label: '用户名称', type: 'input', placeholder: '请输入用户名称' },
      { label: '手机号码', type: 'input', placeholder: '请输入手机号码' },
      { label: '状态', type: 'select', value: '全部', options: ['全部', '正常', '停用'] },
      { label: '创建时间', type: 'daterange' },
    ],

    /* 工具条 */
    actions: [
      { text: '新增', tone: 'primary' },
      { text: '修改', tone: 'default' },
      { text: '删除', tone: 'default' },
      { text: '导出', tone: 'default' },
    ],

    /* 表格 */
    columns: ['用户编号', '用户名称', '昵称', '部门', '手机号码', '状态', '创建时间'],
    rows: [
      ['0001', 'admin', '云枢', '总裁办', '15888888888', { tag: '正常', tone: 'success' }, '2026-01-05 09:12'],
      ['0002', 'zhangsan', '张三', '研发部门', '13700000001', { tag: '停用', tone: 'danger' }, '2026-02-11 10:05'],
      ['0003', 'lisi', '李四', '产品部门', '13700000002', { tag: '正常', tone: 'success' }, '2026-02-12 08:41'],
      ['0004', 'wangwu', '王五', '运营部门', '13700000003', { tag: '正常', tone: 'success' }, '2026-02-18 16:22'],
      ['0005', 'zhaoliu', '赵六', '市场部门', '13700000004', { tag: '正常', tone: 'success' }, '2026-03-01 11:47'],
    ],
    total: 128,
    page: 1,
    pageSize: 10,
  },
  propSchema: [
    { key: 'showTree', label: '显示左侧树', type: 'boolean', group: '布局' },
    { key: 'treeTitle', label: '树标题', type: 'text', group: '布局' },
    { key: 'treeWidth', label: '树宽度', type: 'number', group: '布局' },
    { key: 'treeNodes', label: '树节点 JSON', type: 'json', group: '数据' },
    { key: 'treeActive', label: '树选中项', type: 'text', group: '数据' },
    { key: 'filters', label: '筛选项 JSON', type: 'json', group: '数据' },
    { key: 'actions', label: '工具条 JSON', type: 'json', group: '数据' },
    { key: 'columns', label: '表格列 JSON', type: 'json', group: '数据' },
    { key: 'rows', label: '表格行 JSON', type: 'json', group: '数据' },
    { key: 'total', label: '总条数', type: 'number', group: '数据' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'
    const line = dark ? 'rgba(120,160,220,.18)' : '#e3e6ec'
    const cardBg = dark ? 'rgba(12,32,54,.55)' : '#ffffff'
    const treeWidth = Math.max(120, num(props.treeWidth, 220))
    const showTree = props.showTree !== false

    /* 左侧树 */
    const renderNodes = (nodes, depth, trail) => (Array.isArray(nodes) ? nodes : []).map((node, index) => {
      if (!node || typeof node !== 'object') return ''
      const children = Array.isArray(node.children) ? node.children : []
      const open = node.expanded === true
      const active = props.treeActive && String(node.label) === String(props.treeActive)
      const path = trail ? trail + '-' + index : String(index)
      const panelId = 'crud-tree-' + path
      const caret = children.length
        ? '<span style="width:12px;font-size:9px;color:' + muted + '"><span data-caret>' + (open ? '▼' : '▶') + '</span></span>'
        : '<span style="width:12px"></span>'
      const row =
        '<div ' + (children.length
          ? ctrl('tree', node.label, { act: 'toggle', toggle: 'open', panel: panelId, open })
          : ctrl('tree', node.label, { act: 'toggle', toggle: 'group', group: 'crud-tree', active })) +
        ' style="display:flex;align-items:center;gap:2px;cursor:pointer;padding:4px 6px 4px ' + (6 + depth * 14) + 'px;border-radius:5px;font-size:' + (13 - Math.min(2, depth)) + 'px;' +
        (active ? 'background:' + (dark ? 'rgba(88,200,255,.18)' : '#e4ebfd') + ';color:' + (dark ? '#bfe3ff' : '#3b6ef5') + ';font-weight:600' : 'color:' + (dark ? '#cbd5e1' : '#4b5563')) + '">' +
        caret + esc(node.label || '') + '</div>'
      const childHtml = children.length
        ? '<div data-ctrl-panel="' + panelId + '"' + (open ? '' : ' hidden') + '>' + renderNodes(children, depth + 1, path) + '</div>'
        : ''
      return row + childHtml
    }).join('')

    const tree = showTree
      ? '<div style="flex:0 0 ' + treeWidth + 'px;display:flex;flex-direction:column;overflow:hidden;border-right:1px solid ' + line + ';background:' + cardBg + '">' +
        '<div style="padding:9px 12px;border-bottom:1px solid ' + line + ';font-size:13px;font-weight:600;color:' + ink + '">' + field('treeTitle', props.treeTitle) + '</div>' +
        '<div style="flex:1;overflow:auto;padding:6px">' + renderNodes(props.treeNodes, 0) + '</div></div>'
      : ''

    /* 筛选栏 */
    const filters = Array.isArray(props.filters) ? props.filters : []
    const filterCells = filters.map((item, index) => {
      const value = item && item.value != null ? String(item.value) : ''
      const control = item && item.type === 'select'
        ? '<div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;border:1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d0d7e6') + ';border-radius:6px;background:' + (dark ? 'rgba(10,24,42,.7)' : '#fff') + ';color:' + (value ? ink : muted) + ';font-size:12px"><span>' + esc(value || '全部') + '</span><span style="font-size:9px">▼</span></div>'
        : item && item.type === 'daterange'
          ? '<div style="display:flex;align-items:center;gap:4px"><div style="flex:1;height:32px;display:flex;align-items:center;padding:0 8px;border:1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d0d7e6') + ';border-radius:6px;background:' + (dark ? 'rgba(10,24,42,.7)' : '#fff') + ';color:' + muted + ';font-size:12px">开始日期</div><span style="color:' + muted + '">~</span><div style="flex:1;height:32px;display:flex;align-items:center;padding:0 8px;border:1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d0d7e6') + ';border-radius:6px;background:' + (dark ? 'rgba(10,24,42,.7)' : '#fff') + ';color:' + muted + ';font-size:12px">结束日期</div></div>'
          : '<div style="height:32px;display:flex;align-items:center;padding:0 8px;border:1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d0d7e6') + ';border-radius:6px;background:' + (dark ? 'rgba(10,24,42,.7)' : '#fff') + ';color:' + muted + ';font-size:12px">' + esc(item && item.placeholder || '请输入') + '</div>'
      return '<div style="min-width:0">' +
        '<div style="font-size:12px;color:' + muted + ';margin-bottom:4px">' + field('filters.' + index + '.label', item && item.label) + '</div>' +
        control + '</div>'
    }).join('')

    const filterBar =
      '<div style="display:grid;grid-template-columns:repeat(' + Math.max(2, Math.min(4, filters.length)) + ',minmax(0,1fr));gap:12px;padding:12px 14px;border-bottom:1px solid ' + line + '">' + filterCells +
      '<div style="grid-column:1/-1;display:flex;gap:8px">' +
      '<span ' + ctrl('button', '搜索', { act: 'local' }) + ' style="height:32px;display:inline-flex;align-items:center;padding:0 16px;border-radius:6px;cursor:pointer;background:#3b6ef5;color:#fff;font-size:12px">搜索</span>' +
      '<span ' + ctrl('button', '重置', { act: 'local' }) + ' style="height:32px;display:inline-flex;align-items:center;padding:0 16px;border-radius:6px;cursor:pointer;border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';color:' + (dark ? '#cbd5e1' : '#374151') + ';font-size:12px">重置</span>' +
      '</div></div>'

    /* 工具条 */
    const actions = Array.isArray(props.actions) ? props.actions : []
    const actionBar = '<div style="display:flex;gap:8px;padding:10px 14px;flex-wrap:wrap">' + actions.map((item, index) => {
      const primary = item && item.tone === 'primary'
      return '<span ' + ctrl('button', item && item.text, { act: 'nav', page: item && item.page, link: item && item.link }) + ' style="height:30px;display:inline-flex;align-items:center;padding:0 13px;border-radius:6px;cursor:pointer;font-size:12px;' +
        (primary ? 'background:#3b6ef5;color:#fff' : 'border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';color:' + (dark ? '#cbd5e1' : '#374151')) + '">' +
        field('actions.' + index + '.text', item && item.text) + '</span>'
    }).join('') + '</div>'

    /* 表格 */
    const columns = Array.isArray(props.columns) ? props.columns : []
    const rows = Array.isArray(props.rows) ? props.rows : []
    const head = '<thead><tr>' + columns.map((column) =>
      '<th style="padding:7px 10px;border-bottom:1px solid ' + line + ';background:' + (dark ? 'rgba(80,140,220,.12)' : '#f5f7fb') + ';color:' + (dark ? '#a8c6ea' : '#52606d') + ';font-size:12px;font-weight:600;text-align:left;white-space:nowrap">' + field('columns.' + columns.indexOf(column), column) + '</th>',
    ).join('') + '</tr></thead>'
    const body = rows.map((row, rowIndex) => '<tr>' + (Array.isArray(row) ? row : []).map((cell) => {
      let html
      if (cell && typeof cell === 'object' && cell.tag != null) {
        const tones = { success: ['#e6f7ee', '#0aa46b', '#5ff0a8'], danger: ['#fdeaea', '#dc2626', '#f87171'], warning: ['#fff4e0', '#d97706', '#fbbf24'], info: ['#e8f0ff', '#3b6ef5', '#7dd3fc'] }
        const tone = tones[cell.tone] || tones.info
        html = '<span style="display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;background:' + (dark ? 'rgba(148,163,184,.16)' : tone[0]) + ';color:' + (dark ? tone[2] : tone[1]) + '">' + esc(cell.tag) + '</span>'
      } else if (cell && typeof cell === 'object' && cell.link != null) {
        html = '<span style="color:' + (dark ? '#7dd3fc' : '#3b6ef5') + '">' + esc(cell.link) + '</span>'
      } else {
        html = esc(cell == null ? '-' : cell)
      }
      return '<td style="padding:7px 10px;border-bottom:1px solid ' + line + ';font-size:12px;color:' + (dark ? '#cbd5e1' : '#374151') + '">' + html + '</td>'
    }).join('') + '</tr>').join('')

    const table = '<div style="flex:1;overflow:auto;padding:0 14px"><table style="width:100%;border-collapse:collapse;table-layout:auto">' + head +
      '<tbody>' + (body || '<tr><td colspan="' + Math.max(1, columns.length) + '" style="padding:28px;text-align:center;color:' + muted + ';font-size:12px">暂无数据</td></tr>') + '</tbody></table></div>'

    /* 分页 */
    const total = num(props.total, 0)
    const pageSize = Math.max(1, num(props.pageSize, 10))
    const page = Math.max(1, num(props.page, 1))
    const pageCount = Math.max(1, Math.ceil(total / pageSize))
    let pageBtns = ''
    for (let i = 1; i <= Math.min(pageCount, 5); i += 1) {
      pageBtns += '<span ' + ctrl('pager', String(i), { act: 'toggle', toggle: 'group', group: 'crud-pager', active: i === page }) + ' style="min-width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border-radius:5px;cursor:pointer;font-size:12px;' +
        (i === page ? 'background:#3b6ef5;color:#fff' : 'border:1px solid ' + (dark ? 'rgba(120,160,220,.3)' : '#d0d7e6') + ';color:' + (dark ? '#cbd5e1' : '#374151')) + '">' + i + '</span>'
    }
    const pager = '<div style="display:flex;align-items:center;gap:6px;padding:10px 14px;border-top:1px solid ' + line + '">' + pageBtns +
      '<span style="font-size:12px;color:' + muted + ';margin-left:6px">共 ' + pageCount + ' 页 / ' + total + ' 条</span></div>'

    const right = '<div style="flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden">' + filterBar + actionBar + table + pager + '</div>'

    return box('<div style="width:100%;height:100%;display:flex;overflow:hidden;background:' + cardBg + '">' + tree + right + '</div>', {
      border: '1px solid ' + (dark ? 'rgba(120,160,220,.2)' : '#e3e6ec'),
      radius: 8,
    })
  },
}
