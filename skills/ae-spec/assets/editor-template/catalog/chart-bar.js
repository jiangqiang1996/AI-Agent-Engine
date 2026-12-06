import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-bar",
  kind: "chart",
  group: "图表",
  name: "柱状图",
  size: {"w":440,"h":260},
  defaultProps: {
  "title": "柱状图",
  "data": {
    "categories": [
      "一月",
      "二月",
      "三月",
      "四月",
      "五月"
    ],
    "series": [
      {
        "name": "销量",
        "values": [
          120,
          200,
          150,
          260,
          180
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
      const groupW = band * 0.6
      const barW = groupW / Math.max(1, series.length)
      let body = yGrid(f, max, 4) + xLabels(f, cats)
      cats.forEach((c, i) => {
        series.forEach((s, si) => {
          const v = num((s.values || [])[i], 0)
          const yy = y(v)
          const x = f.x + band * i + (band - groupW) / 2 + barW * si
          body += '<rect x="' + fmt(x) + '" y="' + fmt(yy) + '" width="' + fmt(barW - 2) + '" height="' + fmt(Math.max(0, f.y + f.ih - yy)) + '" rx="2" fill="' + f.pal[si % f.pal.length] + '"></rect>'
        })
      })
      if (f.cfg.showLegend !== false && series.length > 1) body += legend(series.map((s) => s.name || ''), w - 12, f.title ? 30 : 14, f.pal)
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
