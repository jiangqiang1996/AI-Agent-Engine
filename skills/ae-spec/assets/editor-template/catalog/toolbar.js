import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 工具栏：列表页的「新增 / 修改 / 删除 / 导入 / 导出 / 刷新」按钮条。
 * 每个按钮都可单独挂跳转或热区交互。
 */

const TONE_STYLES = {
  primary: { bg: '#3b6ef5', fg: '#ffffff', border: '#3b6ef5' },
  default: { bg: '#ffffff', fg: '#374151', border: '#d0d7e6' },
  danger: { bg: '#ffffff', fg: '#dc2626', border: '#f3c2c2' },
  ghost: { bg: 'transparent', fg: '#3b6ef5', border: 'transparent' },
}

const DARK_TONE_STYLES = {
  primary: { bg: '#3b6ef5', fg: '#ffffff', border: '#3b6ef5' },
  default: { bg: 'rgba(10,24,42,.6)', fg: '#cbd5e1', border: 'rgba(120,160,220,.3)' },
  danger: { bg: 'rgba(10,24,42,.6)', fg: '#f87171', border: 'rgba(248,113,113,.4)' },
  ghost: { bg: 'transparent', fg: '#7dd3fc', border: 'transparent' },
}

export default {
  id: 'comp-toolbar',
  kind: 'component',
  group: '导航与布局',
  name: '工具条',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="4.5" width="12" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M5 4.5v7M9 4.5v7" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 520, h: 36 },
  defaultProps: {
    items: [
      { text: '新增', tone: 'primary' },
      { text: '修改', tone: 'default' },
      { text: '删除', tone: 'default' },
      { text: '导出', tone: 'default' },
      { text: '刷新', tone: 'ghost' },
    ],
    align: 'left',
  },
  propSchema: [
    {
      key: 'items',
      label: '按钮',
      type: 'list',
      addLabel: '＋ 添加按钮',
      item: {
        type: 'object',
        fields: [
          { key: 'text', label: '文字', type: 'text' },
          { key: 'tone', label: '风格', type: 'select', options: ['primary', 'default', 'danger', 'ghost'] },
          { key: 'icon', label: '图标', type: 'text' },
          { key: 'page', label: '目标页面', type: 'page' },
        ],
      },
    },
    { key: 'align', label: '对齐', type: 'select', options: ['left', 'center', 'right'] },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const map = theme === 'dark' ? DARK_TONE_STYLES : TONE_STYLES
    const items = Array.isArray(props.items) ? props.items : []
    const justify = props.align === 'right' ? 'flex-end' : props.align === 'center' ? 'center' : 'flex-start'
    const buttons = items
      .map((item, index) => {
        const tone = map[item && item.tone] ? item.tone : 'default'
        const style = map[tone]
        return (
          '<span ' + ctrl('button', item && item.text, { act: 'nav', page: item && item.page, link: item && item.link }) +
          ' style="height:32px;display:inline-flex;align-items:center;gap:4px;padding:0 14px;border-radius:6px;cursor:pointer;font-size:12px;background:' + style.bg + ';color:' + style.fg + ';border:1px solid ' + style.border + '">' +
          (item && item.icon ? esc(item.icon) + ' ' : '') +
          field('items.' + index + '.text', item && item.text) +
          '</span>'
        )
      })
      .join('')
    return box('<div style="width:100%;height:100%;display:flex;align-items:center;gap:8px;justify-content:' + justify + ';flex-wrap:wrap">' + buttons + '</div>', {})
  },
}
