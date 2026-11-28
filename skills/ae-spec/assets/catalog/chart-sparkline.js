import { esc, fmt, num, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-sparkline",
  kind: "chart",
  group: "图表",
  name: "迷你趋势",
  size: {"w":320,"h":120},
  defaultProps: {
  "title": "",
  "data": {
    "values": [
      3,
      5,
      4,
      7,
      6,
      9,
      8,
      11,
      10,
      13
    ]
  },
  "config": {
    "showGrid": false,
    "showAxis": false,
    "showLegend": false,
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
      const w = num(ctx.width, 320), h = num(ctx.height, 120)
      const f = chartFrame(w, h, props)
      const values = (Array.isArray((props.data || {}).values) ? props.data.values : []).map((v) => num(v, 0))
      const min = Math.min.apply(null, values.concat([0]))
      const max = Math.max.apply(null, values.concat([1]))
      const x = scale(0, Math.max(1, values.length - 1), f.x, f.x + f.iw)
      const y = scale(min, max, f.y + f.ih, f.y)
      const pts = values.map((v, i) => [x(i), y(v)])
      const line = pts.map((p) => fmt(p[0]) + ',' + fmt(p[1])).join(' ')
      let body = '<polygon points="' + fmt(f.x) + ',' + fmt(f.y + f.ih) + ' ' + line + ' ' + fmt(f.x + f.iw) + ',' + fmt(f.y + f.ih) + '" fill="' + f.pal[0] + '" opacity="0.15"></polygon>'
      body += '<polyline points="' + line + '" fill="none" stroke="' + f.pal[0] + '" stroke-width="2"></polyline>'
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
