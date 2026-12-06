import { esc, fmt, num, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-hbar",
  kind: "chart",
  group: "图表",
  name: "条形图",
  size: {"w":440,"h":260},
  defaultProps: {
  "title": "条形图",
  "data": {
    "categories": [
      "华东",
      "华北",
      "华南",
      "西南"
    ],
    "values": [
      320,
      240,
      180,
      120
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
      const values = Array.isArray(data.values) ? data.values : []
      const max = niceMax(Math.max.apply(null, values.map((v) => num(v, 0)).concat([1])))
      const band = f.ih / Math.max(1, cats.length)
      const x = scale(0, max, f.x, f.x + f.iw)
      let body = ''
      cats.forEach((c, i) => {
        const v = num(values[i], 0)
        const yy = f.y + band * i + band * 0.2
        body += '<text x="' + fmt(f.x - 6) + '" y="' + fmt(yy + band * 0.3 + 3) + '" font-size="10" fill="#9aa4b2" text-anchor="end">' + esc(c) + '</text>'
        body += '<rect x="' + fmt(f.x) + '" y="' + fmt(yy) + '" width="' + fmt(Math.max(0, x(v) - f.x)) + '" height="' + fmt(band * 0.6) + '" rx="2" fill="' + f.pal[i % f.pal.length] + '"></rect>'
        if (f.cfg.showLabels) body += '<text x="' + fmt(x(v) + 4) + '" y="' + fmt(yy + band * 0.3 + 3) + '" font-size="10" fill="#6b7280">' + esc(v) + '</text>'
      })
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
