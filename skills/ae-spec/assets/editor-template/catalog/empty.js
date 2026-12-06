import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 空态 / 结果态：列表无数据、搜索无结果、加载失败、无权限。
 * 真实项目里 4 种状态都要画出来，评审时才知道怎么提示。
 */

const KIND = {
  empty: { icon: '🗂', color: '#9aa4b2', title: '暂无数据', desc: '还没有任何记录，点右上角「新增」创建第一条。' },
  search: { icon: '🔍', color: '#9aa4b2', title: '没有找到匹配结果', desc: '试着调整筛选条件或清空关键字后重试。' },
  error: { icon: '⚠', color: '#dc2626', title: '加载失败', desc: '服务暂时不可用，请稍后重试或联系管理员。' },
  forbidden: { icon: '🔒', color: '#d97706', title: '无访问权限', desc: '当前账号没有该功能的权限，请联系管理员开通。' },
}

export default {
  id: 'comp-empty',
  kind: 'component',
  group: '数据展示',
  name: '空态 / 结果态',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2.5" y="4" width="11" height="8.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2 1.6"/><path d="M6 8.2h4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  size: { w: 360, h: 220 },
  defaultProps: { kind: 'empty', title: '', desc: '', actionText: '' },
  propSchema: [
    { key: 'kind', label: '类型', type: 'select', options: ['empty', 'search', 'error', 'forbidden'] },
    { key: 'title', label: '标题（留空用默认）', type: 'text' },
    { key: 'desc', label: '说明（留空用默认）', type: 'text' },
    { key: 'actionText', label: '按钮文字（留空隐藏）', type: 'text' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const preset = KIND[props.kind] || KIND.empty
    const muted = dark ? '#94a3b8' : '#6b7280'
    const ink = dark ? '#dbe7f5' : '#374151'
    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:20px;text-align:center">' +
      '<div style="font-size:34px;line-height:1;color:' + (dark && props.kind === 'empty' ? '#64748b' : preset.color) + '">' + preset.icon + '</div>' +
      '<div style="font-size:14px;font-weight:600;color:' + ink + '">' + (props.title ? field('title', props.title) : esc(preset.title)) + '</div>' +
      '<div style="font-size:12px;line-height:1.7;color:' + muted + ';max-width:80%">' + (props.desc ? esc(props.desc) : esc(preset.desc)) + '</div>' +
      (props.actionText ? '<span ' + ctrl('button', props.actionText, { act: 'nav' }) + ' style="margin-top:6px;height:30px;display:inline-flex;align-items:center;padding:0 16px;border-radius:6px;cursor:pointer;background:#3b6ef5;color:#fff;font-size:12px">' + field('actionText', props.actionText) + '</span>' : '') +
      '</div>',
      {},
    )
  },
}
