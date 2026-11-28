import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-line",
  kind: "chart",
  group: "图表",
  name: "折线图",
  size: {"w":440,"h":260},
  defaultProps: {
  "title": "折线图",
  "data": {
    "categories": [
      "一月",
      "二月",
      "三月",
      "四月",
      "五月",
      "六月"
    ],
    "series": [
      {
        "name": "订单",
        "values": [
          120,
          200,
          150,
          260,
          180,
          300
        ]
      },
      {
        "name": "退款",
        "values": [
          20,
          40,
          30,
          50,
          35,
          60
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
      const w = num(ctx.width, 440), h = num(ctx.height, 260)
      const f = chartFrame(w, h, props)
      const data = props.data || {}
      const cats = Array.isArray(data.categories) ? data.categories : []
      const series = objects(data.series)
      let max = 0
      series.forEach((s) => (s.values || []).forEach((v) => { max = Math.max(max, num(v, 0)) }))
      max = niceMax(max)
      const y = scale(0, max, f.y + f.ih, f.y)
      const band = f.iw / Math.max(1, cats.length)
      let body = yGrid(f, max, 4) + xLabels(f, cats)
      series.forEach((s, si) => {
        const pts = cats.map((c, i) => [f.x + band * (i + 0.5), y(num((s.values || [])[i], 0))])
        body += '<polyline points="' + pts.map((p) => fmt(p[0]) + ',' + fmt(p[1])).join(' ') + '" fill="none" stroke="' + f.pal[si % f.pal.length] + '" stroke-width="2"></polyline>'
        body += pts.map((p) => '<circle cx="' + fmt(p[0]) + '" cy="' + fmt(p[1]) + '" r="2.5" fill="' + f.pal[si % f.pal.length] + '"></circle>').join('')
        if (f.cfg.showLabels) body += pts.map((p, i) => '<text x="' + fmt(p[0]) + '" y="' + fmt(p[1] - 5) + '" font-size="10" fill="#6b7280" text-anchor="middle">' + fmt(num((s.values || [])[i], 0)) + '</text>').join('')
      })
      if (f.cfg.showLegend !== false && series.length > 1) body += legend(series.map((s) => s.name || ''), w - 12, f.title ? 30 : 14, f.pal)
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
