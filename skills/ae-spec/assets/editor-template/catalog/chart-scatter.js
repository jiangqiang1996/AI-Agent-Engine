import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-scatter",
  kind: "chart",
  group: "图表",
  name: "散点图",
  size: {"w":440,"h":260},
  defaultProps: {
  "title": "散点图",
  "data": {
    "series": [
      {
        "name": "A 组",
        "points": [
          [
            10,
            20
          ],
          [
            30,
            50
          ],
          [
            45,
            30
          ],
          [
            60,
            80
          ],
          [
            80,
            60
          ]
        ]
      },
      {
        "name": "B 组",
        "points": [
          [
            15,
            60
          ],
          [
            35,
            25
          ],
          [
            55,
            70
          ],
          [
            75,
            40
          ]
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
      const series = objects((props.data || {}).series)
      let maxX = 1, maxY = 1
      series.forEach((s) => (s.points || []).forEach((p) => { maxX = Math.max(maxX, num(p[0], 0)); maxY = Math.max(maxY, num(p[1], 0)) }))
      maxX = niceMax(maxX); maxY = niceMax(maxY)
      const x = scale(0, maxX, f.x, f.x + f.iw)
      const y = scale(0, maxY, f.y + f.ih, f.y)
      let body = ''
      for (let g = 0; g <= 4; g += 1) {
        const yy = f.y + (f.ih * g) / 4
        if (f.cfg.showGrid !== false) body += '<line x1="' + fmt(f.x) + '" y1="' + fmt(yy) + '" x2="' + fmt(f.x + f.iw) + '" y2="' + fmt(yy) + '" stroke="#eef1f6"/>'
      }
      series.forEach((s, si) => {
        (s.points || []).forEach((p) => {
          body += '<circle cx="' + fmt(x(num(p[0], 0))) + '" cy="' + fmt(y(num(p[1], 0))) + '" r="4" fill="' + f.pal[si % f.pal.length] + '" opacity="0.8"></circle>'
        })
      })
      if (f.cfg.showLegend !== false && series.length > 1) body += legend(series.map((s) => s.name || ''), w - 12, f.title ? 30 : 14, f.pal)
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
