/**
 * 极简 Markdown 渲染器（零依赖，画布预览与静态导出共用同一份实现）
 *
 * 只覆盖需求文档需要的子集：
 *   标题 / 段落 / 有序与无序列表（支持嵌套）/ 粗体 / 斜体 / 行内代码 /
 *   围栏代码块 / 引用 / 分隔线 / 表格 / 链接 / 图片 /
 *   Mermaid 图（flowchart / sequenceDiagram / stateDiagram / pie 的离线子集渲染）。
 *
 * 安全约定：**不直通原始 HTML**，所有文本先转义，链接只允许 http(s)/mailto/#，
 * 图片只允许 data:image 与工作区 `assets/` 下的相对路径；越界路径在渲染时直接退化为说明文字。
 * 导出页因此不会执行文档里的脚本，也不会读取工作区外的文件。
 */

import { escapeHtml } from './render.js'

export { escapeHtml }

const BLOCK_START = /^(?:#{1,6}\s|```|~~~|>\s?|(?:[-*+]|\d+\.)\s|(?:-{3,}|\*{3,}|_{3,})\s*$|\|)/

function safeLink(url) {
  const text = String(url || '').trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text) || /^mailto:/i.test(text) || text.startsWith('#')) return text
  return ''
}

function safeImage(url) {
  const text = String(url || '').trim()
  if (!text) return ''
  // 导出物必须离线自包含：只允许内嵌图片与工作区 assets/ 下的相对路径
  if (/^data:image\//i.test(text)) return text
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//')) return ''
  // 绝对路径、盘符、UNC 与目录穿越都不允许
  if (/^[\\/]/.test(text) || /^[A-Za-z]:[\\/]/.test(text)) return ''
  const parts = text.replace(/\\/g, '/').split('/')
  if (parts.some((part) => part === '..')) return ''
  if (parts[0] !== 'assets') return ''
  return text
}

/**
 * 解析 `[文字](地址)` / `![说明](地址 "标题")`，支持地址里带平衡括号。
 * 渲染、图片收集与图片替换共用这一个解析器，避免三处对「什么算图片」判断不一致。
 * @returns {{isImage:boolean,label:string,url:string,title:string,start:number,end:number}|null}
 */
export function parseMarkdownTarget(source, index) {
  const text = String(source == null ? '' : source)
  const at = Number(index) || 0
  const isImage = text[at] === '!' && text[at + 1] === '['
  const open = isImage ? at + 1 : at
  if (text[open] !== '[') return null
  const close = text.indexOf(']', open + 1)
  if (close < 0 || text[close + 1] !== '(') return null
  let depth = 1
  let cursor = close + 2
  while (cursor < text.length && depth > 0) {
    if (text[cursor] === '(') depth += 1
    else if (text[cursor] === ')') depth -= 1
    cursor += 1
  }
  if (depth !== 0) return null
  const label = text.slice(open + 1, close)
  const raw = text.slice(close + 2, cursor - 1).trim()
  const titled = /(\s+(?:"[^"]*"|'[^']*'))\s*$/.exec(raw)
  const title = titled ? titled[1].trim() : ''
  const url = titled ? raw.slice(0, titled.index).trim() : raw
  return { isImage, label, url, title, start: at, end: cursor }
}

/**
 * 把围栏代码块与行内代码替换成等长空格：扫描图片 / 链接时保持原文下标，
 * 但不会把代码示例里的 `![x](y)` 当成真实图片（与渲染器的处理顺序一致）。
 */
function maskCode(source) {
  const text = String(source == null ? '' : source)
  let out = ''
  let index = 0
  let fence = ''
  while (index < text.length) {
    const lineEnd = text.indexOf('\n', index)
    const end = lineEnd < 0 ? text.length : lineEnd + 1
    const line = text.slice(index, end)
    const trimmed = line.trimStart()
    if (fence) {
      out += ' '.repeat(line.length)
      if (trimmed.startsWith(fence)) fence = ''
    } else if (/^(```|~~~)\s*[\w-]*\s*$/.test(trimmed)) {
      fence = trimmed.slice(0, 3)
      out += ' '.repeat(line.length)
    } else {
      out += line.replace(/`[^`\n]+`/g, (code) => ' '.repeat(code.length))
    }
    index = end
  }
  return out
}

/** 扫描 Markdown 里的图片目标（与渲染共用同一解析器，跳过代码块 / 行内代码） */
export function scanMarkdownImages(markdown, visit) {
  const source = String(markdown == null ? '' : markdown)
  const masked = maskCode(source)
  const callback = typeof visit === 'function' ? visit : () => {}
  let index = 0
  while (index < source.length) {
    const probe = parseMarkdownTarget(masked, index)
    if (!probe) {
      index += 1
      continue
    }
    if (probe.isImage) {
      const target = parseMarkdownTarget(source, index)
      if (target) callback(target)
    }
    index = probe.end
  }
}

/** 扫描 Markdown 链接/图片；生成的 HTML 先占位，避免被后续转义 */
function stashLinks(source, stash, resolveImage) {
  let out = ''
  let index = 0
  while (index < source.length) {
    const target = parseMarkdownTarget(source, index)
    if (!target) {
      out += source[index]
      index += 1
      continue
    }
    if (target.isImage) {
      const safe = safeImage(target.url)
      // resolveImage 返回空串表示「这个地址不该渲染」（如编辑器无法提供的非工作区图片）
      const resolved = safe ? resolveImage(safe) : ''
      out += resolved
        ? stash(`<img class="md-img" src="${escapeHtml(resolved)}" alt="${escapeHtml(target.label)}">`)
        : escapeHtml(target.label)
    } else {
      const safe = safeLink(target.url)
      out += safe
        ? stash(`<a href="${escapeHtml(safe)}" rel="noreferrer">${escapeHtml(target.label)}</a>`)
        : escapeHtml(target.label)
    }
    index = target.end
  }
  return out
}

/** 行内语法：代码 → 图片/链接 → 转义 → 粗体/斜体/删除线 */
export function renderInline(text, resolveImage = (src) => src) {
  const tokens = []
  const stash = (html) => {
    tokens.push(html)
    return `\u0000${tokens.length - 1}\u0000`
  }
  let source = String(text == null ? '' : text)

  // 先摘出代码、图片、链接，避免它们的内部内容被后续转义/强调语法破坏
  source = source.replace(/`([^`\n]+)`/g, (match, code) => stash(`<code>${escapeHtml(code)}</code>`))
  source = stashLinks(source, stash, resolveImage)

  source = escapeHtml(source)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[\s(（])_([^_\n]+)_(?=$|[\s)）。，,.;；:：])/g, '$1<em>$2</em>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')

  return source.replace(/\u0000(\d+)\u0000/g, (match, index) => tokens[Number(index)] || '')
}

/* ------------------------------------------------------------------ *
 * Mermaid 离线渲染（零依赖子集）
 *
 * 需求文档里的图不该依赖 CDN：这里把常用 Mermaid 语法直接转成内联 SVG，
 * 编辑器预览与静态导出共用同一份实现，断网、双击打开都能显示。
 *
 * 支持：flowchart / graph（TD / TB / BT / LR / RL）、sequenceDiagram、
 *       stateDiagram-v2、pie。其它图类型保留源码并给出说明，不静默吞掉。
 * ------------------------------------------------------------------ */

/**
 * 由图表源码派生稳定的 marker id：
 * 同一张图永远得到同一个 id（构建可复现），不同图不会互相覆盖（同页多图不撞 id）。
 */
function markerFor(source) {
  let hash = 0
  const text = String(source == null ? '' : source)
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0
  }
  return 'mmd-arrow-' + (hash >>> 0).toString(36)
}

function textWidth(text) {
  let width = 0
  for (const ch of String(text)) width += ch.codePointAt(0) > 255 ? 14 : 8
  return width
}

function cleanLabel(value) {
  return String(value == null ? '' : value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/^"(.*)"$/, '$1')
    .trim()
}

function flowDir(value) {
  const dir = String(value || '').toUpperCase()
  return ['TD', 'TB', 'BT', 'LR', 'RL'].includes(dir) ? dir : 'TB'
}

/** 把 `-- 文本 -->` 这类带文字箭头压成 `-->|文本|`，便于统一解析 */
function normalizeFlowLine(line) {
  return line
    .replace(/(^|\s)-{2,3}\s+([^|\n]+?)\s+(-{2,3}>?)/g, '$1 $3|$2|')
    .replace(/(^|\s)={2,3}\s+([^|\n]+?)\s+(={2,3}>?)/g, '$1 $3|$2|')
    .replace(/(^|\s)-\.\s+([^|\n]+?)\s+\.-?>/g, '$1 -.->|$2|')
}

const FLOW_NODE = /^([A-Za-z0-9_][\w.-]*)\s*(?:\(\(([\s\S]*?)\)\)|\(([\s\S]*?)\)|\[([\s\S]*?)\]|\{([\s\S]*?)\}|>\s*([\s\S]*?)\])?/
const FLOW_ARROW = /^\s*(-{2,3}>?|={2,3}>?|-\.-?>?|\.-+>?)\s*(?:\|([^|]*)\|)?/

function flowShape(match) {
  if (match[2] != null) return { label: match[2], shape: 'circle' }
  if (match[3] != null) return { label: match[3], shape: 'round' }
  if (match[4] != null) return { label: match[4], shape: 'rect' }
  if (match[5] != null) return { label: match[5], shape: 'diamond' }
  if (match[6] != null) return { label: match[6], shape: 'flag' }
  return { label: '', shape: null }
}

function parseFlowchart(source) {
  const lines = String(source || '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('%%'))
  const head = lines.shift() || ''
  const direction = flowDir((head.match(/(TD|TB|BT|LR|RL)/i) || [])[1])
  const nodes = new Map()
  const edges = []
  const ensure = (id, label, shape) => {
    const node = nodes.get(id) || { id, label: label || id, shape: shape || 'rect' }
    if (label) node.label = label
    if (shape) node.shape = shape
    nodes.set(id, node)
    return node
  }
  for (const raw of lines) {
    if (/^(subgraph|end|classDef|class|style|linkStyle|click)\b/.test(raw)) continue
    const line = normalizeFlowLine(raw)
    let cursor = 0
    let previous = null
    while (cursor < line.length) {
      const rest = line.slice(cursor)
      const nodeMatch = FLOW_NODE.exec(rest.replace(/^\s+/, ''))
      if (!nodeMatch) break
      const nodeText = flowShape(nodeMatch)
      const node = ensure(nodeMatch[1], cleanLabel(nodeText.label), nodeText.shape)
      previous = node
      cursor += rest.length - rest.replace(/^\s+/, '').length + nodeMatch[0].length
      const arrowMatch = FLOW_ARROW.exec(line.slice(cursor))
      if (!arrowMatch) break
      const arrow = arrowMatch[1]
      const label = cleanLabel(arrowMatch[2] || '')
      cursor += arrowMatch[0].length
      const nextRest = line.slice(cursor).replace(/^\s+/, '')
      const nextMatch = FLOW_NODE.exec(nextRest)
      if (!nextMatch) break
      const nextText = flowShape(nextMatch)
      const target = ensure(nextMatch[1], cleanLabel(nextText.label), nextText.shape)
      edges.push({ from: previous.id, to: target.id, label, dashed: arrow.includes('.'), plain: !arrow.includes('>') })
      previous = target
      cursor += line.slice(cursor).length - nextRest.length + nextMatch[0].length
    }
  }
  return { direction, nodes: [...nodes.values()], edges }
}

function layoutFlowchart(graph) {
  const index = new Map(graph.nodes.map((node, i) => [node.id, i]))
  const rank = new Map(graph.nodes.map((node) => [node.id, 0]))
  for (let round = 0; round <= graph.nodes.length; round += 1) {
    let changed = false
    for (const edge of graph.edges) {
      if (!index.has(edge.from) || !index.has(edge.to)) continue
      const from = rank.get(edge.from)
      const to = rank.get(edge.to)
      if (to < from + 1) {
        rank.set(edge.to, from + 1)
        changed = true
      }
    }
    if (!changed) break
  }
  const rows = []
  for (const node of graph.nodes) {
    const level = rank.get(node.id) || 0
    while (rows.length <= level) rows.push([])
    rows[level].push(node)
  }
  const horizontal = graph.direction === 'LR' || graph.direction === 'RL'
  if (graph.direction === 'BT' || graph.direction === 'RL') rows.reverse()
  const pad = 24
  const gapMain = 56
  const gapCross = 32
  for (const node of graph.nodes) {
    node.w = Math.max(64, Math.min(260, textWidth(node.label) + 28))
    node.h = node.shape === 'diamond' || node.shape === 'circle' ? 48 : 38
  }
  let main = pad
  let crossSize = 0
  for (const row of rows) {
    const primary = Math.max(0, ...row.map((node) => (horizontal ? node.w : node.h)))
    let cross = pad
    for (const node of row) {
      node.cx = horizontal ? main + primary / 2 : cross + node.w / 2
      node.cy = horizontal ? cross + node.h / 2 : main + primary / 2
      cross += (horizontal ? node.h : node.w) + gapCross
    }
    crossSize = Math.max(crossSize, cross - gapCross + pad)
    main += primary + gapMain
  }
  return {
    width: Math.round(horizontal ? main - gapMain + pad : crossSize),
    height: Math.round(horizontal ? crossSize : main - gapMain + pad),
  }
}

function clipToBox(node, targetX, targetY) {
  const dx = targetX - node.cx
  const dy = targetY - node.cy
  if (!dx && !dy) return { x: node.cx, y: node.cy }
  const scale = Math.min(
    dx ? node.w / 2 / Math.abs(dx) : Infinity,
    dy ? node.h / 2 / Math.abs(dy) : Infinity,
  )
  return { x: node.cx + dx * scale, y: node.cy + dy * scale }
}

function flowNodeSvg(node) {
  const x = node.cx - node.w / 2
  const y = node.cy - node.h / 2
  if (node.shape === 'diamond') {
    return '<polygon points="' + [node.cx, y, node.cx + node.w / 2, node.cy, node.cx, y + node.h, node.cx - node.w / 2, node.cy].join(',') + '" fill="#fff8e7" stroke="#d97706" stroke-width="1.5"/>'
  }
  if (node.shape === 'circle') {
    return '<ellipse cx="' + node.cx + '" cy="' + node.cy + '" rx="' + node.w / 2 + '" ry="' + node.h / 2 + '" fill="#eef7ff" stroke="#2563eb" stroke-width="1.5"/>'
  }
  const radius = node.shape === 'round' ? node.h / 2 : 8
  return '<rect x="' + x + '" y="' + y + '" width="' + node.w + '" height="' + node.h + '" rx="' + radius + '" fill="#f5f7ff" stroke="#3b6ef5" stroke-width="1.5"/>'
}

function renderFlowchart(source) {
  return renderFlowchartGraph(parseFlowchart(source), markerFor(source))
}

function renderSequenceDiagram(source) {
  const lines = String(source || '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('%%'))
  lines.shift()
  const actors = []
  const tokens = []
  const ensure = (id, label) => {
    if (!actors.some((actor) => actor.id === id)) actors.push({ id, label: label || id })
  }
  for (const line of lines) {
    const participant = /^(?:participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i.exec(line)
    if (participant) {
      ensure(participant[1], cleanLabel(participant[2] || participant[1]))
      continue
    }
    const arrow = /^([^\s]+?)\s*(-->>|->>|-->|->|-\)|--\))\s*([^\s:]+)\s*:\s*(.+)$/.exec(line)
    if (arrow) {
      ensure(arrow[1])
      ensure(arrow[3])
      tokens.push({ type: 'message', from: arrow[1], to: arrow[3], text: cleanLabel(arrow[4]), dashed: arrow[2].startsWith('--') })
      continue
    }
    const note = /^note\s+(?:over|left of|right of)\s+([^:]+):\s*(.+)$/i.exec(line)
    if (note) {
      const ids = note[1].split(',').map((id) => id.trim()).filter(Boolean)
      ids.forEach((id) => ensure(id))
      tokens.push({ type: 'note', ids, text: cleanLabel(note[2]) })
    }
  }
  if (!actors.length) return ''
  const lane = Math.max(150, Math.max(...actors.map((actor) => textWidth(actor.label))) + 70)
  const top = 24
  const boxW = lane - 28
  const boxH = 34
  const left = 28
  const width = left * 2 + lane * actors.length
  let y = top + boxH + 34
  const centers = new Map(actors.map((actor, index) => [actor.id, left + lane / 2 + index * lane]))
  const actorSvg = actors.map((actor) => {
    const cx = centers.get(actor.id)
    return '<rect x="' + (cx - boxW / 2) + '" y="' + top + '" width="' + boxW + '" height="' + boxH + '" rx="8" fill="#f5f7ff" stroke="#3b6ef5" stroke-width="1.5"/>'
      + '<text x="' + cx + '" y="' + (top + boxH / 2 + 5) + '" font-size="13" text-anchor="middle" fill="#1f2430">' + escapeHtml(actor.label) + '</text>'
      + '<line x1="' + cx + '" y1="' + (top + boxH) + '" x2="' + cx + '" y2="__BOTTOM__" stroke="#cbd5e1" stroke-dasharray="4 4"/>'
  }).join('')
  const body = []
  for (const token of tokens) {
    if (token.type === 'note') {
      const xs = token.ids.map((id) => centers.get(id)).filter((n) => n != null)
      const x1 = Math.min(...xs) - 70
      const x2 = Math.max(...xs) + 70
      body.push('<rect x="' + x1 + '" y="' + (y - 14) + '" width="' + (x2 - x1) + '" height="28" rx="6" fill="#fffbeb" stroke="#f59e0b"/>'
        + '<text x="' + ((x1 + x2) / 2) + '" y="' + (y + 5) + '" font-size="12" text-anchor="middle" fill="#92400e">' + escapeHtml(token.text) + '</text>')
      y += 46
      continue
    }
    const from = centers.get(token.from)
    const to = centers.get(token.to)
    body.push('<line x1="' + from + '" y1="' + y + '" x2="' + to + '" y2="' + y + '" stroke="#475569" stroke-width="1.6"' + (token.dashed ? ' stroke-dasharray="5 4"' : '') + ' marker-end="url(#__MARKER__)"/>')
    body.push('<text x="' + ((from + to) / 2) + '" y="' + (y - 8) + '" font-size="12" text-anchor="middle" fill="#1f2430"><tspan stroke="#ffffff" stroke-width="3" paint-order="stroke">' + escapeHtml(token.text) + '</tspan></text>')
    y += 46
  }
  const height = Math.max(y + 10, top + boxH + 40)
  const marker = markerFor(source)
  const lifelines = actorSvg.replace(/__BOTTOM__/g, String(height - 8))
  return '<svg class="mermaid-svg" viewBox="0 0 ' + width + ' ' + Math.round(height) + '" role="img" aria-label="Mermaid 时序图">'
    + '<defs><marker id="' + marker + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#475569"/></marker></defs>'
    + lifelines + body.join('').replace(/__MARKER__/g, marker) + '</svg>'
}

function renderStateDiagram(source) {
  const lines = String(source || '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('%%'))
  lines.shift()
  const nodes = new Map()
  const edges = []
  const ensure = (id) => {
    if (!nodes.has(id)) nodes.set(id, { id, label: id === '__start__' || id === '__end__' ? '' : id, shape: id === '__start__' || id === '__end__' ? 'circle' : 'round' })
  }
  for (const line of lines) {
    const match = /^(\[\*\]|[^\s]+)\s*-->\s*(\[\*\]|[^\s:]+)\s*(?::\s*(.+))?$/.exec(line)
    if (!match) continue
    const from = match[1] === '[*]' ? '__start__' : match[1]
    const to = match[2] === '[*]' ? '__end__' : match[2]
    ensure(from)
    ensure(to)
    edges.push({ from, to, label: cleanLabel(match[3] || ''), dashed: false, plain: false })
  }
  if (!nodes.size) return ''
  return renderFlowchartGraph({ direction: 'LR', nodes: [...nodes.values()], edges }, markerFor(source))
}

function renderFlowchartGraph(graph, marker) {
  if (!graph.nodes.length) return ''
  const size = layoutFlowchart(graph)
  const edges = graph.edges.map((edge) => {
    const from = graph.nodes.find((node) => node.id === edge.from)
    const to = graph.nodes.find((node) => node.id === edge.to)
    if (!from || !to) return ''
    const start = clipToBox(from, to.cx, to.cy)
    const end = clipToBox(to, from.cx, from.cy)
    return '<line x1="' + start.x.toFixed(1) + '" y1="' + start.y.toFixed(1) + '" x2="' + end.x.toFixed(1) + '" y2="' + end.y.toFixed(1) + '" stroke="#64748b" stroke-width="1.6" marker-end="url(#' + marker + ')"/>'
      + (edge.label ? '<text x="' + ((start.x + end.x) / 2).toFixed(1) + '" y="' + ((start.y + end.y) / 2 - 6).toFixed(1) + '" font-size="12" text-anchor="middle" fill="#475569"><tspan stroke="#ffffff" stroke-width="3" paint-order="stroke">' + escapeHtml(edge.label) + '</tspan></text>' : '')
  }).join('')
  const nodes = graph.nodes.map((node) => flowNodeSvg(node)
    + '<text x="' + node.cx + '" y="' + (node.cy + 4) + '" font-size="13" text-anchor="middle" fill="#1f2430">' + escapeHtml(node.label) + '</text>').join('')
  return '<svg class="mermaid-svg" viewBox="0 0 ' + size.width + ' ' + size.height + '" role="img" aria-label="Mermaid 图">'
    + '<defs><marker id="' + marker + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b"/></marker></defs>'
    + edges + nodes + '</svg>'
}

function renderPieChart(source) {
  const lines = String(source || '').split('\n').map((line) => line.trim()).filter(Boolean)
  let title = ''
  const slices = []
  for (const line of lines) {
    const titleMatch = /^pie(?:\s+showData)?\s+title\s+(.+)$/i.exec(line)
    if (titleMatch) {
      title = cleanLabel(titleMatch[1])
      continue
    }
    const slice = /^"([^"]*)"\s*:\s*([\d.]+)$/.exec(line)
    if (slice) slices.push({ label: slice[1], value: Number(slice[2]) })
  }
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  if (!total) return ''
  const colors = ['#3b6ef5', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4', '#94a3b8']
  const cx = 110
  const cy = 110
  const radius = 88
  let angle = -Math.PI / 2
  const paths = slices.map((slice, index) => {
    const sweep = (slice.value / total) * Math.PI * 2
    const x1 = cx + radius * Math.cos(angle)
    const y1 = cy + radius * Math.sin(angle)
    const x2 = cx + radius * Math.cos(angle + sweep)
    const y2 = cy + radius * Math.sin(angle + sweep)
    const large = sweep > Math.PI ? 1 : 0
    const path = sweep >= Math.PI * 2 - 0.001
      ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + radius + '" fill="' + colors[index % colors.length] + '"/>'
      : '<path d="M' + cx + ',' + cy + ' L' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' A' + radius + ',' + radius + ' 0 ' + large + ' 1 ' + x2.toFixed(1) + ',' + y2.toFixed(1) + ' Z" fill="' + colors[index % colors.length] + '"/>'
    angle += sweep
    return path
  }).join('')
  const legend = slices.map((slice, index) => {
    const y = 34 + index * 24
    const pct = ((slice.value / total) * 100).toFixed(1)
    return '<rect x="244" y="' + (y - 10) + '" width="10" height="10" rx="2" fill="' + colors[index % colors.length] + '"/>'
      + '<text x="260" y="' + y + '" font-size="12" fill="#1f2430">' + escapeHtml(slice.label + ' ' + pct + '%') + '</text>'
  }).join('')
  return '<svg class="mermaid-svg" viewBox="0 0 430 ' + Math.max(240, 34 + slices.length * 24 + 20) + '" role="img" aria-label="Mermaid 饼图">'
    + (title ? '<text x="222" y="18" font-size="13" font-weight="600" text-anchor="middle" fill="#1f2430">' + escapeHtml(title) + '</text>' : '')
    + paths + legend + '</svg>'
}

/**
 * 渲染 Mermaid 子集为内联 SVG。
 * @param {string} source
 * @param {{type?:string}} [options] 图类型（默认取首行）
 * @returns {{ok:boolean,type:string,svg?:string,reason?:string}}
 */
export function renderMermaid(source, options = {}) {
  const text = String(source == null ? '' : source).replace(/\r\n?/g, '\n').trim()
  if (!text) return { ok: false, type: '', reason: '空图表' }
  const first = text.split('\n')[0].trim()
  const type = String(options.type || first).split(/\s+/)[0]
  try {
    let svg = ''
    let kind = type
    if (/^(flowchart|graph)$/i.test(type)) {
      svg = renderFlowchart(text)
      kind = 'flowchart'
    } else if (/^sequenceDiagram$/i.test(type)) {
      svg = renderSequenceDiagram(text)
      kind = 'sequenceDiagram'
    } else if (/^stateDiagram(-v2)?$/i.test(type)) {
      svg = renderStateDiagram(text)
      kind = 'stateDiagram'
    } else if (/^pie$/i.test(type)) {
      svg = renderPieChart(text)
      kind = 'pie'
    } else {
      return { ok: false, type, reason: '暂不支持离线渲染该图类型（可用 flowchart / sequenceDiagram / stateDiagram / pie）' }
    }
    return svg ? { ok: true, type: kind, svg } : { ok: false, type: kind, reason: '没有可渲染的内容' }
  } catch (error) {
    return { ok: false, type, reason: error.message || '渲染失败' }
  }
}

const LIST_LINE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/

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

function renderTable(headerLine, separatorLine, rowLines, resolveImage) {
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
    .map((cell, index) => `<th${aligns[index] ? ` style="text-align:${aligns[index]}"` : ''}>${renderInline(cell, resolveImage)}</th>`)
    .join('')
  const rows = rowLines
    .map((line) => {
      const cells = splitTableRow(line)
      return `<tr>${headers.map((_, index) => `<td${aligns[index] ? ` style="text-align:${aligns[index]}"` : ''}>${renderInline(cells[index] || '', resolveImage)}</td>`).join('')}</tr>`
    })
    .join('')
  return `<div class="md-table"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
}

function renderList(entries, start, indent, resolveImage) {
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
      const nested = renderList(entries, index, entries[index].indent, resolveImage)
      children = nested.html
      index = nested.next
    }
    html += `<li>${renderInline(entry.text, resolveImage)}${children}</li>`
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
      if (lang === 'mermaid') {
        const drawn = renderMermaid(code.join('\n'))
        if (drawn.ok) {
          out.push(`<figure class="md-mermaid" data-diagram="${escapeHtml(drawn.type)}">${drawn.svg}</figure>`)
        } else {
          out.push(`<div class="md-mermaid-fallback"><div class="md-mermaid-note">${escapeHtml(drawn.reason || '无法离线渲染该 Mermaid 图')}，下面保留源码。</div><pre class="md-code" data-lang="mermaid"><code>${escapeHtml(code.join('\n'))}</code></pre></div>`)
        }
        continue
      }
      out.push(`<pre class="md-code"${lang ? ` data-lang="${escapeHtml(lang)}"` : ''}><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      out.push(`<h${level}>${renderInline(heading[2].trim(), resolveImage)}</h${level}>`)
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
      out.push(renderTable(header, separator, rows, resolveImage))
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
      const list = renderList(entries, 0, entries[0].indent, resolveImage)
      out.push(list.html)
      while (list.next < entries.length) {
        const rest = renderList(entries, list.next, entries[list.next].indent, resolveImage)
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
      .map((item) => renderInline(item.trim(), resolveImage))
      .join('\n')
    out.push(`<p>${content}</p>`)
  }

  return out.join('\n')
}

/** 提取 Markdown 中引用的图片地址（去重，跳过 data URL） */
export function collectMarkdownImages(markdown) {
  const sources = []
  scanMarkdownImages(markdown, (image) => {
    if (!/^data:/i.test(image.url)) sources.push(image.url)
  })
  return [...new Set(sources)]
}

/** 把 Markdown 里的图片地址按 mapper 替换（用于导出时内联为 data URL） */
export function mapMarkdownImages(markdown, mapper) {
  const source = String(markdown == null ? '' : markdown)
  const resolve = typeof mapper === 'function' ? mapper : (src) => src
  let out = ''
  let last = 0
  scanMarkdownImages(source, (image) => {
    out += source.slice(last, image.start)
    const next = resolve(image.url)
    out += `![${image.label}](${next}${image.title ? ` ${image.title}` : ''})`
    last = image.end
  })
  return out + source.slice(last)
}