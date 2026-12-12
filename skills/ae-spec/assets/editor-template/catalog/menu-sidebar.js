import { box, colorsOf, compose } from './_helpers.js'
import breadcrumb from './breadcrumb.js'
import sidenav from './sidenav.js'
import tabs from './tabs.js'
import topbar from './topbar.js'

/**
 * 侧边菜单布局：左侧整列菜单贯穿全高，右侧是页头 + 面包屑 + 页签 + 内容区。
 * 由侧边导航 / 顶部栏 / 面包屑 / 标签页四个目录条目组合而成，不重复实现菜单。
 */

export default {
  id: 'screen-menu-sidebar',
  kind: 'component',
  group: '页面模板',
  name: '侧边菜单布局',
  size: { w: 1440, h: 900 },
  parts: { sidenav: 'comp-sidenav', topbar: 'comp-topbar', breadcrumb: 'comp-breadcrumb', tabs: 'comp-tabs' },
  defaultProps: {
    sidenav: {
      title: '云枢管理系统',
      items: [
        { label: '工作台', active: true },
        { label: '内容管理' },
        { label: '用户与权限' },
        { label: '消息中心' },
        { label: '系统设置' },
      ],
    },
    topbar: { title: '工作台', items: ['消息', '帮助', '退出'] },
    breadcrumb: { items: ['首页', '工作台'] },
    tabs: { items: ['工作台', '用户管理'], active: 0 },
  },
  propSchema: [
    { key: 'sidenav.title', label: '系统名', type: 'text' },
    {
      key: 'sidenav.items',
      label: '侧边菜单',
      type: 'list',
      addLabel: '＋ 添加菜单项',
      item: {
        type: 'object',
        fields: [
          { key: 'label', label: '名称', type: 'text' },
          { key: 'page', label: '目标页面', type: 'page' },
          { key: 'active', label: '选中', type: 'boolean' },
        ],
      },
      group: '侧边菜单',
    },
    { key: 'topbar.title', label: '页头标题', type: 'text' },
    { key: 'topbar.items', label: '页头快捷菜单', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加菜单项', group: '页头' },
    { key: 'breadcrumb.items', label: '面包屑', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加路径节点', group: '内容区' },
    { key: 'tabs.items', label: '页签', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加页签', group: '内容区' },
    { key: 'tabs.active', label: '当前页签', type: 'number', group: '内容区' },
  ],
  render(props, ctx) {
    const p = props && typeof props === 'object' ? props : {}
    const c = colorsOf(ctx)
    return box(
      '<div style="width:100%;height:100%;display:flex;overflow:hidden">' +
      '<div style="flex:0 0 204px;min-height:0">' + compose(sidenav, p.sidenav, ctx, 'sidenav') + '</div>' +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column;background:' + (c.dark ? '#081626' : '#f4f6fa') + '">' +
      '<div style="flex:0 0 54px;min-height:0">' + compose(topbar, p.topbar, ctx, 'topbar') + '</div>' +
      '<div style="flex:0 0 auto;padding:8px 18px 0">' + compose(breadcrumb, p.breadcrumb, ctx, 'breadcrumb') + '</div>' +
      '<div style="flex:0 0 44px;min-height:0">' + compose(tabs, p.tabs, ctx, 'tabs') + '</div>' +
      '<div style="flex:1;min-height:0"></div>' +
      '</div>' +
      '</div>',
      {},
    )
  },
}
