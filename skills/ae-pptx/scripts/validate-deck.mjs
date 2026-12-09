#!/usr/bin/env node
/**
 * PPTX 视觉验证器（解析 `officecli view <file> html` 的输出）
 *
 * 逐页检查并报告：
 *   1. 文本重叠      两个文本 shape 的交集面积 > 较小面积的 10%
 *   2. 文本溢出      按换行估算行数，比对 shape 高度；单个不可断词超宽也算
 *   3. 文字块过长    单个 shape 的段落数 > 3
 *   4. 文字过密      单页内容行数 > 预算（默认 10，不含页眉/页脚框架）
 *   5. 纯文字页      整页没有任何"纯装饰形状"（无文字的形状）
 *   6. 越出页边距    内容超出左右 50pt / 上下边界
 *   7. 底部留白过大  内容底边距页脚太远（版面偏上）
 *   8. 字号过小      文本字号 < 9pt
 *   9. 文字占比过高  文本形状面积 / 内容区面积 > 40%（该用图形承载）
 *  10. 页面过重      浅底页面的深色填充面积 > 35%（大面积深色块压得慌）
 *  11. 节奏单调      连续多页使用同一条通栏色带（每页都"黑底白字"）
 *  12. 深色页过多    深色页占总页数 > 40%（深色应是节奏点，不是背景）
 *  13. AI 味文案     命中套话词表 / 占位文本 / emoji / 感叹号堆叠 / 疑问式标题
 *  14. 标题套式      多页使用「X：Y」式冒号标题（全文上限 1 页）
 *  15. 版式雷同      连续多页使用同一版式骨架（形状几何完全一致）
 *  16. 三卡套式      三张等宽卡片占页面比例过高（AI 默认布局）
 *  17. 彩虹卡片      同组卡片跨 3 个以上色相（拼凑感）
 *  18. 字体过多      全文出现的字体家族超过上限
 *
 * 用法：
 *   node scripts/validate-deck.mjs --html ae/pptx/deck.html
 *   node scripts/validate-deck.mjs --html ae/pptx/deck.html --max-lines 12 --json
 *   node scripts/validate-deck.mjs --html deck.html --cwd <项目根>
 *   node scripts/validate-deck.mjs --html deck.html --ai-allow "生态,闭环" --max-ai-hits 2 --allow-emoji
 *   node scripts/validate-deck.mjs --html deck.html --max-same-layout 2 --max-fonts 5
 *
 * 退出码：0 通过 / 1 发现问题
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { resolveOwningSkillName, skillTempDir } from './lib/ae-paths.mjs'

const SCRIPT_URL = import.meta.url
/** 幻灯片面积（960 × 540） */
const SLIDE_AREA = 960 * 540
/** 页面框架区（页眉标题 / 页码 / 页脚）不算内容行 */
const FRAME_TOP = 60
const FRAME_BOTTOM = 470
/** 标准内容区面积（用于计算文字面积占比，跨页可比） */
const CONTENT_AREA = 860 * 435

/* ------------------------------------------------------------------ *
 * 去 AI 味的词表与阈值
 * ------------------------------------------------------------------ */
/** 中文套话词：命中即提示改写（具体清单同步在 references/anti-ai-flavor.md） */
const AI_PHRASES_ZH = [
  '赋能', '闭环', '抓手', '势能', '心智', '破局', '出圈', '组合拳', '护城河', '飞轮',
  '砥砺', '行稳致远', '守正创新', '新范式', '底层逻辑', '顶层设计', '数字化转型',
  '一站式', '全方位', '多维度', '全链路', '深度融合', '助力', '打造', '引领',
  '重塑', '颠覆', '革命性', '智慧化', '标杆', '蓝图', '极致', '丝滑', '无感',
]
/** 英文套话词：不区分大小写，按子串计 */
const AI_PHRASES_EN = [
  'leverage', 'seamless', 'robust', 'cutting-edge', 'game-changer', 'game changer',
  'unlock', 'empower', 'elevate', 'unleash', 'streamline', 'holistic', 'innovative',
  'transformative', 'revolutionize', 'revolutionise', 'delve', 'tapestry',
  "in today's fast-paced world", "it's worth noting",
]
/** 占位文本：没写完的模板痕迹 */
const AI_PLACEHOLDERS = [
  /lorem ipsum/i, /\bacme\b/i, /\bjane doe\b/i, /\bjohn doe\b/i,
  /示例文本/, /这里是标题/, /标题文字/, /待补充/, /\bTODO\b/, /\bTBD\b/,
]
/** emoji（含默认 emoji 呈现的符号）；©®™ 不算 */
const EMOJI = /\p{Extended_Pictographic}/gu
/** 通用族名不参与"字体过多"计数 */
const GENERIC_FONTS = new Set([
  'sans-serif', 'serif', 'monospace', 'system-ui', 'inherit', 'initial',
  'ui-sans-serif', 'ui-serif', 'ui-monospace', '-apple-system', 'cursive', 'fantasy',
])

/* ------------------------------------------------------------------ *
 * 参数
 * ------------------------------------------------------------------ */
function parseArgs(argv) {
  const args = {
    maxLines: 10,
    minFont: 9,
    minGap: 90,
    margin: 50,
    textAreaRatio: 0.4,
    maxDarkRatio: 0.35,
    maxDarkPageRatio: 0.4,
    maxSameBand: 3,
    maxAiHits: 0,
    maxSameLayout: 1,
    maxThreeCardRatio: 0.4,
    maxFonts: 4,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      args[key] = true
      continue
    }
    args[key] = /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value
    i += 1
  }
  return args
}

/* ------------------------------------------------------------------ *
 * HTML 解析
 * ------------------------------------------------------------------ */
const CJK = /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/

function decodeEntities(text) {
  return String(text ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()
}

/** 估算一行文本宽度（pt）：CJK = 字号，ASCII ≈ 0.55 字号，空格 ≈ 0.27 字号 */
function estimateWidth(line, fontSize) {
  let width = 0
  for (const ch of line) {
    if (ch === ' ') width += fontSize * 0.27
    else if (CJK.test(ch)) width += fontSize
    else width += fontSize * 0.55
  }
  return width
}

/**
 * 最长"不可断片段"宽度（pt）。
 * 中日韩字符可在任意字间断行 → 单字即一个片段；
 * 连续的 ASCII 单词（字母数字串）才是真正不可断的片段。
 */
function longestUnbreakable(line, fontSize) {
  let longest = fontSize
  let run = ''
  const flush = () => {
    if (run) {
      longest = Math.max(longest, estimateWidth(run, fontSize))
      run = ''
    }
  }
  for (const ch of line) {
    if (ch === ' ' || CJK.test(ch)) {
      flush()
      continue
    }
    run += ch
  }
  flush()
  return longest
}

/** 相对亮度（0~255），用于判断深/浅 */
function luminance(hex) {
  const value = String(hex ?? '').replace('#', '')
  if (value.length < 6) return 255
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** HEX → HSL（h 0~360，s/l 0~1） */
function hexToHsl(hex) {
  const value = String(hex ?? '').replace('#', '')
  if (value.length < 6) return null
  const r = parseInt(value.slice(0, 2), 16) / 255
  const g = parseInt(value.slice(2, 4), 16) / 255
  const b = parseInt(value.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return { h: h * 60, s, l }
}

/** 字体族归一化：取第一个族名、去引号、小写 */
function normalizeFontFamily(value) {
  let first = String(value).split(',')[0].trim()
  if (first.startsWith('"') || first.startsWith("'")) {
    first = first.replace(/^['"]+|['"]+$/g, '')
  } else {
    first = first.split(/["']/)[0].trim()
  }
  return first.toLowerCase()
}

/** 标题类文本：字号够大、只有一个段落、长度像标题 */
function isTitleLike(shape) {
  return Boolean(shape.fontSize && shape.fontSize >= 20 && shape.paras.length === 1 && shape.paras[0].length <= 40)
}

/** 内容区形状（排除页眉/页脚框架与整页背景） */
function contentAreaShapes(shapes) {
  return shapes.filter((s) =>
    s.top >= FRAME_TOP && s.top + s.height <= 505 && s.width < 950 && s.height < 520)
}

/** 版式骨架签名：只看无文字的图形，按相对位置量化，忽略文字长度差异 */
function layoutSignature(shapes) {
  const content = contentAreaShapes(shapes).filter((s) => s.paras.length === 0 && !s.isPicture)
  if (content.length < 3) return null
  const minX = Math.min(...content.map((s) => s.left))
  const minY = Math.min(...content.map((s) => s.top))
  const quantize = (value) => Math.round(value / 10) * 10
  return content
    .map((s) => `${quantize(s.left - minX)},${quantize(s.top - minY)},${quantize(s.width)},${quantize(s.height)}`)
    .sort()
    .join('|')
}

/** 卡片类形状：内容区里中等大小、有填充的矩形 */
function cardShapes(shapes) {
  return contentAreaShapes(shapes).filter((s) =>
    s.paras.length === 0 && !s.isPicture && s.fill &&
    s.width >= 80 && s.width <= 900 && s.height >= 40 && s.height <= 400)
}

/** 三张等宽等高、同一水平线的卡片（AI 最爱布局） */
function detectThreeCards(shapes) {
  const cards = cardShapes(shapes)
  if (cards.length !== 3) return false
  const [a, b, c] = [...cards].sort((p, q) => p.left - q.left)
  const near = (x, y) => Math.abs(x - y) <= 2
  return near(a.width, b.width) && near(b.width, c.width) &&
    near(a.height, b.height) && near(b.height, c.height) &&
    near(a.top, b.top) && near(b.top, c.top)
}

/** 同尺寸卡片组里出现 3 个以上色相 → 返回最大色相跨度，否则 null */
function detectRainbowCards(shapes) {
  const groups = new Map()
  for (const card of cardShapes(shapes)) {
    const key = `${Math.round(card.width / 10)}x${Math.round(card.height / 10)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(card)
  }
  for (const group of groups.values()) {
    if (group.length < 3) continue
    const hues = group
      .map((card) => hexToHsl(card.fill))
      .filter((hsl) => hsl && hsl.s >= 0.15 && hsl.l >= 0.15 && hsl.l <= 0.95)
      .map((hsl) => hsl.h)
    if (hues.length < 3) continue
    const buckets = new Set(hues.map((h) => Math.round(h / 30) % 12))
    if (buckets.size < 3) continue
    let spread = 0
    for (let i = 0; i < hues.length; i += 1) {
      for (let j = i + 1; j < hues.length; j += 1) {
        const diff = Math.abs(hues[i] - hues[j])
        spread = Math.max(spread, Math.min(diff, 360 - diff))
      }
    }
    if (spread >= 90) return Math.round(spread)
  }
  return null
}

/**
 * 提取普通 HTML 属性值。
 *
 * 属性名必须落在属性边界上（前面是空白或串首），避免 `style` 命中 `mystyle`。
 *
 * @param {string} attrs 属性串
 * @param {string} name 属性名
 * @returns {string} 属性值；没有该属性时返回空串
 */
function extractAttribute(attrs, name) {
  const source = String(attrs ?? '')
  const matcher = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i')
  const found = source.match(matcher)
  if (!found) {
    return ''
  }
  return found[1] !== undefined ? found[1] : (found[2] ?? '')
}

/**
 * 提取 style 属性值。
 *
 * style 的值里常嵌套引号（如 `font-family:"Microsoft YaHei"`），
 * 按"下一个引号就结束"截断会得到半截 CSS，width/height 解析不出来，
 * shape 会被整块丢掉（页面还会被误判成纯文字页）。
 *
 * 这里改成扫描候选结束引号：只有当引号后面是「标签结束」或「另一个属性名=」时，
 * 才认为它才是 style 值的真正结尾。
 *
 * @param {string} attrs 属性串
 * @returns {string} style 属性值；没有该属性时返回空串
 */
function extractStyleAttribute(attrs) {
  const source = String(attrs ?? '')
  const found = source.match(/(?:^|\s)style\s*=\s*/i)
  if (!found) {
    return ''
  }
  const start = found.index + found[0].length
  const quote = source[start]
  if (quote !== '"' && quote !== "'") {
    const rest = source.slice(start)
    const end = rest.search(/\s/)
    return end === -1 ? rest : rest.slice(0, end)
  }
  for (let i = start + 1; i < source.length; i += 1) {
    if (source[i] !== quote) {
      continue
    }
    const rest = source.slice(i + 1)
    if (rest.trim() === '' || /^\s+[A-Za-z_:][-A-Za-z0-9_:.]*\s*=/.test(rest)) {
      return source.slice(start + 1, i)
    }
  }
  const next = source.indexOf(quote, start + 1)
  return next === -1 ? source.slice(start + 1) : source.slice(start + 1, next)
}

/**
 * 读取 style 里的数值型 CSS 属性（单位 pt）。
 *
 * 属性名必须落在真正的 CSS 属性边界上：出现在 style 开头或分号之后。
 * 否则 `left` 会命中 `margin-left:`、`top` 会命中 `margin-top:`，
 * 解析出的位置就是错的。
 *
 * @param {string} style style 属性值
 * @param {string} name 属性名
 * @returns {number|null}
 */
function cssPoints(style, name) {
  const matcher = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*(-?[\\d.]+)\\s*pt', 'i')
  const found = style.match(matcher)
  return found ? Number(found[1]) : null
}

/** 读取 style 里的颜色型 CSS 属性 */
function cssColor(style, name) {
  const matcher = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*(#[0-9A-Fa-f]{6})', 'i')
  const found = style.match(matcher)
  return found ? found[1] : null
}

/** 解析一页里的所有元素 */
function parsePage(page) {
  const shapes = []
  const background = (page.match(/class="slide"[^>]*background:(#[0-9A-Fa-f]{6})/) || [])[1] || '#FFFFFF'
  const re = /<div\b([^>]*data-path="[^"]+"[^>]*)>([\s\S]*?)(?=<div\b[^>]*data-path=|$)/g
  let match
  while ((match = re.exec(page)) !== null) {
    const [, attrs, inner] = match
    const style = extractStyleAttribute(attrs)
    const path = extractAttribute(attrs, 'data-path')
    const left = cssPoints(style, 'left')
    const top = cssPoints(style, 'top')
    const width = cssPoints(style, 'width')
    const height = cssPoints(style, 'height')
    if (left === null || top === null || width === null || height === null) continue

    const paras = [...inner.matchAll(/<div class="para"[^>]*>([\s\S]*?)<\/div>/g)]
      .map((m) => decodeEntities(m[1]))
      .filter((line) => line !== '')

    const sizes = [...inner.matchAll(/font-size:([\d.]+)pt/g)].map((m) => Number(m[1]))
    const lineHeights = [...inner.matchAll(/line-height:([\d.]+)/g)].map((m) => Number(m[1]))
    const fonts = [...inner.matchAll(/font-family\s*:\s*([^;]+)/gi)]
      .map((m) => normalizeFontFamily(m[1]))
      .filter((font) => font && !GENERIC_FONTS.has(font))
    const fill = cssColor(style, 'background')
    const isPicture = attrs.includes('class="picture"') || /<img\b/.test(inner)

    shapes.push({
      path,
      left,
      top,
      width,
      height,
      paras,
      fontSize: sizes.length ? Math.max(...sizes) : null,
      lineHeight: lineHeights.length ? Math.max(...lineHeights) : 1.4,
      fonts,
      hasFill: Boolean(fill),
      fill: fill ? fill.slice(1) : null,
      isPicture,
    })
  }
  return { shapes, background }
}

/** 把 AI 味命中项汇总成一行说明 */
function describeAiHits(hits) {
  const counts = new Map()
  for (const hit of hits) counts.set(hit.term, (counts.get(hit.term) ?? 0) + 1)
  const parts = [...counts.entries()].map(([term, count]) => (count > 1 ? `${term}×${count}` : term))
  return parts.length > 6 ? `${parts.slice(0, 6).join('、')} 等 ${parts.length} 种` : parts.join('、')
}

/**
 * 扫描一页文字的 AI 味。
 * @returns {{hits: Array<{term: string, path: string}>, colonTitle: boolean}}
 */
function scanAiText(textShapes, options) {
  const hits = []
  const allow = options.aiAllow ?? new Set()
  let exclamations = 0
  let colonTitle = false
  for (const shape of textShapes) {
    for (const para of shape.paras) {
      const lower = para.toLowerCase()
      for (const phrase of AI_PHRASES_ZH) {
        if (!allow.has(phrase) && para.includes(phrase)) hits.push({ term: phrase, path: shape.path })
      }
      for (const phrase of AI_PHRASES_EN) {
        if (!allow.has(phrase) && lower.includes(phrase)) hits.push({ term: phrase, path: shape.path })
      }
      for (const matcher of AI_PLACEHOLDERS) {
        const found = para.match(matcher)
        if (found) hits.push({ term: `占位文本「${found[0]}」`, path: shape.path })
      }
      if (!options.allowEmoji) {
        for (const match of para.replace(/[©®™]/g, '').matchAll(EMOJI)) {
          hits.push({ term: `emoji ${match[0]}`, path: shape.path })
        }
      }
      exclamations += (para.match(/[!！]/g) || []).length
      if (isTitleLike(shape)) {
        if (/[?？]\s*$/.test(para)) hits.push({ term: '疑问式标题', path: shape.path })
        if (/：|:\s/.test(para)) colonTitle = true
      }
    }
  }
  if (exclamations >= 2) hits.push({ term: `感叹号 ×${exclamations}`, path: '' })
  return { hits, colonTitle }
}

/* ------------------------------------------------------------------ *
 * 检查
 * ------------------------------------------------------------------ */
function validateSlide(shapes, options) {
  const problems = []
  const textShapes = shapes.filter((s) => s.paras.length > 0)
  // 页面框架（页眉标题 / 页码 / 页脚）不计入内容行数
  const contentShapes = textShapes.filter((s) => s.top >= FRAME_TOP && s.top < FRAME_BOTTOM)
  const lineCount = contentShapes.reduce((sum, s) => sum + s.paras.length, 0)
  const decorative = shapes.filter((s) => s.paras.length === 0)

  // 1) 文本重叠
  for (let i = 0; i < textShapes.length; i += 1) {
    for (let j = i + 1; j < textShapes.length; j += 1) {
      const a = textShapes[i]
      const b = textShapes[j]
      const overlapW = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
      const overlapH = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
      if (overlapW <= 0 || overlapH <= 0) continue
      const area = overlapW * overlapH
      const minArea = Math.min(a.width * a.height, b.width * b.height)
      if (minArea > 0 && area / minArea > 0.1) {
        problems.push({
          type: '重叠',
          detail: `${a.path} × ${b.path}（交集 ${Math.round(area)}pt²，阈值 ${Math.round(minArea * 0.1)}pt²）`,
        })
      }
    }
  }

  // 2) 文本溢出：按换行估算需要的块高
  //    块高要按 shape 的**所有段落累加**——逐段比对时多段落文本永远不溢出，
  //    所以这里先把整个 shape 的行数与高度算出来，再与 shape 高度比对一次。
  for (const shape of textShapes) {
    const size = shape.fontSize || 12
    let neededHeight = 0
    let totalLines = 0
    for (const line of shape.paras) {
      const textWidth = estimateWidth(line, size)
      const tokenWidth = longestUnbreakable(line, size)
      if (tokenWidth > shape.width + 1) {
        problems.push({
          type: '溢出',
          detail: `${shape.path}「${line.slice(0, 18)}」存在放不下的不可断片段（${Math.round(tokenWidth)}pt > ${Math.round(shape.width)}pt）`,
        })
        continue
      }
      const lines = Math.max(1, Math.ceil(textWidth / Math.max(shape.width, 1)))
      totalLines += lines
      neededHeight += lines * size * shape.lineHeight
    }
    if (neededHeight > shape.height + 1) {
      problems.push({
        type: '溢出',
        detail: `${shape.path} 共 ${totalLines} 行 ≈ ${Math.round(neededHeight)}pt > 高 ${Math.round(shape.height)}pt`,
      })
    }
  }

  // 3) 文字块过长
  for (const shape of textShapes) {
    if (shape.paras.length > 3) {
      problems.push({
        type: '文字块过长',
        detail: `${shape.path} 共 ${shape.paras.length} 段（上限 3）`,
      })
    }
  }

  // 4) 文字过密
  if (lineCount > options.maxLines) {
    problems.push({
      type: '文字过密',
      detail: `本页 ${lineCount} 行内容（上限 ${options.maxLines}）——把能画成图的信息改成图`,
    })
  }

  // 5) 纯文字页
  if (decorative.length === 0) {
    problems.push({
      type: '纯文字页',
      detail: '整页没有任何纯装饰形状（色块/图表/配图/大数字块）',
    })
  }

  // 6) 越出页边距（只查内容区：页眉条 0~60、页脚条 505~540 是通栏设计，不计入）
  const margin = options.margin
  for (const shape of shapes) {
    if (shape.top < 60 || shape.top + shape.height > 505) continue
    if (shape.left < margin - 1 || shape.left + shape.width > 960 - margin + 1) {
      problems.push({
        type: '越界',
        detail: `${shape.path} 横向 ${Math.round(shape.left)}~${Math.round(shape.left + shape.width)}pt 超出 ${margin}pt 页边距`,
      })
    }
  }

  // 7) 底部留白过大（深色页是刻意留白的章节页/封面页，不检查）
  const pageBackground = options.background ?? '#FFFFFF'
  const isLightPage = luminance(pageBackground) >= 120
  const body = shapes.filter((s) => s.top >= FRAME_TOP && s.top + s.height <= 505)
  if (body.length && isLightPage) {
    const bottom = Math.max(...body.map((s) => s.top + s.height))
    if (505 - bottom > options.minGap) {
      problems.push({
        type: '版面偏上',
        detail: `内容底边 ${Math.round(bottom)}pt，距页脚 ${Math.round(505 - bottom)}pt（上限 ${options.minGap}pt）`,
      })
    }
  }

  // 8) 字号过小
  for (const shape of textShapes) {
    if (shape.fontSize && shape.fontSize < options.minFont) {
      problems.push({
        type: '字号过小',
        detail: `${shape.path} 字号 ${shape.fontSize}pt（下限 ${options.minFont}pt）`,
      })
    }
  }

  // 9) 文字占比过高（分母用标准内容区，跨页可比）
  const textArea = contentShapes.reduce((sum, s) => sum + s.width * s.height, 0)
  const ratio = textArea / CONTENT_AREA
  if (ratio > options.textAreaRatio) {
    problems.push({
      type: '文字占比过高',
      detail: `文本形状面积占内容区 ${Math.round(ratio * 100)}%（上限 ${Math.round(options.textAreaRatio * 100)}%）`,
    })
  }

  // 10) 页面过重：浅底正文页的深色填充面积过大
  //     （深底页——封面/章节页/结束页——是刻意的重色，不计入本项）
  const darkArea = shapes
    .filter((s) => s.fill && luminance(s.fill) < 120)
    .reduce((sum, s) => sum + s.width * s.height, 0)
  const darkRatio = darkArea / SLIDE_AREA
  if (isLightPage && darkRatio > options.maxDarkRatio) {
    problems.push({
      type: '页面过重',
      detail: `深色块占版面 ${Math.round(darkRatio * 100)}%（上限 ${Math.round(options.maxDarkRatio * 100)}%）——深色留给章节页/重点页，正文页别整片压深`,
    })
  }

  // 13) AI 味文案：套话词 / 占位文本 / emoji / 感叹号堆叠 / 疑问式标题
  const { hits: aiHits, colonTitle } = scanAiText(textShapes, options)
  if (aiHits.length > options.maxAiHits) {
    problems.push({
      type: 'AI味文案',
      detail: `命中 ${aiHits.length} 处（上限 ${options.maxAiHits}）：${describeAiHits(aiHits)}——换成具体名词、数字或可验证事实`,
    })
  }

  // 14) 彩虹卡片：同尺寸卡片组跨多个色相 = 拼凑感
  const rainbowSpread = detectRainbowCards(shapes)
  if (rainbowSpread !== null) {
    problems.push({
      type: '彩虹卡片',
      detail: `同组卡片最大色相跨度 ${rainbowSpread}°（≥90° 判为拼凑色）——同章卡片只用同一色相的明度变体`,
    })
  }

  // 字体家族（deck 级汇总）
  const fonts = [...new Set(shapes.flatMap((s) => s.fonts))]

  // 通栏色带（页眉/页脚）颜色，用于节奏检查
  const bands = shapes
    .filter((s) => s.fill && s.width >= 950 && (s.top < 60 || s.top + s.height > 505))
    .map((s) => s.fill.toUpperCase())

  return {
    problems,
    lineCount,
    decorative: decorative.length,
    ratio,
    darkRatio,
    bands,
    background: pageBackground,
    aiHits,
    colonTitle,
    fonts,
    signature: layoutSignature(shapes),
    threeCards: detectThreeCards(shapes),
    ...summarize(body, contentShapes),
  }
}

function summarize(body, textShapes) {
  const sizes = textShapes.map((s) => s.fontSize).filter(Boolean)
  return {
    elements: body.length,
    minFont: sizes.length ? Math.min(...sizes) : null,
    bottom: body.length ? Math.max(...body.map((s) => s.top + s.height)) : null,
  }
}

/* ------------------------------------------------------------------ *
 * 主流程
 * ------------------------------------------------------------------ */

/** 解析 --cwd（缺省为当前目录）；只写了 --cwd 没给值时也退回当前目录 */
function resolveCwd(value) {
  if (value === undefined || value === null || value === true) {
    return process.cwd()
  }
  return resolve(String(value))
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = resolveCwd(args.cwd)
  const htmlPath = resolve(cwd, String(args.html ?? 'ae/pptx/deck.html'))
  let html
  try {
    html = readFileSync(htmlPath, 'utf8')
  } catch (error) {
    process.stderr.write('读取 HTML 失败：' + error.message + '\n')
    process.stderr.write('请先执行：officecli view <file> html -o ' + htmlPath + '\n')
    process.exitCode = 1
    return
  }

  const pages = html.split(/<div class="slide-container"/i).slice(1)
  if (pages.length === 0) {
    process.stderr.write('HTML 里没有识别到幻灯片容器（需要 officecli view <file> html 的输出）\n')
    process.exitCode = 1
    return
  }

  const aiAllow = new Set(
    (typeof args.aiAllow === 'string' ? args.aiAllow : '')
      .split(',')
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  )
  const options = { ...args, aiAllow, allowEmoji: args.allowEmoji === true }

  const results = pages.map((page, index) => {
    const { shapes, background } = parsePage(page)
    const result = validateSlide(shapes, { ...options, background })
    return { page: index + 1, ...result }
  })

  // 11) 节奏单调：连续多页使用同一条通栏色带
  const rhythmProblems = []
  let runStart = 0
  for (let i = 1; i <= results.length; i += 1) {
    const current = i < results.length ? results[i].bands[0] : null
    const previous = results[runStart].bands[0]
    if (i === results.length || current !== previous) {
      const length = i - runStart
      if (length > args.maxSameBand && previous) {
        rhythmProblems.push({
          page: runStart + 1,
          type: '节奏单调',
          detail: `第 ${runStart + 1}~${i} 页连续 ${length} 页使用同一条色带 #${previous}——每页都"黑底白字"会翻页疲劳，建议浅色页眉或交替深浅页`,
        })
      }
      runStart = i
    }
  }
  for (const item of rhythmProblems) {
    results[item.page - 1].problems.push({ type: item.type, detail: item.detail })
  }

  // 12) 深色页过多：深色是节奏点，不是背景
  const darkPages = results.filter((r) => luminance(r.background) < 120)
  const darkPageRatio = results.length > 0 ? darkPages.length / results.length : 0
  if (darkPageRatio > args.maxDarkPageRatio) {
    const first = darkPages[0]?.page ?? 1
    results[first - 1].problems.push({
      type: '深色页过多',
      detail: `深色页 ${darkPages.length}/${results.length}（${Math.round(darkPageRatio * 100)}%，上限 ${Math.round(args.maxDarkPageRatio * 100)}%）——深色是节奏点，正文页用浅色`,
    })
  }

  // 13) 标题套式：「X：Y」式标题连用（全文上限 1 页）
  const colonPages = results.filter((r) => r.colonTitle).map((r) => r.page)
  if (colonPages.length > 1) {
    results[colonPages[1] - 1].problems.push({
      type: '标题套式',
      detail: `第 ${colonPages.join('、')} 页共 ${colonPages.length} 页使用「X：Y」式标题（上限 1 页）`,
    })
  }

  // 14) 版式雷同：连续多页同一骨架
  let layoutRunStart = 0
  for (let i = 1; i <= results.length; i += 1) {
    const previous = results[layoutRunStart].signature
    const current = i < results.length ? results[i].signature : null
    if (i === results.length || current !== previous || current === null) {
      const length = i - layoutRunStart
      if (previous && length > args.maxSameLayout) {
        results[layoutRunStart].problems.push({
          type: '版式雷同',
          detail: `第 ${layoutRunStart + 1}~${i} 页连续 ${length} 页使用同一版式骨架（上限 ${args.maxSameLayout} 页）——卡片网格、图表、对比、树状图轮换`,
        })
      }
      layoutRunStart = i
    }
  }

  // 15) 三卡套式：三张等宽卡片是 AI 的默认布局
  const threeCardPages = results.filter((r) => r.threeCards).map((r) => r.page)
  const threeCardRatio = results.length ? threeCardPages.length / results.length : 0
  if (threeCardPages.length >= 3 && threeCardRatio > args.maxThreeCardRatio) {
    results[0].problems.push({
      type: '三卡套式',
      detail: `三张等宽卡片出现在 ${threeCardPages.length}/${results.length} 页（${Math.round(threeCardRatio * 100)}%，上限 ${Math.round(args.maxThreeCardRatio * 100)}%）——换成图表/对比/流程/非对称网格`,
    })
  }

  // 16) 字体过多：标题/正文/等宽各一种即可
  const fonts = [...new Set(results.flatMap((r) => r.fonts))]
  if (fonts.length > args.maxFonts) {
    results[0].problems.push({
      type: '字体过多',
      detail: `全文 ${fonts.length} 种字体（上限 ${args.maxFonts}）：${fonts.slice(0, 8).join('、')}`,
    })
  }

  const allProblems = results.flatMap((r) => r.problems.map((p) => ({ page: r.page, ...p })))

  if (args.json) {
    process.stdout.write(JSON.stringify({
      file: htmlPath,
      pages: results.map((r) => ({
        page: r.page,
        lines: r.lineCount,
        decorative: r.decorative,
        minFont: r.minFont,
        textAreaRatio: Number(r.ratio.toFixed(3)),
        darkAreaRatio: Number(r.darkRatio.toFixed(3)),
        background: r.background,
        bands: r.bands,
        bottom: r.bottom,
        aiHits: r.aiHits.length,
        fonts: r.fonts,
        threeCards: r.threeCards,
        problems: r.problems,
      })),
      problemCount: allProblems.length,
    }, null, 2) + '\n')
  } else {
    process.stdout.write('页 | 内容行 | 装饰形状 | 最小字号 | 文字占比 | 深色占比 | 底色     | 内容底边 | 结论\n')
    process.stdout.write('---+--------+----------+----------+----------+----------+-----------+----------+------\n')
    for (const r of results) {
      const verdict = r.problems.length === 0 ? 'OK' : `${r.problems.length} 项待修`
      process.stdout.write(
        `${String(r.page).padStart(2)} | ${String(r.lineCount).padStart(6)} | ${String(r.decorative).padStart(8)} | ` +
        `${String(r.minFont ?? '-').padStart(8)}pt | ${String(Math.round(r.ratio * 100)).padStart(7)}% | ` +
        `${String(Math.round(r.darkRatio * 100)).padStart(7)}% | ${r.background.padEnd(9)} | ` +
        `${String(r.bottom === null ? '-' : Math.round(r.bottom)).padStart(8)}pt | ${verdict}\n`,
      )
    }
    process.stdout.write('\n')
    if (allProblems.length === 0) {
      process.stdout.write('✅ 视觉验证通过：无重叠、无溢出、无纯文字页、无 AI 味文案、版面无越界\n')
    } else {
      process.stdout.write(`❌ 发现 ${allProblems.length} 个问题：\n`)
      for (const p of allProblems) {
        process.stdout.write(`  - 第 ${p.page} 页 [${p.type}] ${p.detail}\n`)
      }
    }
  }

  // 报告落盘，便于回看与留痕
  try {
    const skillName = resolveOwningSkillName(SCRIPT_URL)
    if (skillName) {
      const dir = skillTempDir(skillName, cwd)
      mkdirSync(dir, { recursive: true })
      const report = [
        '文件: ' + htmlPath,
        '页数: ' + results.length,
        '问题数: ' + allProblems.length,
        '',
        ...results.map((r) =>
          `第 ${String(r.page).padStart(2)} 页：内容 ${r.lineCount} 行 | 装饰形状 ${r.decorative} | 最小字号 ${r.minFont ?? '-'}pt | 文字占比 ${Math.round(r.ratio * 100)}% | 底边 ${r.bottom === null ? '-' : Math.round(r.bottom)}pt`),
        '',
        ...allProblems.map((p) => `第 ${p.page} 页 [${p.type}] ${p.detail}`),
      ].join('\n')
      writeFileSync(join(dir, 'deck-validation.txt'), report, 'utf8')
    }
  } catch {
    // 报告落盘失败不影响主流程
  }

  process.exitCode = allProblems.length > 0 ? 1 : 0
}

main()
