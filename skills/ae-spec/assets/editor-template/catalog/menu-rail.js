import { box, colorsOf, compose } from './_helpers.js'
import breadcrumb from './breadcrumb.js'
import sidenav from './sidenav.js'
import topbar from './topbar.js'
import tree from './tree.js'

/**
 * 双栏菜单布局：窄图标栏 + 树形子菜单 + 内容区。
 * 由顶部栏 / 侧边导航 / 树 / 面包屑四个目录条目组合而成，
 * 树负责多级菜单的展开与选中，图标栏只负责切换模块。
 */

export default {
  id: 'screen-menu-rail',
  kind: 'component',
  group: '页面模板',
  name: '双栏菜单布局',
  size: { w: 1440, h: 900 },
  parts: { topbar: 'comp-topbar', sidenav: 'comp-sidenav', submenu: 'comp-tree', breadcrumb: 'comp-breadcrumb' },
  defaultProps: {
    topbar: { title: '云枢管理系统', items: ['消息', '帮助', '退出'] },
    sidenav: {
      title: '菜单',
      items: [
        { label: '工作台' },
        { label: '用户' },
        { label: '内容', active: true },
        { label: '设置' },
      ],
    },
    submenu: {
      title: '内容管理',
      nodes: [
        {
          id: 'content',
          label: '内容管理',
          expanded: true,
          children: [
            { id: 'article', label: '文章管理' },
            { id: 'topic', label: '话题管理' },
            { id: 'comment', label: '评论管理' },
          ],
        },
        {
          id: 'audit',
          label: '审核中心',
          children: [
            { id: 'audit-pending', label: '待审核' },
            { id: 'audit-done', label: '已审核' },
          ],
        },
      ],
      activeId: 'article',
      expanded: ['content'],
      checkable: false,
    },
    breadcrumb: { items: ['首页', '内容管理', '文章管理'] },
  },
  propSchema: [
    { key: 'topbar.title', label: '系统名', type: 'text' },
    { key: 'topbar.items', label: '页头快捷菜单', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加菜单项', group: '页头' },
    { key: 'sidenav.title', label: '图标栏标题', type: 'text' },
    {
      key: 'sidenav.items',
      label: '图标栏菜单',
      type: 'list',
      addLabel: '＋ 添加图标项',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '名称', type: 'text' },
          { key: 'page', label: '目标页面', type: 'page' },
          { key: 'active', label: '选中', type: 'boolean' },
        ],
      },
      group: '图标栏',
    },
    { key: 'submenu.title', label: '子菜单标题', type: 'text' },
    {
      key: 'submenu.nodes',
      label: '子菜单节点',
      type: 'tree',
      addLabel: '＋ 添加节点',
      nodeFields: [
        { key: 'label', label: '名称', type: 'text' },
        { key: 'count', label: '计数', type: 'number' },
        { key: 'expanded', label: '默认展开', type: 'boolean' },
      ],
      group: '子菜单',
    },
    { key: 'submenu.activeId', label: '选中节点', type: 'text', group: '子菜单' },
    { key: 'submenu.expanded', label: '展开节点 ID', type: 'list', item: { type: 'text' }, group: '子菜单' },
    { key: 'breadcrumb.items', label: '面包屑', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加路径节点', group: '内容区' },
  ],
  render(props, ctx) {
    const p = props && typeof props === 'object' ? props : {}
    const c = colorsOf(ctx)
    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;background:' + (c.dark ? '#081626' : '#f4f6fa') + '">' +
      '<div style="flex:0 0 54px;min-height:0">' + compose(topbar, p.topbar, ctx, 'topbar') + '</div>' +
      '<div style="flex:1;min-height:0;display:flex">' +
      '<div style="flex:0 0 96px;min-height:0">' + compose(sidenav, p.sidenav, ctx, 'sidenav') + '</div>' +
      '<div style="flex:0 0 220px;min-height:0">' + compose(tree, p.submenu, ctx, 'submenu') + '</div>' +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column">' +
      '<div style="flex:0 0 auto;padding:8px 18px 0">' + compose(breadcrumb, p.breadcrumb, ctx, 'breadcrumb') + '</div>' +
      '<div style="flex:1;min-height:0"></div>' +
      '</div>' +
      '</div>' +
      '</div>',
      {},
    )
  },
}
