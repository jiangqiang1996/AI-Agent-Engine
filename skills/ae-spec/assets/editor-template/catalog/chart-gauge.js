import { esc, fmt, num, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-gauge",
  kind: "chart",
  group: "图表",
  name: "仪表盘",
  size: {"w":300,"h":220},
  defaultProps: {
  "title": "仪表盘",
  "data": {
    "value": 72,
    "max": 100,
    "name": "完成度"
  },
  "config": {
    "showGrid": false,
    "showAxis": false,
    "showLegend": true,
    "showLabels": false,
    "colors": [
      "#3b6ef5",
      "#0aa46b",
      "#ea8a04",
      "#dc2626",
      "#7c3aed",
      "#0891b2",
      "#db2777",
      "#65a30d"
    ]
  }
},
  propSchema: chartSchema,
  render: function (props, ctx) {
      const w = num(ctx.width, 300), h = num(ctx.height, 220)
      const f = chartFrame(w, h, props)
      const cx = f.x + f.iw / 2
      const cy = f.y + f.ih * 0.72
      const R = Math.min(f.iw / 2, f.ih * 0.72) - 8
      const value = num((props.data || {}).value, 0)
      const max = num((props.data || {}).max, 100) || 100
      const pct = Math.max(0, Math.min(1, value / max))
      const start = Math.PI * 0.8
      const end = Math.PI * 2.2
      const angle = start + (end - start) * pct
      let body = '<path d="' + arcSector(cx, cy, R, R - 12, start, end) + '" fill="#eef1f6"></path>'
      body += '<path d="' + arcSector(cx, cy, R, R - 12, start, angle) + '" fill="' + f.pal[0] + '"></path>'
      body += '<text x="' + fmt(cx) + '" y="' + fmt(cy - 2) + '" font-size="26" font-weight="700" fill="#1f2430" text-anchor="middle">' + fmt(value) + '</text>'
      body += '<text x="' + fmt(cx) + '" y="' + fmt(cy + 18) + '" font-size="11" fill="#6b7280" text-anchor="middle">' + esc((props.data || {}).name || '') + '</text>'
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
