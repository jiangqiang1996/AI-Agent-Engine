import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-radar",
  kind: "chart",
  group: "图表",
  name: "雷达图",
  size: {"w":340,"h":300},
  defaultProps: {
  "title": "雷达图",
  "data": {
    "indicators": [
      "性能",
      "可用性",
      "安全",
      "成本",
      "扩展"
    ],
    "series": [
      {
        "name": "当前",
        "values": [
          80,
          90,
          70,
          60,
          85
        ]
      },
      {
        "name": "目标",
        "values": [
          90,
          95,
          85,
          75,
          90
        ]
      }
    ]
  },
  "config": {
    "showGrid": true,
    "showAxis": true,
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
      const w = num(ctx.width, 340), h = num(ctx.height, 300)
      const f = chartFrame(w, h, props)
      const data = props.data || {}
      const indicators = Array.isArray(data.indicators) ? data.indicators : []
      const series = objects(data.series)
      const cx = f.x + f.iw / 2
      const cy = f.y + f.ih / 2
      const R = Math.min(f.iw, f.ih) / 2 - 14
      const n = Math.max(1, indicators.length)
      let body = ''
      for (let ring = 1; ring <= 4; ring += 1) {
        const pts = []
        for (let i = 0; i < n; i += 1) pts.push(pt(cx, cy, (R * ring) / 4, -Math.PI / 2 + (i * 2 * Math.PI) / n))
        body += '<polygon points="' + pts.map((p) => fmt(p[0]) + ',' + fmt(p[1])).join(' ') + '" fill="none" stroke="#eef1f6"></polygon>'
      }
      indicators.forEach((name, i) => {
        const p = pt(cx, cy, R + 10, -Math.PI / 2 + (i * 2 * Math.PI) / n)
        body += '<text x="' + fmt(p[0]) + '" y="' + fmt(p[1]) + '" font-size="10" fill="#6b7280" text-anchor="middle">' + esc(name) + '</text>'
      })
      series.forEach((s, si) => {
        const pts = (s.values || []).map((v, i) => pt(cx, cy, R * Math.max(0, Math.min(1, num(v, 0) / 100)), -Math.PI / 2 + (i * 2 * Math.PI) / n))
        body += '<polygon points="' + pts.map((p) => fmt(p[0]) + ',' + fmt(p[1])).join(' ') + '" fill="' + f.pal[si % f.pal.length] + '" fill-opacity="0.25" stroke="' + f.pal[si % f.pal.length] + '" stroke-width="2"></polygon>'
      })
      if (f.cfg.showLegend !== false && series.length > 1) body += legend(series.map((s) => s.name || ''), w - 12, f.title ? 30 : 14, f.pal)
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
