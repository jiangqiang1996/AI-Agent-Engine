/**
 * 目录（catalog）渲染共用辅助函数
 *
 * 本文件是内置预制部件的公共工具箱，被同目录下的图表/组件模块 import。
 * 约定：以 `_` 开头的文件不是目录条目，不会被加载器当作定义读取。
 *
 * 所有导出均为零依赖纯函数，返回 HTML 或 SVG 字符串片段。
 */

export const DEFAULT_PALETTE = [
  '#3b6ef5', '#0aa46b', '#ea8a04', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d',
]

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function num(value, fallback) {
  const n = Number(value)
  return isFinite(n) ? n : fallback
}

/** 把可能为 null/非对象的数组元素归一化为对象，避免属性访问崩溃 */
export function objects(value) {
  return Array.isArray(value) ? value.map((item) => (item && typeof item === 'object' ? item : {})) : []
}

export function fmt(value) {
  const n = Number(value)
  if (!isFinite(n)) return '0'
  return String(Math.round(n * 100) / 100)
}

export function paletteOf(props) {
  const colors = props && props.config && props.config.colors
  return Array.isArray(colors) && colors.length ? colors : DEFAULT_PALETTE
}

/** 从渲染上下文取主题；缺省浅色 */
export function themeOf(ctx) {
  return ctx && ctx.theme === 'dark' ? 'dark' : 'light'
}

/** 深色主题下的一组基础色 */
export function colorsOf(ctx) {
  const dark = themeOf(ctx) === 'dark'
  return {
    dark,
    ink: dark ? '#dbe7f5' : '#1f2430',
    body: dark ? '#b6cde6' : '#4b5563',
    muted: dark ? '#94a3b8' : '#6b7280',
    faint: dark ? '#64748b' : '#9aa4b2',
    line: dark ? 'rgba(120,160,220,.2)' : '#e3e6ec',
    softLine: dark ? 'rgba(120,160,220,.14)' : '#eef1f6',
    panel: dark ? 'rgba(12,32,54,.72)' : '#ffffff',
    field: dark ? 'rgba(10,24,42,.7)' : '#ffffff',
    border: dark ? 'rgba(120,160,220,.28)' : '#d0d7e6',
    accent: dark ? '#7dd3fc' : '#3b6ef5',
  }
}

export function styleString(style) {
  const s = style || {}
  let css = ''
  if (s.bg) css += 'background:' + s.bg + ';'
  if (s.color) css += 'color:' + s.color + ';'
  if (s.border) css += 'border:' + s.border + ';'
  if (s.radius != null) css += 'border-radius:' + num(s.radius, 0) + 'px;'
  if (s.fs != null) css += 'font-size:' + num(s.fs, 14) + 'px;'
  if (s.weight != null) css += 'font-weight:' + s.weight + ';'
  if (s.align) css += 'text-align:' + s.align + ';'
  if (s.padding != null) css += 'padding:' + num(s.padding, 0) + 'px;'
  return css
}

/** 组件最外层容器（占满元素框） */
export function box(inner, style) {
  return '<div style="width:100%;height:100%;box-sizing:border-box;overflow:hidden;' + styleString(style) + '">' + inner + '</div>'
}

/** 可编辑字段：编辑器会把 data-prop 变成 contenteditable，静态页只是普通文本 */
export function field(key, value, cls) {
  return '<span class="cfield' + (cls ? ' ' + cls : '') + '" data-prop="' + esc(key) + '">' + esc(value == null ? '' : value) + '</span>'
}

/**
 * 原生表单控件的基础样式（导出开发工程时用，配色与画布 mock 一致）。
 * @param {object} ctx 渲染上下文
 * @param {string} [extra] 追加样式
 */
export function nativeField(ctx, extra) {
  const c = colorsOf(ctx)
  return 'width:100%;box-sizing:border-box;height:32px;padding:0 8px;border:1px solid ' + c.border + ';border-radius:6px;background:' + c.field + ';color:' + c.ink + ';font-size:12px;font-family:inherit;outline:none;' + (extra || '')
}

/** 原生控件的标签；没有文字时返回空串 */
export function nativeLabel(ctx, text) {
  if (text == null || text === '') return ''
  const c = colorsOf(ctx)
  return '<label style="display:block;font-size:12px;color:' + c.muted + ';margin-bottom:4px">' + esc(text) + '</label>'
}

/** link 对象 → 紧凑字符串（page:<id> / back / close） */
export function linkValue(link) {
  if (!link) return ''
  if (typeof link === 'string') return link
  if (typeof link !== 'object') return ''
  if (link.type === 'page') return link.pageId ? 'page:' + link.pageId : ''
  if (link.type === 'back' || link.type === 'close') return link.type
  return ''
}

/**
 * 语义控件属性：菜单项、按钮、页签、分页、树节点等可交互子部件统一标记。
 *
 * 导出运行时会为每个 data-ctrl 绑定点击 / 键盘 / 本地状态；构建期按文字匹配页面名，
 * 把能推断出的跳转直接写进标签，因此组件不必手摆热区坐标。
 *
 * kind: menu | tab | button | link | tree | accordion | pager | dot | camera | map …
 * options:
 *   act    nav（默认，需要目标）| toggle（本地切换）| local（仅反馈）| fullscreen | step | hide
 *   page   目标页面 id（写 data-goto）
 *   link   跳转对象或紧凑字符串（写 data-link）
 *   toggle open | group（本地切换方式）
 *   group  分组名（同组互斥）
 *   panel  受控面板 id（配合 data-ctrl-panel）
 *   active 初始选中
 *   open   初始展开（open 模式）
 */
export function ctrl(kind, label, options) {
  const o = options || {}
  const attrs = ['data-ctrl="' + esc(kind || 'button') + '"', 'data-label="' + esc(label == null ? '' : label) + '"']
  if (o.act) attrs.push('data-act="' + esc(o.act) + '"')
  if (o.page) attrs.push('data-goto="' + esc(o.page) + '"')
  const link = linkValue(o.link)
  if (link) attrs.push('data-link="' + esc(link) + '"')
  if (o.toggle) attrs.push('data-toggle="' + esc(o.toggle) + '"')
  if (o.group) attrs.push('data-toggle-group="' + esc(o.group) + '"')
  if (o.panel) attrs.push('data-panel="' + esc(o.panel) + '"')
  if (o.active) attrs.push('data-active="true"')
  if (o.open != null) attrs.push('data-open="' + (o.open ? 'true' : 'false') + '"')
  return attrs.join(' ')
}

export function svgRoot(width, height, body, extra) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + fmt(width) + ' ' + fmt(height) + '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img"' + (extra ? ' ' + extra : '') + '>' + body + '</svg>'
}

/* ---------------- 图表几何 ---------------- */

export function scale(d0, d1, r0, r1) {
  return function (v) {
    if (d1 === d0) return r0
    return r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)
  }
}

const NICE_STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]

export function niceMax(value) {
  const v = Number(value)
  if (!isFinite(v) || v <= 0) return 1
  const pow = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / pow
  const m = NICE_STEPS.find((step) => n <= step) || 10
  return m * pow
}

export function pt(cx, cy, r, a) {
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}

export function arcSector(cx, cy, rOuter, rInner, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0
  const p0 = pt(cx, cy, rOuter, a0)
  const p1 = pt(cx, cy, rOuter, a1)
  const p2 = pt(cx, cy, rInner, a1)
  const p3 = pt(cx, cy, rInner, a0)
  return 'M' + fmt(p0[0]) + ' ' + fmt(p0[1]) + 'A' + fmt(rOuter) + ' ' + fmt(rOuter) + ' 0 ' + large + ' 1 ' + fmt(p1[0]) + ' ' + fmt(p1[1]) + 'L' + fmt(p2[0]) + ' ' + fmt(p2[1]) + 'A' + fmt(rInner) + ' ' + fmt(rInner) + ' 0 ' + large + ' 0 ' + fmt(p3[0]) + ' ' + fmt(p3[1]) + 'Z'
}

export function chartFrame(width, height, props) {
  const cfg = (props && props.config) || {}
  const title = props && props.title ? String(props.title) : ''
  const legendBand = cfg.showLegend === false ? 0 : 18
  const top = (title ? 26 : 12) + legendBand
  const left = cfg.showAxis === false ? 12 : 36
  const bottom = cfg.showAxis === false ? 12 : 24
  const right = 12
  return { cfg, pal: paletteOf(props), title, top, left, right, bottom, x: left, y: top, iw: Math.max(10, width - left - right), ih: Math.max(10, height - top - bottom) }
}

export function yGrid(frame, max, steps) {
  const wanted = Math.max(1, Math.round(num(steps, 4)))
  const counts = Array.from(new Set([wanted, 5, 4, 3, 2]))
  const score = (count) => {
    const step = max / count
    const half = Math.round(step * 2) / 2
    const kind = Math.abs(step - half) < 1e-9 ? (Number.isInteger(half) ? 0 : 1) : 2
    return kind * 100 + Math.abs(count - wanted)
  }
  const count = counts.reduce((best, c) => (score(c) < score(best) ? c : best), counts[0])
  const cfg = frame.cfg
  let out = ''
  for (let g = 0; g <= count; g += 1) {
    const y = frame.y + (frame.ih * g) / count
    if (cfg.showGrid !== false) out += '<line x1="' + fmt(frame.x) + '" y1="' + fmt(y) + '" x2="' + fmt(frame.x + frame.iw) + '" y2="' + fmt(y) + '" stroke="#eef1f6"/>'
    if (cfg.showAxis !== false) out += '<text x="' + fmt(frame.x - 6) + '" y="' + fmt(y + 3) + '" font-size="10" fill="#9aa4b2" text-anchor="end">' + fmt((max * (count - g)) / count) + '</text>'
  }
  return out
}

export function xLabels(frame, categories) {
  const band = frame.iw / Math.max(1, categories.length)
  let out = ''
  categories.forEach(function (c, i) {
    if (categories.length > 8 && i % 2 !== 0) return
    out += '<text x="' + fmt(frame.x + band * (i + 0.5)) + '" y="' + fmt(frame.y + frame.ih + 14) + '" font-size="10" fill="#9aa4b2" text-anchor="middle">' + esc(c) + '</text>'
  })
  return out
}

const LEGEND_ITEM_W = 78
const LEGEND_ROW_H = 18

/**
 * 图例：默认右上角单行，多到放不下时换行。
 * 有标题时调用方应把 y 传到标题下方（见各图表的 `f.title ? 30 : 14`），避免和标题叠字。
 */
export function legend(names, x, y, pal) {
  const list = Array.isArray(names) ? names : []
  if (!list.length) return ''
  const perRow = Math.max(1, Math.floor(Math.max(60, x) / LEGEND_ITEM_W))
  return list.map(function (name, i) {
    const row = Math.floor(i / perRow)
    const col = i % perRow
    const rowCount = Math.min(perRow, list.length - row * perRow)
    const cx = x - (rowCount - col) * LEGEND_ITEM_W
    const cy = y + row * LEGEND_ROW_H
    return '<rect x="' + fmt(cx) + '" y="' + fmt(cy - 8) + '" width="10" height="10" rx="2" fill="' + pal[i % pal.length] + '"></rect><text x="' + fmt(cx + 14) + '" y="' + fmt(cy + 1) + '" font-size="11" fill="#6b7280">' + esc(name) + '</text>'
  }).join('')
}

export function titleSvg(frame, width) {
  if (!frame.title) return ''
  return '<text x="' + fmt(frame.x) + '" y="16" font-size="13" font-weight="600" fill="#1f2430">' + esc(frame.title) + '</text>'
}

/** 图表通用属性 schema */
export const chartSchema = [
  { key: 'title', label: '标题', type: 'text' },
  { key: 'data', label: '数据 JSON', type: 'json', group: '数据' },
  { key: 'config.showGrid', label: '网格', type: 'boolean', group: '显示' },
  { key: 'config.showAxis', label: '坐标轴', type: 'boolean', group: '显示' },
  { key: 'config.showLegend', label: '图例', type: 'boolean', group: '显示' },
  { key: 'config.showLabels', label: '数值标签', type: 'boolean', group: '显示' },
  { key: 'config.colors', label: '色板 JSON', type: 'json', group: '样式' },
]
