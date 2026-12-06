import { esc, ctrl } from './_helpers.js'

/**
 * 是否为空态行：`{}` `null` `'-'` 或空字符串
 */
export function isBlank(value) {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return !value.trim()
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === 'object') return Object.keys(value).length === 0
  return false
}

/**
 * 单元格内容渲染：支持对象单元格
 *   { text, tag, strong }          → 处理文本
 *   { tag: '成功', tone: 'success' } → 状态标签
 *   { link: '编辑' }               → 蓝色操作文字
 */
export function cellHtml(value, theme) {
  const dark = theme === 'dark'
  if (isBlank(value)) return '<span style="color:' + (dark ? '#64748b' : '#c3cbd9') + '">-</span>'
  if (Array.isArray(value)) return value.map((item) => cellHtml(item, theme)).join(' ')
  if (typeof value === 'object') {
    if (value.tag != null) return badgeHtml(String(value.tag), value.tone, theme)
    if (value.link != null) return '<span ' + ctrl('link', value.link, { act: 'nav' }) + ' style="color:' + (dark ? '#7dd3fc' : '#3b6ef5') + ';cursor:pointer">' + esc(value.link) + '</span>'
    if (value.strong != null) return '<strong>' + esc(value.strong) + '</strong>'
    if (value.text != null) return esc(value.text)
    return esc(JSON.stringify(value))
  }
  return esc(value)
}

const TONES = {
  success: ['#e6f7ee', '#0aa46b', '#5ff0a8'],
  warning: ['#fff4e0', '#d97706', '#fbbf24'],
  danger: ['#fdeaea', '#dc2626', '#f87171'],
  info: ['#e8f0ff', '#3b6ef5', '#7dd3fc'],
  neutral: ['#f1f3f7', '#52606d', '#94a3b8'],
}

export function badgeHtml(text, tone, theme) {
  const key = TONES[tone] ? tone : 'neutral'
  const bg = theme === 'dark' ? 'rgba(148,163,184,.16)' : TONES[key][0]
  const color = theme === 'dark' ? TONES[key][2] : TONES[key][1]
  return (
    '<span style="display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;line-height:1.6;background:' +
    bg +
    ';color:' +
    color +
    '">' +
    esc(text) +
    '</span>'
  )
}
