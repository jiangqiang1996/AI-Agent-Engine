import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-stacked-bar",
  kind: "chart",
  group: "图表",
  name: "堆叠柱状图",
  size: {"w":440,"h":260},
  defaultProps: {
  "title": "堆叠柱状图",
  "data": {
    "categories": [
      "Q1",
      "Q2",
      "Q3",
      "Q4"
    ],
    "series": [
      {
        "name": "线上",
        "values": [
          120,
          140,
          160,
          180
        ]
      },
      {
        "name": "线下",
        "values": [
          80,
          90,
          70,
          110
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
      cats.forEach((c, i) => { let s = 0; series.forEach((se) => { s += num((se.values || [])[i], 0) }); max = Math.max(max, s) })
      max = niceMax(max)
      const y = scale(0, max, f.y + f.ih, f.y)
      const band = f.iw / Math.max(1, cats.length)
      const groupW = band * 0.6
      let body = yGrid(f, max, 4) + xLabels(f, cats)
      cats.forEach((c, i) => {
        let base = f.y + f.ih
        series.forEach((se, si) => {
          const v = num((se.values || [])[i], 0)
          const yy = y(v)
          const x = f.x + band * i + (band - groupW) / 2
          body += '<rect x="' + fmt(x) + '" y="' + fmt(yy) + '" width="' + fmt(groupW) + '" height="' + fmt(Math.max(0, base - yy)) + '" fill="' + f.pal[si % f.pal.length] + '"></rect>'
          base = yy
        })
      })
      if (f.cfg.showLegend !== false && series.length > 1) body += legend(series.map((s) => s.name || ''), w - 12, f.title ? 30 : 14, f.pal)
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
