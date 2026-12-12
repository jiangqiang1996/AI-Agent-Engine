import { box, colorsOf, compose } from './_helpers.js'
import filter from './filter.js'
import pagination from './pagination.js'
import table from './table.js'
import toolbar from './toolbar.js'
import tree from './tree.js'

/**
 * 列表页脚手架：左侧树 + 右侧「筛选栏 + 工具条 + 表格 + 分页」。
 * 五个部分都由现有目录条目组合而成（不重画一套仿制品），
 * props 按命名空间分别传给子条目，就地改字也写回各自的命名空间。
 */

export default {
  id: 'screen-crud',
  kind: 'component',
  group: '页面模板',
  name: '列表页脚手架',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.8" y="2.5" width="4" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="7" y="2.5" width="7.2" height="3" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="7" y="6.6" width="7.2" height="6.9" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 1440, h: 900 },
  parts: { tree: 'comp-tree', filter: 'comp-filter', toolbar: 'comp-toolbar', table: 'comp-table', pager: 'comp-pagination' },
  defaultProps: {
    showTree: true,
    treeWidth: 220,
    tree: {
      title: '组织架构',
      nodes: [
        {
          id: 'org',
          label: '云枢科技',
          expanded: true,
          children: [
            { id: 'rd', label: '研发部门', expanded: true, children: [{ id: 'rd-fe', label: '前端组' }, { id: 'rd-be', label: '后端组' }] },
            { id: 'pd', label: '产品部门' },
            { id: 'op', label: '运营部门' },
          ],
        },
      ],
      activeId: 'rd',
      expanded: ['org', 'rd'],
      checkable: false,
    },
    filter: {
      items: [
        { label: '用户名称', type: 'input', placeholder: '请输入用户名称' },
        { label: '手机号码', type: 'input', placeholder: '请输入手机号码' },
        { label: '状态', type: 'select', value: '全部', options: ['全部', '正常', '停用'] },
        { label: '创建时间', type: 'daterange' },
      ],
      columns: 4,
      searchText: '搜索',
      resetText: '重置',
    },
    toolbar: {
      items: [
        { text: '新增', tone: 'primary' },
        { text: '修改', tone: 'default' },
        { text: '删除', tone: 'default' },
        { text: '导出', tone: 'default' },
      ],
    },
    table: {
      columns: ['用户编号', '用户名称', '昵称', '部门', '手机号码', '状态', '创建时间'],
      rows: [
        ['0001', 'admin', '云枢', '总裁办', '15888888888', { tag: '正常', tone: 'success' }, '2026-01-05 09:12'],
        ['0002', 'zhangsan', '张三', '研发部门', '13700000001', { tag: '停用', tone: 'danger' }, '2026-02-11 10:05'],
        ['0003', 'lisi', '李四', '产品部门', '13700000002', { tag: '正常', tone: 'success' }, '2026-02-12 08:41'],
        ['0004', 'wangwu', '王五', '运营部门', '13700000003', { tag: '正常', tone: 'success' }, '2026-02-18 16:22'],
        ['0005', 'zhaoliu', '赵六', '市场部门', '13700000004', { tag: '正常', tone: 'success' }, '2026-03-01 11:47'],
      ],
    },
    pager: { total: 128, page: 1, pageSize: 10 },
  },
  propSchema: [
    { key: 'showTree', label: '显示左侧树', type: 'boolean', group: '布局' },
    { key: 'treeWidth', label: '树宽度', type: 'number', group: '布局' },
    { key: 'tree.title', label: '树标题', type: 'text', group: '左侧树' },
    {
      key: 'tree.nodes',
      label: '树节点',
      type: 'tree',
      addLabel: '＋ 添加树节点',
      nodeFields: [
        { key: 'label', label: '名称', type: 'text' },
        { key: 'expanded', label: '默认展开', type: 'boolean' },
      ],
      group: '左侧树',
    },
    { key: 'tree.activeId', label: '树选中节点', type: 'text', group: '左侧树' },
    {
      key: 'filter.items',
      label: '筛选项',
      type: 'list',
      addLabel: '＋ 添加筛选项',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '标签', type: 'text' },
          { key: 'type', label: '类型', type: 'select', options: ['input', 'select', 'daterange'] },
          { key: 'placeholder', label: '占位文字', type: 'text' },
          { key: 'value', label: '默认值', type: 'text' },
          { key: 'options', label: '选项', type: 'list', item: { type: 'text' } },
        ],
      },
      group: '筛选栏',
    },
    { key: 'filter.columns', label: '筛选栏列数', type: 'number', group: '筛选栏' },
    { key: 'filter.searchText', label: '搜索按钮', type: 'text', group: '筛选栏' },
    { key: 'filter.resetText', label: '重置按钮', type: 'text', group: '筛选栏' },
    {
      key: 'toolbar.items',
      label: '工具条按钮',
      type: 'list',
      addLabel: '＋ 添加按钮',
      item: {
        type: 'object',
        fields: [
          { key: 'text', label: '文字', type: 'text' },
          { key: 'tone', label: '风格', type: 'select', options: ['primary', 'default', 'danger'] },
          { key: 'page', label: '目标页面', type: 'page' },
        ],
      },
      group: '工具条',
    },
    { key: 'table.columns', label: '表格列', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加列', group: '表格' },
    { key: 'table.rows', label: '表格行 JSON', type: 'json', group: '表格' },
    { key: 'pager.total', label: '总条数', type: 'number', group: '分页' },
    { key: 'pager.page', label: '当前页', type: 'number', group: '分页' },
    { key: 'pager.pageSize', label: '每页条数', type: 'number', group: '分页' },
  ],
  render(props, ctx) {
    const p = props && typeof props === 'object' ? props : {}
    const c = colorsOf(ctx)
    const treeWidth = Math.max(120, Number(p.treeWidth) || 220)
    const treeHtml = p.showTree === false
      ? ''
      : '<div style="flex:0 0 ' + treeWidth + 'px;min-height:0">' + compose(tree, p.tree, ctx, 'tree') + '</div>'
    return box(
      '<div style="width:100%;height:100%;display:flex;overflow:hidden;background:' + (c.dark ? 'rgba(12,32,54,.55)' : '#ffffff') + '">' +
      treeHtml +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden">' +
      '<div style="flex:0 0 auto">' + compose(filter, p.filter, ctx, 'filter') + '</div>' +
      '<div style="flex:0 0 auto">' + compose(toolbar, p.toolbar, ctx, 'toolbar') + '</div>' +
      '<div style="flex:1;min-height:0">' + compose(table, p.table, ctx, 'table') + '</div>' +
      '<div style="flex:0 0 auto">' + compose(pagination, p.pager, ctx, 'pager') + '</div>' +
      '</div>' +
      '</div>',
      {
        border: '1px solid ' + (c.dark ? 'rgba(120,160,220,.2)' : '#e3e6ec'),
        radius: 8,
      },
    )
  },
}
