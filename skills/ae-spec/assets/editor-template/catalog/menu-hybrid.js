import { box, colorsOf, compose } from './_helpers.js'
import breadcrumb from './breadcrumb.js'
import sidenav from './sidenav.js'
import tabs from './tabs.js'
import topbar from './topbar.js'

/**
 * 混合菜单布局：页头放一级菜单，左侧放当前模块的二级菜单，右侧是内容区。
 * 由顶部栏 / 侧边导航 / 面包屑 / 标签页四个目录条目组合而成。
 */

export default {
  id: 'screen-menu-hybrid',
  kind: 'component',
  group: '页面模板',
  name: '混合菜单布局',
  size: { w: 1440, h: 900 },
  parts: { topbar: 'comp-topbar', sidenav: 'comp-sidenav', breadcrumb: 'comp-breadcrumb', tabs: 'comp-tabs' },
  defaultProps: {
    topbar: { title: '云枢管理系统', items: ['工作台', '组织管理', '系统管理', '运营中心'] },
    sidenav: {
      title: '组织管理',
      items: [
        { label: '用户管理', active: true },
        { label: '角色管理' },
        { label: '权限配置' },
        { label: '操作日志' },
      ],
    },
    breadcrumb: { items: ['首页', '组织管理', '用户管理'] },
    tabs: { items: ['用户管理', '角色管理'], active: 0 },
  },
  propSchema: [
    { key: 'topbar.title', label: '系统名', type: 'text' },
    { key: 'topbar.items', label: '一级菜单', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加一级菜单', group: '一级菜单' },
    { key: 'sidenav.title', label: '二级菜单标题', type: 'text' },
    {
      key: 'sidenav.items',
      label: '二级菜单',
      type: 'list',
      addLabel: '＋ 添加二级菜单',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '名称', type: 'text' },
          { key: 'page', label: '目标页面', type: 'page' },
          { key: 'active', label: '选中', type: 'boolean' },
        ],
      },
      group: '二级菜单',
    },
    { key: 'breadcrumb.items', label: '面包屑', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加路径节点', group: '内容区' },
    { key: 'tabs.items', label: '页签', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加页签', group: '内容区' },
    { key: 'tabs.active', label: '当前页签', type: 'number', group: '内容区' },
  ],
  render(props, ctx) {
    const p = props && typeof props === 'object' ? props : {}
    const c = colorsOf(ctx)
    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;background:' + (c.dark ? '#081626' : '#f4f6fa') + '">' +
      '<div style="flex:0 0 54px;min-height:0">' + compose(topbar, p.topbar, ctx, 'topbar') + '</div>' +
      '<div style="flex:1;min-height:0;display:flex">' +
      '<div style="flex:0 0 204px;min-height:0">' + compose(sidenav, p.sidenav, ctx, 'sidenav') + '</div>' +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column">' +
      '<div style="flex:0 0 auto;padding:8px 18px 0">' + compose(breadcrumb, p.breadcrumb, ctx, 'breadcrumb') + '</div>' +
      '<div style="flex:0 0 44px;min-height:0">' + compose(tabs, p.tabs, ctx, 'tabs') + '</div>' +
      '<div style="flex:1;min-height:0"></div>' +
      '</div>' +
      '</div>' +
      '</div>',
      {},
    )
  },
}
