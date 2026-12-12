import { box, colorsOf, compose } from './_helpers.js'
import breadcrumb from './breadcrumb.js'
import tabs from './tabs.js'
import topbar from './topbar.js'

/**
 * 顶部菜单布局：横向菜单占满页头，下面依次是页签、面包屑与内容区。
 * 由顶部栏 / 标签页 / 面包屑三个目录条目组合而成，适合论坛、门户这类没有侧边栏的后台。
 */

export default {
  id: 'screen-menu-top',
  kind: 'component',
  group: '页面模板',
  name: '顶部菜单布局',
  size: { w: 1440, h: 900 },
  parts: { topbar: 'comp-topbar', tabs: 'comp-tabs', breadcrumb: 'comp-breadcrumb' },
  defaultProps: {
    topbar: { title: '云枢管理系统', items: ['首页', '问答', '文章', '资讯', '用户管理', '系统设置'] },
    tabs: { items: ['文章管理', '文章详情'], active: 0 },
    breadcrumb: { items: ['首页', '文章管理'] },
  },
  propSchema: [
    { key: 'topbar.title', label: '系统名', type: 'text' },
    { key: 'topbar.items', label: '顶部菜单', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加菜单项', group: '顶部菜单' },
    { key: 'tabs.items', label: '页签', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加页签', group: '内容区' },
    { key: 'tabs.active', label: '当前页签', type: 'number', group: '内容区' },
    { key: 'breadcrumb.items', label: '面包屑', type: 'list', item: { type: 'text' }, addLabel: '＋ 添加路径节点', group: '内容区' },
  ],
  render(props, ctx) {
    const p = props && typeof props === 'object' ? props : {}
    const c = colorsOf(ctx)
    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;background:' + (c.dark ? '#081626' : '#f4f6fa') + '">' +
      '<div style="flex:0 0 54px;min-height:0">' + compose(topbar, p.topbar, ctx, 'topbar') + '</div>' +
      '<div style="flex:0 0 44px;min-height:0;background:' + (c.dark ? '#0d2135' : '#ffffff') + '">' + compose(tabs, p.tabs, ctx, 'tabs') + '</div>' +
      '<div style="flex:0 0 auto;padding:8px 18px 0">' + compose(breadcrumb, p.breadcrumb, ctx, 'breadcrumb') + '</div>' +
      '<div style="flex:1;min-height:0"></div>' +
      '</div>',
      {},
    )
  },
}
