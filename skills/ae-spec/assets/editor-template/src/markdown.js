/**
 * 极简 Markdown 渲染器（零依赖，画布预览与静态导出共用同一份实现）
 *
 * 只覆盖需求文档需要的子集：
 *   标题 / 段落 / 有序与无序列表（支持嵌套）/ 粗体 / 斜体 / 行内代码 /
 *   围栏代码块 / 引用 / 分隔线 / 表格 / 链接 / 图片。
 *
 * 安全约定：**不直通原始 HTML**，所有文本先转义，链接只允许 http(s)/mailto/#，
 * 图片只允许 http(s)/data:image 与项目相对路径。导出页因此不会执行文档里的脚本。
 */

const BLOCK_START = /^(?:#{1,6}\s|```|~~~|>\s?|(?:[-*+]|\d+\.)\s|(?:-{3,}|\*{3,}|_{3,})\s*$|\|)/

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeLink(url) {
  const text = String(url || '').trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text) || /^mailto:/i.test(text) || text.startsWith('#')) return text
  return ''
}

function safeImage(url) {
  const text = String(url || '').trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text) || /^data:image\//i.test(text)) return text
  if (/^[A-Za-z]:[\\/]/.test(text)) return text
  if (/^\.{1,2}\//.test(text) || /^[\w.@~%+-][\w./@~%+-]*$/.test(text)) return text
  return ''
}

/** 扫描 Markdown 链接/图片，支持 URL 里带平衡括号；生成的 HTML 先占位，避免被后续转义 */
function stashLinks(source, stash) {
  let out = ''
  let index = 0
  while (index < source.length) {
    const isImage = source[index] === '!' && source[index + 1] === '['
    const open = isImage ? index + 1 : index
    if (source[open] !== '[') {
      out += source[index]
      index += 1
      continue
    }
    const close = source.indexOf(']', open + 1)
    if (close < 0 || source[close + 1] !== '(') {
      out += source[index]
      index += 1
      continue
    }
    let depth = 1
    let cursor = close + 2
    while (cursor < source.length && depth > 0) {
      if (source[cursor] === '(') depth += 1
      else if (source[cursor] === ')') depth -= 1
      cursor += 1
    }
    if (depth !== 0) {
      out += source[index]
      index += 1
      continue
    }
    const label = source.slice(open + 1, close)
    const raw = source.slice(close + 2, cursor - 1).trim()
    const url = raw.replace(/\s+"[^"]*"$/, '')
    if (isImage) {
      const safe = safeImage(url)
      out += safe
        ? stash(`<img class="md-img" src="${escapeHtml(safe)}" alt="${escapeHtml(label)}">`)
        : escapeHtml(label)
    } else {
      const safe = safeLink(url)
      out += safe
        ? stash(`<a href="${escapeHtml(safe)}" rel="noreferrer">${escapeHtml(label)}</a>`)
        : escapeHtml(label)
    }
    index = cursor
  }
  return out
}

/** 行内语法：代码 → 图片/链接 → 转义 → 粗体/斜体/删除线 */
export function renderInline(text) {
  const tokens = []
  const stash = (html) => {
    tokens.push(html)
    return `\u0000${tokens.length - 1}\u0000`
  }
  let source = String(text == null ? '' : text)

  // 先摘出代码、图片、链接，避免它们的内部内容被后续转义/强调语法破坏
  source = source.replace(/`([^`\n]+)`/g, (match, code) => stash(`<code>${escapeHtml(code)}</code>`))
  source = stashLinks(source, stash)

  source = escapeHtml(source)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[\s(（])_([^_\n]+)_(?=$|[\s)）。，,.;；:：])/g, '$1<em>$2</em>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')

  return source.replace(/\u0000(\d+)\u0000/g, (match, index) => tokens[Number(index)] || '')
}

const LIST_LINE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/

function splitTableRow(line) {
  const cells = []
  let current = ''
  const text = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|'
      i += 1
      continue
    }
    if (ch === '|') {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function renderTable(headerLine, separatorLine, rowLines) {
  const headers = splitTableRow(headerLine)
  const aligns = splitTableRow(separatorLine).map((cell) => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    if (left) return 'left'
    return ''
  })
  const head = headers
    .map((cell, index) => `<th${aligns[index] ? ` style="text-align:${aligns[index]}"` : ''}>${renderInline(cell)}</th>`)
    .join('')
  const rows = rowLines
    .map((line) => {
      const cells = splitTableRow(line)
      return `<tr>${headers.map((_, index) => `<td${aligns[index] ? ` style="text-align:${aligns[index]}"` : ''}>${renderInline(cells[index] || '')}</td>`).join('')}</tr>`
    })
    .join('')
  return `<div class="md-table"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
}

function renderList(entries, start, indent) {
  const ordered = entries[start].ordered
  let html = ordered ? '<ol>' : '<ul>'
  let index = start
  while (index < entries.length) {
    const entry = entries[index]
    if (entry.indent !== indent) break
    if (entry.ordered !== ordered) break
    index += 1
    let children = ''
    if (index < entries.length && entries[index].indent > indent) {
      const nested = renderList(entries, index, entries[index].indent)
      children = nested.html
      index = nested.next
    }
    html += `<li>${renderInline(entry.text)}${children}</li>`
  }
  html += ordered ? '</ol>' : '</ul>'
  return { html, next: index }
}

/**
 * 渲染 Markdown 为 HTML。
 * @param {string} markdown
 * @param {{resolveImage?:(src:string)=>string}} [options]
 */
export function renderMarkdown(markdown, options = {}) {
  const text = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  const resolveImage = typeof options.resolveImage === 'function' ? options.resolveImage : (src) => src
  const out = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }

    const fence = /^(```|~~~)\s*([\w-]*)\s*$/.exec(line)
    if (fence) {
      const marker = fence[1]
      const lang = fence[2]
      const code = []
      index += 1
      while (index < lines.length && !lines[index].startsWith(marker)) {
        code.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      out.push(`<pre class="md-code"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      out.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`)
      index += 1
      continue
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr>')
      index += 1
      continue
    }

    if (/^>\s?/.test(line)) {
      const quote = []
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^>\s?/, ''))
        index += 1
      }
      out.push(`<blockquote>${renderMarkdown(quote.join('\n'), options)}</blockquote>`)
      continue
    }

    if (line.includes('|') && index + 1 < lines.length && TABLE_SEPARATOR.test(lines[index + 1])) {
      const header = line
      const separator = lines[index + 1]
      index += 2
      const rows = []
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(lines[index])
        index += 1
      }
      out.push(renderTable(header, separator, rows))
      continue
    }

    if (LIST_LINE.test(line)) {
      const entries = []
      while (index < lines.length) {
        const match = LIST_LINE.exec(lines[index])
        if (!match) break
        entries.push({
          indent: match[1].replace(/\t/g, '  ').length,
          ordered: /\d+\./.test(match[2]),
          text: match[3],
        })
        index += 1
      }
      const list = renderList(entries, 0, entries[0].indent)
      out.push(list.html)
      while (list.next < entries.length) {
        const rest = renderList(entries, list.next, entries[list.next].indent)
        out.push(rest.html)
        list.next = rest.next
      }
      continue
    }

    // 段落：连续非空、且不是其它块起始的行
    const paragraph = [line]
    index += 1
    while (index < lines.length && lines[index].trim() && !BLOCK_START.test(lines[index])) {
      paragraph.push(lines[index])
      index += 1
    }
    const content = paragraph
      .map((item) => renderInline(item.trim()))
      .join('\n')
    const withImages = content.replace(
      /<img class="md-img" src="([^"]*)"/g,
      (match, src) => `<img class="md-img" src="${escapeHtml(resolveImage(src) || src)}"`,
    )
    out.push(`<p>${withImages}</p>`)
  }

  return out.join('\n')
}

/** 提取 Markdown 中引用的图片地址（去重） */
export function collectMarkdownImages(markdown) {
  const sources = []
  const pattern = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
  let match = pattern.exec(String(markdown == null ? '' : markdown))
  while (match) {
    if (!/^data:/i.test(match[1])) sources.push(match[1])
    match = pattern.exec(markdown)
  }
  return [...new Set(sources)]
}

/** 把 Markdown 里的图片地址按 mapper 替换（用于导出时内联为 data URL） */
export function mapMarkdownImages(markdown, mapper) {
  return String(markdown == null ? '' : markdown).replace(
    /!\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g,
    (match, alt, src, title) => {
      const next = mapper(src)
      return `![${alt}](${next}${title || ''})`
    },
  )
}