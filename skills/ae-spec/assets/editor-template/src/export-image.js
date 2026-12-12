/**
 * 把画布 DOM 包成可下载的设计图（SVG / PNG 同源）。
 * foreignObject 让 HTML 组件保持真实渲染结果，PNG 由浏览器把同一份 SVG 画到 canvas。
 */

/** 背景色写进 HTML 属性：页面底色来自用户输入，必须转义 */
function escapeAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildDesignSvg({ width = 1440, height = 900, background = '#ffffff', innerHtml = '' }) {
  // 非法（非数字 / 0 / 负数）尺寸回退到默认值，而不是导出一张 1px 的图
  const size = (value, fallback) => {
    const n = Math.round(Number(value))
    return Number.isFinite(n) && n > 0 ? n : fallback
  }
  const w = size(width, 1440)
  const h = size(height, 900)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<foreignObject x="0" y="0" width="${w}" height="${h}">`,
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;overflow:hidden;box-sizing:border-box;background:${escapeAttr(background)}">${innerHtml}</div>`,
    '</foreignObject>',
    '</svg>',
  ].join('')
}

export function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(String(svg))}`
}
