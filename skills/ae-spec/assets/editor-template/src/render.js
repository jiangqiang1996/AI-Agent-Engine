/**
 * 目录部件 → 真实 DOM 片段（纯函数，编辑器画布与静态导出共用同一份渲染契约）。
 *
 * 返回的 HTML 中，`data-prop` 的 span 在编辑态会变成可就地改字的输入框；
 * 元素上的 `textStyles` 会以行内样式补到对应文字上，因此页面上每一处可编辑文字
 * 都能单独改字号 / 颜色 / 字重，导出页与画布表现一致。
 */

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function placeholder(text, color = '#9aa4b2') {
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed ${color};border-radius:6px;color:${color};font-size:12px">${escapeHtml(text)}</div>`
}

/** 文字覆盖 → 行内样式（静态导出通过 lib/model.mjs 复用同一实现） */
export function textStyleCss(style) {
  if (!style || typeof style !== 'object') return ''
  const parts = []
  if (style.fs != null && style.fs !== '') {
    const size = Number(style.fs)
    if (Number.isFinite(size) && size >= 6 && size <= 300) parts.push(`font-size:${Math.round(size)}px`)
  }
  if (typeof style.color === 'string' && style.color.trim()) {
    const color = style.color.trim()
    const safe = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
      || /^rgba?\(\s*[\d.%\s,/]+\)$/i.test(color)
      || /^[a-z]{3,20}$/i.test(color)
    if (safe) parts.push(`color:${color}`)
  }
  if (style.weight != null && style.weight !== '') {
    const weight = String(style.weight)
    if (/^(normal|bold|[1-9]00)$/.test(weight)) parts.push(`font-weight:${weight}`)
  }
  return parts.join(';')
}

/** 给渲染结果里的 `data-prop` 文字挂上行内样式 */
export function applyTextStyles(html, textStyles) {
  const styles = textStyles && typeof textStyles === 'object' ? textStyles : null
  const keys = styles ? Object.keys(styles).filter((key) => textStyleCss(styles[key])) : []
  if (!keys.length) return html
  return String(html == null ? '' : html).replace(
    /<span class="(cfield[^"]*)"([^>]*?)data-prop="([^"]*)"([^>]*)>/g,
    (match, classAttr, before, key, after) => {
      const css = textStyleCss(styles[key])
      if (!css) return match
      // 组件自带行内样式时追加覆盖（同属性后写的生效），不能整段丢弃
      const mergeInto = (chunk) => String(chunk || '').replace(
        /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/,
        (whole, quoted, doubleQuoted, singleQuoted) => {
          const base = doubleQuoted != null ? doubleQuoted : singleQuoted
          const quote = doubleQuoted != null ? '"' : "'"
          return ` style=${quote}${base.replace(/;?\s*$/, ';')}${css}${quote}`
        },
      )
      const nextBefore = mergeInto(before)
      const nextAfter = mergeInto(after)
      if (nextBefore === before && nextAfter === after) {
        return `<span class="${classAttr}"${before}data-prop="${key}" style="${css}"${after}>`
      }
      return `<span class="${classAttr}"${nextBefore}data-prop="${key}"${nextAfter}>`
    },
  )
}

export function elementHtml(el, def, ctx = {}, imageUrl = '') {
  if (!el) return ''
  if (el.kind === 'image') {
    if (!imageUrl) return placeholder(`图片占位 ${el.alt || ''}`)
    const fit = el.fit === 'contain' ? 'contain' : 'cover'
    return `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(el.alt || '')}" style="width:100%;height:100%;object-fit:${fit};display:block">`
  }
  if (!def || typeof def.render !== 'function') return placeholder(`未知目录部件 ${el.catalogId || ''}`, '#dc2626')
  try {
    const out = String(def.render(el.props || {}, ctx) || '')
    return applyTextStyles(out || placeholder(`空渲染 ${el.catalogId || ''}`, '#dc2626'), el.textStyles)
  } catch (error) {
    return placeholder(`渲染失败 ${el.catalogId || ''}：${error.message}`, '#dc2626')
  }
}

/** 从渲染出的 HTML 里取出全部可编辑文字（data-prop 键 + 当前文本） */
export function collectFields(html) {
  const out = []
  const text = String(html == null ? '' : html)
  const pattern = /<span class="cfield[^"]*" data-prop="([^"]*)"[^>]*>([\s\S]*?)<\/span>/g
  let match
  while ((match = pattern.exec(text))) {
    const key = match[1]
    if (out.some((item) => item.key === key)) continue
    out.push({ key, text: match[2].replace(/<[^>]*>/g, '') })
  }
  return out
}
