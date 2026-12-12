import { esc, num, field, colorsOf, cssValue } from './_helpers.js'

/**
 * 水印（Element Plus Watermark）：
 * 平铺的倾斜文字，用于「内部资料」「禁止外传」这类页面底纹。
 */

function renderWatermark(props, ctx) {
  const c = colorsOf(ctx)
  const width = Math.max(40, Number(ctx && ctx.width) || 400)
  const height = Math.max(40, Number(ctx && ctx.height) || 240)
  const text = String(props.text == null ? '内部资料' : props.text)
  const gapX = Math.max(80, num(props.gapX, 180))
  const gapY = Math.max(50, num(props.gapY, 120))
  const angle = num(props.angle, -20)
  const color = cssValue(props.color, c.dark ? 'rgba(160,190,230,.16)' : 'rgba(31,36,48,.10)')
  const fontSize = Math.max(9, num(props.fontSize, 12))
  const cols = Math.ceil(width / gapX) + 2
  const rows = Math.ceil(height / gapY) + 2
  let tiles = ''
  let index = 0
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = col * gapX + (row % 2 ? gapX / 2 : 0)
      const y = row * gapY
      const content = index === 0 ? field('text', text) : esc(text)
      tiles += `<span style="position:absolute;left:${x}px;top:${y}px;transform:rotate(${angle}deg);transform-origin:left top;color:${color};font-size:${fontSize}px;font-weight:600;letter-spacing:.08em;white-space:nowrap;pointer-events:none;user-select:none">${content}</span>`
      index += 1
    }
  }
  return `<div style="position:relative;width:100%;height:100%;overflow:hidden;background:${cssValue(props.bg, 'transparent')};border-radius:6px">${tiles}</div>`
}

export default {
  id: 'comp-watermark',
  kind: 'component',
  group: '基础',
  name: '水印',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3 13 9 3M7 13l6-10" stroke="currentColor" opacity=".7"/><path d="M2 6h4M10 10h4" stroke="currentColor" opacity=".4"/></svg>',
  size: { w: 420, h: 220 },
  defaultProps: {
    text: '内部资料 · 请勿外传',
    gapX: 180,
    gapY: 120,
    angle: -20,
    fontSize: 12,
    color: '',
    bg: '',
  },
  propSchema: [
    { key: 'text', label: '水印文字', type: 'text' },
    { key: 'gapX', label: '横向间距', type: 'number', group: '布局' },
    { key: 'gapY', label: '纵向间距', type: 'number', group: '布局' },
    { key: 'angle', label: '旋转角度', type: 'number', group: '布局' },
    { key: 'fontSize', label: '字号', type: 'number', group: '样式' },
    { key: 'color', label: '颜色（空为自动）', type: 'color', group: '样式' },
    { key: 'bg', label: '背景色（空为透明）', type: 'color', group: '样式' },
  ],
  render(props, ctx) {
    return renderWatermark(props || {}, ctx)
  },
}
