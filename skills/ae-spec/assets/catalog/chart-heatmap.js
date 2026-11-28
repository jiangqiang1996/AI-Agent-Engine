import { esc, fmt, num, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-heatmap",
  kind: "chart",
  group: "图表",
  name: "热力图",
  size: {"w":440,"h":280},
  defaultProps: {
  "title": "热力图",
  "data": {
    "rows": [
      "周一",
      "周二",
      "周三",
      "周四",
      "周五"
    ],
    "cols": [
      "0-4",
      "4-8",
      "8-12",
      "12-16",
      "16-20"
    ],
    "values": [
      [
        2,
        5,
        8,
        6,
        3
      ],
      [
        1,
        4,
        7,
        9,
        4
      ],
      [
        3,
        6,
        9,
        7,
        5
      ],
      [
        2,
        3,
        6,
        8,
        6
      ],
      [
        4,
        5,
        7,
        6,
        8
      ]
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
      const w = num(ctx.width, 440), h = num(ctx.height, 280)
      const f = chartFrame(w, h, props)
      const data = props.data || {}
      const rows = Array.isArray(data.rows) ? data.rows : []
      const cols = Array.isArray(data.cols) ? data.cols : []
      const values = Array.isArray(data.values) ? data.values : []
      const cellW = f.iw / Math.max(1, cols.length)
      const cellH = f.ih / Math.max(1, rows.length)
      let max = 1
      values.forEach((row) => (row || []).forEach((v) => { max = Math.max(max, num(v, 0)) }))
      let body = ''
      rows.forEach((rname, ri) => {
        body += '<text x="' + fmt(f.x - 6) + '" y="' + fmt(f.y + cellH * ri + cellH / 2 + 3) + '" font-size="10" fill="#9aa4b2" text-anchor="end">' + esc(rname) + '</text>'
        cols.forEach((cname, ci) => {
          const v = num((values[ri] || [])[ci], 0)
          body += '<rect x="' + fmt(f.x + cellW * ci) + '" y="' + fmt(f.y + cellH * ri) + '" width="' + fmt(cellW - 2) + '" height="' + fmt(cellH - 2) + '" rx="2" fill="' + f.pal[0] + '" fill-opacity="' + fmt(0.12 + 0.85 * (v / max)) + '"></rect>'
          if (f.cfg.showLabels) body += '<text x="' + fmt(f.x + cellW * ci + cellW / 2) + '" y="' + fmt(f.y + cellH * ri + cellH / 2 + 3) + '" font-size="10" fill="#1f2430" text-anchor="middle">' + fmt(v) + '</text>'
        })
      })
      cols.forEach((cname, ci) => {
        body += '<text x="' + fmt(f.x + cellW * ci + cellW / 2) + '" y="' + fmt(f.y + f.ih + 14) + '" font-size="10" fill="#9aa4b2" text-anchor="middle">' + esc(cname) + '</text>'
      })
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
