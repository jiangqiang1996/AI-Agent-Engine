import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 应用外壳：左侧导航 + 顶部栏 + 内容区。
 * 让整页原型不必手摆导航，直接得到一个真实后台框架。
 */

export default {
  id: 'screen-shell',
  kind: 'component',
  group: '页面模板',
  name: '后台外壳',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.8" y="2.5" width="12.4" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M1.8 6h12.4M5.4 6v7.5" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 1440, h: 900 },
  defaultProps: {
    brand: '云枢管理系统',
    menus: [
      { label: '工作台', active: true },
      {
        label: '系统管理',
        expanded: true,
        children: [
          { label: '用户管理', active: true },
          { label: '角色管理' },
          { label: '菜单管理' },
          { label: '字典管理' },
        ],
      },
      { label: '系统监控' },
      { label: '系统工具' },
    ],
    tabs: ['用户管理'],
    user: '管理员',
    breadcrumb: ['首页', '系统管理', '用户管理'],
    showTabs: true,
    showBreadcrumb: true,
  },
  propSchema: [
    { key: 'brand', label: '系统名', type: 'text' },
    { key: 'menus', label: '菜单 JSON', type: 'json' },
    { key: 'tabs', label: '页签 JSON', type: 'json', group: '数据' },
    { key: 'user', label: '当前用户', type: 'text', group: '数据' },
    { key: 'breadcrumb', label: '面包屑 JSON', type: 'json', group: '数据' },
    { key: 'showTabs', label: '显示页签', type: 'boolean', group: '显示' },
    { key: 'showBreadcrumb', label: '显示面包屑', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'
    const line = dark ? 'rgba(120,160,220,.18)' : '#e3e6ec'
    const navBg = dark ? '#0b1e33' : '#001529'
    const navFg = dark ? '#9fc4ee' : '#bfcbd9'

    const renderMenu = (items, depth, trail) => (Array.isArray(items) ? items : []).map((item, index) => {
      if (!item || typeof item !== 'object') return ''
      const children = Array.isArray(item.children) ? item.children : []
      const active = item.active === true
      const open = item.expanded !== false
      const pad = 16 + depth * 14
      // 菜单项自带目标页时直接声明跳转：导出页不必依赖热区坐标，点击即达
      const page = item.page ? String(item.page) : ''
      const path = trail ? trail + '-' + index : String(index)
      const panelId = 'menu-' + path
      const attrs = children.length && !page
        ? ctrl('menu', item.label, { act: 'toggle', toggle: 'open', panel: panelId, open })
        : ctrl('menu', item.label, page ? { act: 'nav', page } : { act: 'toggle', toggle: 'group', group: 'shell-menu', active })
      const row =
        '<div ' + attrs +
        ' style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:9px 14px 9px ' + pad + 'px;font-size:13px;cursor:pointer;' +
        (active ? 'background:#3b6ef5;color:#fff' : 'color:' + navFg) + '">' +
        '<span style="display:flex;align-items:center;gap:8px;min-width:0">' +
        (depth === 0 ? '<span style="width:14px;height:14px;border-radius:3px;border:1px solid currentColor;opacity:.6"></span>' : '') +
        '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(item.label || '') + '</span></span>' +
        (children.length ? '<span data-caret style="font-size:9px;opacity:.7">' + (open ? '▾' : '▸') + '</span>' : '') +
        '</div>'
      const childHtml = children.length
        ? '<div data-ctrl-panel="' + panelId + '"' + (open ? '' : ' hidden') + '>' + renderMenu(children, depth + 1, path) + '</div>'
        : ''
      return row + childHtml
    }).join('')

    const tabs = props.showTabs === false
      ? ''
      : '<div style="display:flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-bottom:1px solid ' + line + ';background:' + (dark ? '#0d2135' : '#ffffff') + '">' +
        (Array.isArray(props.tabs) ? props.tabs : []).map((tab, index) =>
          '<span ' + ctrl('tab', tab, { act: 'toggle', toggle: 'group', group: 'shell-tabs', active: index === 0 }) +
          ' style="height:26px;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border-radius:4px;font-size:12px;cursor:pointer;' +
          (index === 0 ? 'background:#3b6ef5;color:#fff' : 'border:1px solid ' + line + ';color:' + muted) + '">' + esc(tab) + (index === 0 ? ' <span style="opacity:.7">✕</span>' : '') + '</span>',
        ).join('') + '</div>'

    const breadcrumb = props.showBreadcrumb === false
      ? ''
      : '<div style="display:flex;align-items:center;gap:6px;padding:12px 16px 0;font-size:12px;color:' + muted + '">' +
        (Array.isArray(props.breadcrumb) ? props.breadcrumb : []).map((item, index, arr) =>
          '<span ' + ctrl('link', item, index === arr.length - 1 ? { act: 'local' } : { act: 'nav' }) +
          ' style="color:' + (index === arr.length - 1 ? ink : muted) + ';cursor:pointer">' + esc(item) + '</span>' + (index < arr.length - 1 ? '<span>/</span>' : ''),
        ).join('') + '</div>'

    return box(
      '<div style="width:100%;height:100%;display:flex;overflow:hidden;background:' + (dark ? '#081626' : '#f4f6fa') + '">' +
      /* 侧边导航 */
      '<div style="flex:0 0 200px;display:flex;flex-direction:column;background:' + navBg + ';overflow:hidden">' +
      '<div style="height:52px;display:flex;align-items:center;gap:8px;padding:0 16px;color:#fff;font-size:14px;font-weight:600;border-bottom:1px solid rgba(255,255,255,.08)">' +
      '<span style="width:20px;height:20px;border-radius:5px;background:#3b6ef5;display:inline-flex;align-items:center;justify-content:center;font-size:11px">云</span>' +
      field('brand', props.brand) + '</div>' +
      '<div style="flex:1;overflow:auto;padding:8px 0">' + renderMenu(props.menus, 0) + '</div></div>' +
      /* 右侧 */
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column">' +
      '<div style="height:52px;display:flex;align-items:center;justify-content:flex-end;gap:14px;padding:0 18px;background:' + (dark ? '#0d2135' : '#ffffff') + ';border-bottom:1px solid ' + line + '">' +
      '<span ' + ctrl('button', '全屏', { act: 'fullscreen' }) + ' style="font-size:12px;color:' + muted + ';cursor:pointer">全屏</span>' +
      '<span ' + ctrl('button', '设置', { act: 'local' }) + ' style="font-size:12px;color:' + muted + ';cursor:pointer">⚙</span>' +
      '<span ' + ctrl('button', props.user, { act: 'local' }) + ' style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:' + ink + ';cursor:pointer"><span style="width:24px;height:24px;border-radius:50%;background:#3b6ef5;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11px">管</span>' + field('user', props.user) + '</span>' +
      '</div>' + tabs + breadcrumb +
      '<div style="flex:1;min-height:0;overflow:auto;padding:0"><div style="padding:16px;min-height:100%"></div></div>' +
      '</div></div>',
      {},
    )
  },
}
