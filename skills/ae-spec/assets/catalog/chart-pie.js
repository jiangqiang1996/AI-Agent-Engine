import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-pie",
  kind: "chart",
  group: "图表",
  name: "饼图",
  size: {"w":340,"h":260},
  defaultProps: {
  "title": "饼图",
  "data": {
    "items": [
      {
        "name": "直接访问",
        "value": 335
      },
      {
        "name": "搜索引擎",
        "value": 310
      },
      {
        "name": "社交媒体",
        "value": 234
      },
      {
        "name": "邮件营销",
        "value": 135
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
      const w = num(ctx.width, 340), h = num(ctx.height, 260)
      const f = chartFrame(w, h, props)
      const items = objects((props.data || {}).items)
      const cx = f.x + f.iw / 2
      const cy = f.y + f.ih / 2
      const r = Math.min(f.iw, f.ih) / 2 - 6
      const total = items.reduce((s, it) => s + num(it.value, 0), 0) || 1
      let angle = -Math.PI / 2
      let body = ''
      items.forEach((it, i) => {
        const slice = (num(it.value, 0) / total) * Math.PI * 2
        body += '<path d="' + arcSector(cx, cy, r, 0, angle, angle + slice) + '" fill="' + f.pal[i % f.pal.length] + '"></path>'
        if (f.cfg.showLabels && slice > 0.3) {
          const p = pt(cx, cy, r * 0.6, angle + slice / 2)
          body += '<text x="' + fmt(p[0]) + '" y="' + fmt(p[1]) + '" font-size="10" fill="#fff" text-anchor="middle">' + fmt(Math.round((num(it.value, 0) / total) * 100)) + '%</text>'
        }
        angle += slice
      })
      if (f.cfg.showLegend !== false) body += legend(items.map((it) => it.name || ''), w - 12, f.title ? 30 : 14, f.pal)
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
