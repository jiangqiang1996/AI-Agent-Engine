import { esc, fmt, num, objects, chartFrame, yGrid, xLabels, legend, titleSvg, svgRoot, scale, niceMax, pt, arcSector, chartSchema } from './_helpers.js'

export default {
  id: "chart-funnel",
  kind: "chart",
  group: "图表",
  name: "漏斗图",
  size: {"w":340,"h":260},
  defaultProps: {
  "title": "漏斗图",
  "data": {
    "items": [
      {
        "name": "曝光",
        "value": 1000
      },
      {
        "name": "点击",
        "value": 600
      },
      {
        "name": "加购",
        "value": 300
      },
      {
        "name": "支付",
        "value": 120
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
      const total = items.reduce((s, it) => s + num(it.value, 0), 0) || 1
      const rowH = f.ih / Math.max(1, items.length)
      const cx = f.x + f.iw / 2
      let y = f.y
      let body = ''
      items.forEach((it, i) => {
        const ratio = num(it.value, 0) / total
        const topW = f.iw * (1 - i / (items.length + 1))
        const botW = f.iw * (1 - (i + 1) / (items.length + 1))
        const x0 = f.x + (f.iw - topW) / 2
        const x1 = f.x + (f.iw - botW) / 2
        body += '<polygon points="' + fmt(x0) + ',' + fmt(y) + ' ' + fmt(x0 + topW) + ',' + fmt(y) + ' ' + fmt(x1 + botW) + ',' + fmt(y + rowH * 0.86) + ' ' + fmt(x1) + ',' + fmt(y + rowH * 0.86) + '" fill="' + f.pal[i % f.pal.length] + '" opacity="' + fmt(0.55 + 0.4 * ratio) + '"></polygon>'
        body += '<text x="' + fmt(cx) + '" y="' + fmt(y + rowH * 0.5) + '" font-size="11" fill="#fff" text-anchor="middle">' + esc(it.name || '') + ' ' + esc(it.value) + '</text>'
        y += rowH
      })
      return svgRoot(w, h, titleSvg(f, w) + body)
    },
}
