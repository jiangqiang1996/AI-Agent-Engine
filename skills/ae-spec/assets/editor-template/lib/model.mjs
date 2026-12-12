/**
 * 规格数据模型（零依赖）：目录加载、原型页面、批注、自检、纯渲染。
 *
 * 模型分三条互不重叠的线：
 *   - 文档：sections（章节），正文一章一份 Markdown（见 docs.mjs）。
 *   - 原型：prototype.pages（多页面）→ elements，页面之间用 element.link 建立跳转，
 *     目标页自身的 present 决定换页 / 弹窗 / 抽屉。
 *   - 批注：annotations，只用一个 targetId 锚定（id 空间全局唯一）；作用域与所属页面全部派生。
 *
 * 图表与组件由目录模块提供（编辑器内置目录 + 本期工作区 catalog/），同名 id 由本期覆盖。
 */

import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { collectMarkdownImages, mapMarkdownImages } from '../src/markdown.js'
import { detectVisualTerms } from '../src/document.js'
import { PAGE_BACKGROUNDS, PAGE_PRESENTATIONS, PAGE_PRESETS, LINK_TRANSITIONS, isSafePageBackground, normalizePresent, pageBackground, pageTheme } from '../src/constants.js'
import { applyTextStyles, escapeHtml, textStyleCss } from '../src/render.js'
import { matchPageName, normalizeLabel, normalizePageName, wireControls } from '../src/interaction.js'
import { sectionDocFile } from './docs.mjs'
import { BUILTIN_CATALOG_DIR } from './locate.mjs'
import { isInside, isInsideReal, makeId } from './paths.mjs'

/** 元素交互类型：跳页 / 返回 / 关闭弹层 */
export const LINK_TYPES = ['page', 'back', 'close']

/** 页面底色、分辨率、呈现方式、主题与文字样式以编辑器模板为单一真源，这里只透传 */
export {
  PAGE_BACKGROUNDS,
  PAGE_PRESENTATIONS,
  PAGE_PRESETS,
  LINK_TRANSITIONS,
  normalizePresent,
  pageBackground,
  pageTheme,
  applyTextStyles,
  textStyleCss,
  matchPageName,
  normalizeLabel,
  wireControls,
}

/** 页面是否为叠加呈现（弹窗 / 抽屉） */
export function isStackedPage(page) {
  return normalizePresent(page && page.present) !== 'page'
}

/** 默认页面尺寸 */
export const DEFAULT_PAGE_SIZE = { width: PAGE_PRESETS.desktop.width, height: PAGE_PRESETS.desktop.height }

/* ------------------------------------------------------------------ *
 * 目录（catalog）加载
 * ------------------------------------------------------------------ */

const CATALOG_FILE_PATTERN = /^[A-Za-z0-9._-]+\.js$/

/** propSchema 支持的类型（与 references/catalog.md 的表格一致） */
export const PROP_SCHEMA_TYPES = ['text', 'number', 'color', 'select', 'boolean', 'json', 'list', 'object', 'tree', 'page']

/** 目录文件名是否安全（禁止目录穿越） */
export function isSafeCatalogFile(name) {
  return typeof name === 'string'
    && CATALOG_FILE_PATTERN.test(name)
    && name !== '.'
    && name !== '..'
    && !name.includes('/')
    && !name.includes('\\')
}

/**
 * 校验一个目录定义是否合法。
 * @returns {string|null} 错误信息；合法返回 null
 */
export function validateCatalogDef(def) {
  if (!def || typeof def !== 'object' || Array.isArray(def)) return '定义必须是对象'
  if (typeof def.id !== 'string' || !def.id.trim()) return '缺少字符串 id'
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(def.id)) return `id 必须是小写 kebab-case：${def.id}`
  if (def.id.length > 64) return `id 不能超过 64 字符：${def.id}`
  if (def.kind !== 'chart' && def.kind !== 'component') return `kind 必须是 chart 或 component，实际 ${def.kind}`
  if (typeof def.name !== 'string' || !def.name.trim()) return '缺少字符串 name'
  if (typeof def.render !== 'function') return '缺少 render 函数'
  if (def.render.constructor && def.render.constructor.name === 'AsyncFunction') return 'render 必须是同步函数（构建期不会 await）'
  if (def.interactive != null && typeof def.interactive !== 'function') return 'interactive 必须是函数'
  if (typeof def.interactive === 'function' && def.interactive.constructor && def.interactive.constructor.name === 'AsyncFunction') {
    return 'interactive 必须是同步函数（导出时不会 await）'
  }
  if (def.group != null && typeof def.group !== 'string') return 'group 必须是字符串'
  if (def.parts != null && (typeof def.parts !== 'object' || Array.isArray(def.parts) || Object.values(def.parts).some((id) => typeof id !== 'string'))) {
    return 'parts 必须是「命名空间 → 目录 id」的对象'
  }
  if (def.propSchema != null) {
    if (!Array.isArray(def.propSchema)) return 'propSchema 必须是数组'
    const keys = new Set()
    for (const field of def.propSchema) {
      if (!field || typeof field !== 'object' || Array.isArray(field) || typeof field.key !== 'string' || !field.key.trim()) {
        return 'propSchema 每项必须有字符串 key'
      }
      if (keys.has(field.key)) return `propSchema.${field.key} 重复声明`
      keys.add(field.key)
      if (field.type != null && !PROP_SCHEMA_TYPES.includes(field.type)) {
        return `propSchema.${field.key} 的类型不支持：${field.type}`
      }
      if (field.type === 'select') {
        if (!Array.isArray(field.options) || !field.options.length) {
          return `propSchema.${field.key} 是 select，需要非空 options 数组`
        }
        if (field.options.some((option) => typeof option !== 'string')) {
          return `propSchema.${field.key} 的 options 必须是字符串`
        }
      }
      // 结构化类型必须有可编辑的子结构，否则属性面板会渲染成空壳
      if (field.type === 'list' && (!field.item || typeof field.item !== 'object' || Array.isArray(field.item))) {
        return `propSchema.${field.key} 是 list，需要 item 字段描述`
      }
      if (field.type === 'object' && !Array.isArray(field.fields)) {
        return `propSchema.${field.key} 是 object，需要 fields 数组`
      }
      if (field.type === 'tree' && !Array.isArray(field.nodeFields)) {
        return `propSchema.${field.key} 是 tree，需要 nodeFields 数组`
      }
      const value = String(field.key)
        .split('.')
        .reduce((current, part) => (current == null ? undefined : current[part]), def.defaultProps)
      if (value === undefined) return `propSchema.${field.key} 在 defaultProps 里没有值`
      if (field.type === 'select' && !field.options.includes(value)) {
        return `propSchema.${field.key} 的默认值不在 options 里：${JSON.stringify(value)}`
      }
      if ((field.type === 'list' || field.type === 'tree') && !Array.isArray(value)) {
        return `propSchema.${field.key} 是 ${field.type}，默认值必须是数组`
      }
      if (field.type === 'object' && (!value || typeof value !== 'object' || Array.isArray(value))) {
        return `propSchema.${field.key} 是 object，默认值必须是对象`
      }
    }
  }
  if (def.defaultProps != null && (typeof def.defaultProps !== 'object' || Array.isArray(def.defaultProps))) return 'defaultProps 必须是对象'
  if (def.size != null) {
    const w = Number(def.size && def.size.w)
    const h = Number(def.size && def.size.h)
    if (!(Number.isFinite(w) && w > 0) || !(Number.isFinite(h) && h > 0)) return 'size 必须是正的 { w, h }'
  }
  if (def.itemLayout != null && def.itemLayout !== 'row' && def.itemLayout !== 'column') {
    return `itemLayout 必须是 row 或 column，实际 ${def.itemLayout}`
  }
  // 元数据会经 JSON 传给浏览器并落进 spec.json：循环引用 / BigInt 必须在加载时拦下
  for (const [field, value] of [['defaultProps', def.defaultProps], ['propSchema', def.propSchema], ['size', def.size]]) {
    if (value == null) continue
    try {
      JSON.stringify(value)
    } catch {
      return `${field} 必须可 JSON 序列化`
    }
  }
  return null
}

function catalogMeta(def) {
  const rawSize = def.size && typeof def.size === 'object' ? def.size : {}
  const fallback = def.kind === 'chart' ? { w: 440, h: 260 } : { w: 200, h: 60 }
  const sizeOf = (value, key) => {
    const number = Number(value)
    return Number.isFinite(number) && number > 0 ? number : fallback[key]
  }
  return {
    id: def.id,
    kind: def.kind,
    group: def.group || (def.kind === 'chart' ? '图表' : '组件'),
    name: def.name,
    // 只保留 w/h 两个数值：size 上挂的其它字段（甚至循环引用）不会流进 API / 落盘
    size: { w: sizeOf(rawSize.w, 'w'), h: sizeOf(rawSize.h, 'h') },
    defaultProps: def.defaultProps ? JSON.parse(JSON.stringify(def.defaultProps)) : {},
    propSchema: Array.isArray(def.propSchema) ? JSON.parse(JSON.stringify(def.propSchema)) : [],
    // 组合模板：命名空间 → 子条目 id（复杂组件由基础条目组合而成，不手绘一份仿制品）
    parts: def.parts && typeof def.parts === 'object' && !Array.isArray(def.parts) ? { ...def.parts } : {},
    // 条目内 items 的排列方向：自动铺热区时按它决定横排还是竖排
    itemLayout: def.itemLayout === 'column' ? 'column' : 'row',
  }
}

/** 列出目录下的模块文件（按名排序，跳过 `_` 前缀、`.` 前缀与目录） */
export function listCatalogFiles(dir) {
  if (!dir || !existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isSafeCatalogFile(entry.name) && !entry.name.startsWith('_') && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort()
}

/**
 * 导入目录模块，并在文件变更后自动失效 ESM 缓存。
 * Node 的 ESM 缓存按 URL 生效；附加 mtime + 大小后文件一变就会重新求值。
 */
async function importCatalogModule(fullPath, cacheKey) {
  const url = pathToFileURL(fullPath).href
  const version = String(cacheKey == null ? '' : cacheKey).replace(/[^A-Za-z0-9._-]/g, '-') || '0'
  return await import(`${url}?v=${version}`)
}

/**
 * 加载内置 + 本期目录定义；后加载的本期层覆盖同名 id。
 * @returns {Promise<{entries:Map<string,object>,list:object[],errors:{layer:string,file:string,error:string}[]}>}
 */
export async function loadCatalog(options = {}) {
  const entries = new Map()
  const errors = []
  const layers = [
    ['builtin', options.builtinDir || BUILTIN_CATALOG_DIR],
    ['project', options.projectDir],
  ]

  for (const [layer, dir] of layers) {
    let files = []
    try {
      files = listCatalogFiles(dir)
    } catch (error) {
      errors.push({ layer, file: '', error: `目录读取失败：${error.message}` })
      continue
    }
    for (const file of files) {
      const full = join(dir, file)
      let cacheKey = 0
      try {
        const info = statSync(full)
        if (!info.isFile()) continue
        // mtime + 大小：同一毫秒内改写但内容变长时也能失效 ESM 缓存
        cacheKey = `${Math.round(info.mtimeMs)}-${info.size}`
      } catch {
        continue
      }
      let mod
      try {
        mod = await importCatalogModule(full, cacheKey)
      } catch (error) {
        const hint = /Unexpected token 'export'|Cannot use import statement|Unexpected token 'import'/.test(error.message)
          ? '（catalog/ 需按 ESM 解析：确认目录内有 package.json 且 type 为 module，运行 editor / component 命令会自动补齐）'
          : ''
        errors.push({ layer, file, error: `模块导入失败：${error.message}${hint}` })
        continue
      }
      const defs = Array.isArray(mod.default) ? mod.default : [mod.default]
      for (const def of defs) {
        let problem
        try {
          problem = validateCatalogDef(def)
        } catch (error) {
          problem = `定义校验失败：${error.message}`
        }
        if (problem) {
          errors.push({ layer, file, error: `${problem}（id=${def && def.id}）` })
          continue
        }
        let meta
        try {
          meta = catalogMeta(def)
        } catch (error) {
          errors.push({ layer, file, error: `元数据无法序列化：${error.message}（id=${def.id}）` })
          continue
        }
        const existing = entries.get(def.id)
        // 同一文件内后者覆盖前者是允许的（基础定义 + 变体）；不同文件同层撞 id 视为错误
        if (existing && existing.layer === layer && existing.file !== file) {
          errors.push({ layer, file, error: `目录 id 重复：${def.id}（已由 ${existing.file} 定义）` })
          continue
        }
        entries.set(def.id, {
          ...meta,
          layer,
          file,
          render: def.render,
          // 可选：导出开发工程时优先用它渲染真实控件（原生 input / select / textarea…）
          interactive: typeof def.interactive === 'function' ? def.interactive : null,
        })
      }
    }
  }

  // parts 是组合模板的子条目声明：指向不存在的 id 时组合会静默缺一块，必须报出来
  for (const entry of entries.values()) {
    for (const [namespace, partId] of Object.entries(entry.parts || {})) {
      if (entries.has(partId)) continue
      errors.push({
        layer: entry.layer,
        file: entry.file,
        error: `parts.${namespace} 指向不存在的目录条目：${partId}（id=${entry.id}）`,
      })
    }
  }

  // parts 成环会让 compose() 在渲染时无限递归：加载阶段就拦下
  const partState = new Map()
  const findPartCycle = (id, trail) => {
    const state = partState.get(id)
    if (state === 'done') return null
    if (state === 'visiting') return `parts 循环引用：${[...trail, id].join(' → ')}`
    partState.set(id, 'visiting')
    const entry = entries.get(id)
    for (const partId of Object.values((entry && entry.parts) || {})) {
      if (!entries.has(partId)) continue
      const problem = findPartCycle(partId, [...trail, id])
      if (problem) return problem
    }
    partState.set(id, 'done')
    return null
  }
  for (const id of entries.keys()) {
    const problem = findPartCycle(id, [])
    if (!problem) continue
    const entry = entries.get(id)
    errors.push({ layer: entry.layer, file: entry.file, error: `${problem}（id=${id}）` })
    break
  }

  return { entries, list: [...entries.values()], errors }
}

/* ------------------------------------------------------------------ *
 * 原型页面与元素
 * ------------------------------------------------------------------ */

/** 规范化一条元素跳转链接；非法返回 null */
export function normalizeLink(link) {
  if (!link || typeof link !== 'object') return null
  if (!LINK_TYPES.includes(link.type)) return null
  if (link.type === 'page') {
    if (typeof link.pageId !== 'string' || !link.pageId.trim()) return null
    const normalized = { type: 'page', pageId: link.pageId.trim() }
    // 转场动画是可选交互细节：只接受登记过的取值，非法值直接丢弃
    if (link.transition && Object.prototype.hasOwnProperty.call(LINK_TRANSITIONS, link.transition)) {
      normalized.transition = link.transition
    }
    return normalized
  }
  return { type: link.type }
}

/** 元素跳转的紧凑表示（用于导出与编辑器 data-link 属性） */
export function elementLinkValue(element) {
  const link = normalizeLink(element && element.link)
  if (!link) return ''
  return link.type === 'page' ? `page:${link.pageId}` : link.type
}

/** 原型页面列表（只含对象条目：畸形条目由 checkConsistency 报错，其它渲染路径不崩） */
export function prototypePages(spec) {
  const pages = spec && spec.prototype && spec.prototype.pages
  return Array.isArray(pages) ? pages.filter((page) => page && typeof page === 'object' && !Array.isArray(page)) : []
}

export function findPage(spec, pageId) {
  return prototypePages(spec).find((page) => page.id === pageId) || null
}

/** 用目录定义创建一个原型元素 */
export function makeCatalogElement(def, options = {}) {
  const size = (def && def.size) || { w: 200, h: 60 }
  const defaults = def && def.defaultProps ? JSON.parse(JSON.stringify(def.defaultProps)) : {}
  const provided = options.props && typeof options.props === 'object' ? options.props : {}
  const element = {
    id: options.id || makeId('el'),
    kind: 'catalog',
    catalogId: def.id,
    x: options.x ?? 120,
    y: options.y ?? 120,
    w: options.w ?? size.w,
    h: options.h ?? size.h,
    props: { ...defaults, ...JSON.parse(JSON.stringify(provided)) },
  }
  const link = normalizeLink(options.link)
  if (link) element.link = link
  if (Array.isArray(options.hotspots) && options.hotspots.length) element.hotspots = JSON.parse(JSON.stringify(options.hotspots))
  return element
}

/** 创建一个图片元素（src 一律是工作区内相对路径或 data URL） */
export function defaultImage(options = {}) {
  const element = {
    id: options.id || makeId('el'),
    kind: 'image',
    x: options.x ?? 120,
    y: options.y ?? 120,
    w: options.w ?? 260,
    h: options.h ?? 180,
    src: options.src || '',
    alt: options.alt || '图片说明',
    fit: options.fit || 'cover',
    style: { radius: 8 },
  }
  const link = normalizeLink(options.link)
  if (link) element.link = link
  return element
}

/** 创建一个原型页面 */
export function defaultPage(options = {}) {
  const preset = PAGE_PRESETS[options.preset] || null
  const size = preset || DEFAULT_PAGE_SIZE
  const present = normalizePresent(options.present)
  const theme = options.theme === 'dark' ? 'dark' : 'light'
  return {
    id: options.id || makeId('page'),
    name: options.name || '页面',
    width: options.width ?? size.width,
    height: options.height ?? size.height,
    theme,
    bg: typeof options.bg === 'string' && options.bg.trim() ? options.bg.trim() : theme,
    present,
    elements: Array.isArray(options.elements) ? options.elements : [],
  }
}

/* ------------------------------------------------------------------ *
 * 骨架
 * ------------------------------------------------------------------ */

export function makeSkeleton(now = new Date()) {
  const iso = now.toISOString()
  const sectionId = makeId('sec')
  const page = defaultPage({ name: '首页' })
  return {
    meta: { title: '未命名需求规格', version: '1.0.0', author: '', createdAt: iso, updatedAt: iso },
    sections: [{
      id: sectionId,
      title: '概述',
      pageIds: [page.id],
      markdown: '# 概述\n\n在这里描述需求背景与目标。',
    }],
    prototype: { startPageId: page.id, pages: [page] },
    annotations: [],
  }
}

/* ------------------------------------------------------------------ *
 * 章节 ↔ 原型页
 * ------------------------------------------------------------------ */

/** 章节关联的原型页 id（去空白、去重；没有就是独立需求描述，统一返回数组） */
export function sectionPageIds(section) {
  if (!section || !Array.isArray(section.pageIds)) return []
  const out = []
  for (const id of section.pageIds) {
    if (typeof id !== 'string') continue
    const value = id.trim()
    if (value && !out.includes(value)) out.push(value)
  }
  return out
}

/* ------------------------------------------------------------------ *
 * 批注：单一锚点 + 派生视图
 * ------------------------------------------------------------------ */

export function elementLabel(element) {
  if (!element) return 'element'
  if (element.name) return String(element.name)
  if (element.kind === 'image') return `图片 · ${element.alt || ''}`
  if (element.kind === 'catalog') return element.catalogId || 'catalog'
  return element.kind || 'element'
}

/** 收集全部可被批注锚定的目标：章节 / 页面 / 页面元素（id 全局唯一） */
export function collectTargets(spec) {
  const map = new Map()
  for (const section of Array.isArray(spec && spec.sections) ? spec.sections : []) {
    if (!section || !section.id) continue
    map.set(section.id, { id: section.id, kind: 'section', label: section.title || '未命名章节' })
  }
  for (const page of prototypePages(spec)) {
    if (!page || !page.id) continue
    map.set(page.id, { id: page.id, kind: 'page', label: `页面 · ${page.name || page.id}`, pageId: page.id })
    for (const element of Array.isArray(page.elements) ? page.elements : []) {
      if (!element || !element.id) continue
      map.set(element.id, { id: element.id, kind: 'element', label: elementLabel(element), pageId: page.id })
    }
  }
  return map
}

/** 批注默认字段（新建时的规范形态） */
export const ANNOTATION_DEFAULTS = {
  category: 'issue',
  severity: 'minor',
  status: 'open',
  author: '',
  text: '',
  replies: [],
}

/**
 * 把原始批注解析为视图对象：作用域、所在页面、锚点可读名、是否孤立全部**派生**。
 * scope 只有两种：`document`（锚章节）/ `prototype`（锚页面或元素）。
 */
export function resolveAnnotation(annotation, targets) {
  const raw = annotation && typeof annotation === 'object' && !Array.isArray(annotation) ? annotation : {}
  // replies 必须是独立数组：直接展开共享默认值会让所有批注引用同一个数组
  const base = {
    ...ANNOTATION_DEFAULTS,
    ...raw,
    replies: Array.isArray(raw.replies) ? raw.replies.map((reply) => ({ ...(reply || {}) })) : [],
  }
  const target = targets.get(base.targetId) || null
  const scope = target && target.kind === 'section' ? 'document' : 'prototype'
  return {
    ...base,
    scope,
    pageId: target ? target.pageId || '' : '',
    targetKind: target ? target.kind : 'unknown',
    targetLabel: target ? target.label : '',
  }
}

/**
 * 批注视图：补上派生的作用域 / 所属页面 / 锚点标签与计数。
 *
 * 锚点不存在属于坏引用，由 `checkConsistency` 报 `missing-annotation-target` 阻断构建；
 * 这里不另造「孤立批注」概念——编辑器删除锚点时会同步删除批注。
 */
export function buildAnnotations(spec) {
  const targets = collectTargets(spec)
  const list = Array.isArray(spec && spec.annotations) ? spec.annotations : []
  const items = []
  const counts = { total: list.length, byScope: {}, bySeverity: {}, byCategory: {}, byStatus: {} }
  const inc = (bucket, key) => {
    const name = key || 'unknown'
    bucket[name] = (bucket[name] || 0) + 1
  }
  for (const annotation of list) {
    if (!annotation || typeof annotation !== 'object' || Array.isArray(annotation)) continue
    const enriched = resolveAnnotation(annotation, targets)
    items.push(enriched)
    inc(counts.byScope, enriched.scope)
    inc(counts.bySeverity, enriched.severity)
    inc(counts.byCategory, enriched.category)
    inc(counts.byStatus, enriched.status)
  }
  counts.total = items.length
  return { items, counts }
}

/* ------------------------------------------------------------------ *
 * 检查：渲染自检 + 一致性
 * ------------------------------------------------------------------ */

/**
 * 渲染自检：目录元素可渲染且非空、无未知部件、图片有地址、元素与热区不越界、跳转目标存在、
 * 文字元素互不重叠（避免文字互相遮挡）。
 * @returns {{pages:number,elements:number,problems:Array<{pageId:string,elementId:string,kind:string,detail:string}>}}
 */
export function checkRender(spec, catalog) {
  let entries = catalog
  if (Array.isArray(entries)) entries = new Map(entries.map((item) => [item.id, item]))
  const problems = []
  const interactions = []
  const pages = prototypePages(spec)
  const pageIndex = pages.map((page) => ({ id: page.id, name: page.name || page.id }))
  const pageIds = new Set(pages.map((page) => page.id))
  let elements = 0
  for (const page of pages) {
    const pageW = Number(page.width) || 0
    const pageH = Number(page.height) || 0
    if (!(pageW > 0) || !(pageH > 0)) {
      problems.push({ pageId: page.id, elementId: '', kind: 'invalid-page-size', detail: `${page.width}×${page.height}` })
    }
    const boxes = []
    for (const el of Array.isArray(page.elements) ? page.elements : []) {
      if (!el || typeof el !== 'object' || Array.isArray(el)) {
        problems.push({ pageId: page.id, elementId: '', kind: 'invalid-element', detail: '元素条目必须是对象' })
        continue
      }
      // 隐藏元素不参与画布与导出，也不参与越界 / 重叠检查
      if (el.hidden) continue
      elements += 1
      let rendered = ''
      if (el.kind === 'catalog') {
        const def = entries && entries.get ? entries.get(el.catalogId) : null
        if (!def) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'unknown-catalog', detail: el.catalogId || '' })
        } else {
          try {
            const out = def.render(el.props || {}, {
              width: Number(el.w) || 100,
              height: Number(el.h) || 60,
              theme: pageTheme(page),
              bg: pageBackground(page),
              elementId: el.id,
            })
            rendered = String(out == null ? '' : out)
            if (!rendered.trim()) problems.push({ pageId: page.id, elementId: el.id, kind: 'empty-render', detail: el.catalogId })
          } catch (error) {
            problems.push({ pageId: page.id, elementId: el.id, kind: 'render-error', detail: `${el.catalogId}: ${error.message}` })
          }
        }
      } else if (el.kind === 'image') {
        if (!el.src) {
          rendered = el.alt || '图片占位'
          problems.push({ pageId: page.id, elementId: el.id, kind: 'image-empty', detail: el.alt || '' })
        }
      } else {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'unknown-kind', detail: String(el.kind || '') })
      }
      // 目录渲染结果是直接进导出页的 HTML：脚本与内联事件一律拦下（自定义组件也不例外）
      for (const reason of unsafeRenderReasons(rendered)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'unsafe-render', detail: reason })
      }
      // 控件接线：菜单 / 按钮 / 页签是否有可执行目标（页面名、热区、通用动作或本地切换）
      const wired = wireControls(rendered, pageIndex, {
        overlay: normalizePresent(page.present) !== 'page',
        hotspots: el.hotspots,
        elementLink: elementLinkValue(el),
      })
      rendered = wired.html
      for (const control of wired.controls) {
        if (control.invalid) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'control-dangling-target', detail: `${control.label || control.kind}：${control.invalid}` })
          continue
        }
        if (control.wired) continue
        interactions.push({
          pageId: page.id,
          elementId: el.id,
          kind: 'control-without-target',
          detail: `「${control.label || control.kind}」(${control.kind}) 没有跳转目标，点击只会提示`,
        })
      }
      const x = Number(el.x) || 0
      const y = Number(el.y) || 0
      const w = Number(el.w) || 0
      const h = Number(el.h) || 0
      if (!(w > 0) || !(h > 0)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'invalid-element-size', detail: `${el.w}×${el.h}` })
      }
      if (w > 0 && h > 0) {
        boxes.push({
          id: el.id,
          label: el.catalogId || el.kind || 'element',
          groupId: el.groupId || '',
          x, y, w, h,
          hasText: visibleText(rendered) !== '',
        })
      }
      if (el.link && !normalizeLink(el.link)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'invalid-link', detail: `跳转配置不完整：${JSON.stringify(el.link)}` })
      }
      if (el.link && el.link.type === 'page' && el.link.pageId && !pageIds.has(el.link.pageId)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'dangling-link', detail: `跳转目标页面不存在：${el.link.pageId}` })
      }
      for (const hs of Array.isArray(el.hotspots) ? el.hotspots : []) {
        if (!hs || typeof hs !== 'object' || Array.isArray(hs)) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'invalid-hotspot', detail: '热区条目必须是对象' })
          continue
        }
        const hx = Number(hs.x) || 0
        const hy = Number(hs.y) || 0
        const hw = Number(hs.w) || 0
        const hh = Number(hs.h) || 0
        if (!(hw > 0) || !(hh > 0)) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'invalid-hotspot-size', detail: `热区 ${hs.label || hs.id || ''} 尺寸 ${hw}×${hh}` })
        } else if (hx < -1 || hy < -1 || hx + hw > w + 1 || hy + hh > h + 1) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'hotspot-out-of-bounds', detail: `热区 ${hs.label || hs.id || ''} 超出元素 ${w}×${h}` })
        }
        if (hs.link && !normalizeLink(hs.link)) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'invalid-hotspot-link', detail: `热区 ${hs.label || hs.id || ''} 跳转配置不完整：${JSON.stringify(hs.link)}` })
        }
        if (hs.link && hs.link.type === 'page' && hs.link.pageId && !pageIds.has(hs.link.pageId)) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'hotspot-dangling-link', detail: `热区 ${hs.label || hs.id || ''} 跳转目标页面不存在：${hs.link.pageId}` })
        }
      }
      if (pageW && pageH && (x < -1 || y < -1 || x + w > pageW + 1 || y + h > pageH + 1)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'out-of-bounds', detail: `${x},${y} ${w}×${h} 超出 ${pageW}×${pageH}` })
      }
    }
    problems.push(...overlapProblems(page.id, boxes, pageW, pageH))
  }
  return { pages: pages.length, elements, problems, interactions }
}

/** 渲染结果里的可见文字（去标签与实体），用于判断元素是否承载文字 */
function visibleText(html) {
  return String(html == null ? '' : html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[#a-z0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 渲染结果里的脚本、内联事件与外部资源：只看标签属性，不误伤正文里出现的同名字样 */
function isExternalResource(value) {
  const text = String(value == null ? '' : value).trim()
  if (!text || text.startsWith('#')) return false
  if (/https?:\/\//i.test(text) || /^\/\//.test(text)) return true
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text)
  if (!scheme) return false
  if (scheme[1].toLowerCase() === 'data') return !/^data:image\//i.test(text)
  return true
}

function unsafeRenderReasons(html) {
  const reasons = []
  const tagRe = /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  const resourceRe = /(^|\s)((?:xlink:)?href|src|poster|srcset|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi
  const urlRe = /url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi
  for (const match of String(html == null ? '' : html).matchAll(tagRe)) {
    const tag = match[1].toLowerCase()
    const attrs = match[2]
    if (tag === 'script') reasons.push('渲染结果包含 <script>')
    if (tag === 'style') reasons.push('渲染结果包含 <style>，请改用行内样式')
    if (/\son[a-z]+\s*=/i.test(attrs)) reasons.push('渲染结果包含内联事件处理器')
    for (const attr of attrs.matchAll(resourceRe)) {
      const name = attr[2].toLowerCase()
      const value = attr[3] ?? attr[4] ?? attr[5] ?? ''
      // <a href> 是用户点击才跳转的链接，不是自动加载的资源
      if (tag === 'a' && name.endsWith('href')) continue
      if (isExternalResource(value)) reasons.push(`渲染结果引用了外部资源：${name}`)
    }
    for (const url of attrs.matchAll(urlRe)) {
      if (isExternalResource(url[2])) reasons.push('渲染结果引用了外部样式资源')
    }
  }
  return [...new Set(reasons)]
}

/** 整页框架（外壳 / 背景图）允许被内容元素叠放 */
function isPageFrame(box, pageW, pageH) {
  if (!pageW || !pageH) return false
  return box.w * box.h >= pageW * pageH * 0.8
}

/**
 * 同一页里两组文字元素互相遮挡即为布局缺陷：
 * - 无文字元素（背景、分割线、箭头、纯图形）只做底衬，不参与判定；
 * - 整页框架（后台外壳、整页背景图）允许被内容叠放；
 * - 同一 groupId 的元素视为有意叠放（徽标、角标等组合件）；
 * - 相交不足 4×4 视为贴边，不报。
 */
function overlapProblems(pageId, boxes, pageW, pageH) {
  const problems = []
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]
      const b = boxes[j]
      if (!a.hasText || !b.hasText) continue
      if (a.groupId && a.groupId === b.groupId) continue
      if (isPageFrame(a, pageW, pageH) || isPageFrame(b, pageW, pageH)) continue
      const iw = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const ih = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (iw < 4 || ih < 4) continue
      problems.push({
        pageId,
        elementId: a.id,
        kind: 'element-overlap',
        detail: `${a.id}(${a.label}) 与 ${b.id}(${b.label}) 重叠 ${Math.round(iw)}×${Math.round(ih)}，文字会互相遮挡`,
      })
    }
  }
  return problems
}

/**
 * 一致性检查。文档章节与原型页都可以独立存在，`pageIds` 只是可选的补充关系。
 *
 * 章节、页面、页面元素共用一套锚点 id 空间：缺 id 或重 id 都会让批注锚点产生歧义。
 *
 * 硬错误（阻断构建）：
 *   - `missing-id`       章节 / 页面 / 元素缺少 id
 *   - `duplicate-id`     同一个 id 出现在多个锚点上（含跨类型撞名）
 *   - `duplicate-section-file` 两个章节共用同一份正文文件
 *   - `missing-page`     章节 pageIds 指向不存在的页面
 *   - `missing-start-page` 原型起始页不存在
 *   - `missing-annotation-target` 批注锚点不存在
 *   - `invalid-annotation` 批注字段不合法（缺 id / id 重复 / 枚举值未知 / 回复结构非法）
 *   - `invalid-present`   页面呈现方式不是登记值
 *   - `invalid-spec`      sections / annotations / prototype.pages 的结构类型错误
 * 提醒（不阻断）：
 *   - `page-without-rule`  页面既没有可见的规则标注也没有元素批注
 *   - `duplicate-page-name` 两个页面在按名接线时归一化后同名
 *   - `doc-visual-overlap` 已关联原型的章节重复描述视觉细节
 */
export const ANNOTATION_CATEGORIES = ['issue', 'suggestion', 'confirm', 'todo']
export const ANNOTATION_SEVERITIES = ['blocker', 'major', 'minor']
export const ANNOTATION_STATUSES = ['open', 'resolved', 'wontfix']

export const HARD_CONSISTENCY = new Set([
  'missing-id',
  'duplicate-id',
  'duplicate-section-file',
  'missing-page',
  'missing-start-page',
  'missing-annotation-target',
  'invalid-annotation',
  'invalid-present',
  'invalid-spec',
  'invalid-page-bg',
])

/** 文档文件路径的比较键：统一分隔符、折叠 . / ..、忽略大小写 */
function docFileKey(file) {
  const parts = []
  for (const part of String(file == null ? '' : file).replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return parts.join('/').toLowerCase()
}

export function checkConsistency(spec) {
  const problems = []
  // 顶层结构类型错误会让后面的检查「看起来没问题」：必须先报出来
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    problems.push({ kind: 'invalid-spec', detail: '规格必须是 JSON 对象' })
  }
  for (const field of ['sections', 'annotations']) {
    if (spec && spec[field] != null && !Array.isArray(spec[field])) {
      problems.push({ kind: 'invalid-spec', detail: `${field} 必须是数组` })
    }
  }
  if (spec && spec.prototype != null) {
    if (typeof spec.prototype !== 'object' || Array.isArray(spec.prototype)) {
      problems.push({ kind: 'invalid-spec', detail: 'prototype 必须是对象' })
    } else if (spec.prototype.pages != null && !Array.isArray(spec.prototype.pages)) {
      problems.push({ kind: 'invalid-spec', detail: 'prototype.pages 必须是数组' })
    }
  }
  const sections = Array.isArray(spec && spec.sections) ? spec.sections : []
  const rawPages = spec && spec.prototype && Array.isArray(spec.prototype.pages) ? spec.prototype.pages : []
  const pages = prototypePages(spec)
  const annotations = Array.isArray(spec && spec.annotations) ? spec.annotations : []
  const pageIds = new Set()
  /** 锚点 id → 出现它的类型（章节 / 页面 / 元素） */
  const idOwners = new Map()

  const claimId = (id, kind) => {
    if (typeof id !== 'string' || !id.trim()) {
      problems.push({ kind: 'missing-id', detail: `${kind}缺少 id` })
      return
    }
    const owners = idOwners.get(id)
    if (owners) owners.push(kind)
    else idOwners.set(id, [kind])
  }

  const docFileOwners = new Map()
  for (const section of sections) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) {
      problems.push({ kind: 'missing-id', detail: '章节条目必须是对象' })
      continue
    }
    claimId(section.id, '章节')
    // 两个章节共用一个正文文件会让它们读到同一份内容，保存时又被拆成两份
    const file = sectionDocFile(section)
    const fileKey = docFileKey(file)
    const owner = docFileOwners.get(fileKey)
    if (owner) {
      problems.push({
        kind: 'duplicate-section-file',
        sectionId: section.id,
        detail: `章节「${section.title || section.id}」与「${owner.title || owner.id}」共用正文文件 ${file}`,
      })
    } else {
      docFileOwners.set(fileKey, section)
    }
    for (const id of sectionPageIds(section)) {
      if (!pages.some((page) => page && page.id === id)) {
        problems.push({
          kind: 'missing-page',
          sectionId: section.id,
          pageId: id,
          detail: `章节「${section.title || section.id}」关联了不存在的页面 ${id}`,
        })
      }
    }
  }

  for (const page of rawPages) {
    if (!page || typeof page !== 'object' || Array.isArray(page)) {
      problems.push({ kind: 'missing-id', detail: '页面条目必须是对象' })
    }
  }

  const pageNames = new Map()
  for (const page of pages) {
    claimId(page.id, '页面')
    if (page.id) pageIds.add(page.id)
    // present 是闭环枚举：写错会静默退化成整页，必须当作结构错误
    if (page.present != null && !PAGE_PRESENTATIONS.includes(page.present)) {
      problems.push({
        kind: 'invalid-present',
        pageId: page.id,
        detail: `页面「${page.name || page.id}」的 present 非法：${page.present}（可用 ${PAGE_PRESENTATIONS.join(' / ')}）`,
      })
    }
    // 底色会直接进样式：拒绝 url()/脚本等会破坏离线自包含的写法（渲染时已回退）
    const bgValue = typeof page.bg === 'string' ? page.bg.trim() : page.bg
    if (bgValue != null && bgValue !== '' && (typeof bgValue !== 'string' || (!PAGE_BACKGROUNDS[bgValue] && !isSafePageBackground(bgValue)))) {
      problems.push({
        kind: 'invalid-page-bg',
        pageId: page.id,
        detail: `页面「${page.name || page.id}」的底色不是安全的 CSS 颜色：${String(page.bg)}`,
      })
    }
    // 页面名是「按名接线」的依据：用与 matchPageName 相同的归一化规则判重
    const pageName = normalizePageName(page.name || page.id || '')
    if (pageName) {
      const owner = pageNames.get(pageName)
      if (owner) {
        problems.push({
          kind: 'duplicate-page-name',
          pageId: page.id,
          detail: `页面名重复：「${page.name || page.id}」与 ${owner} 归一化后相同，按名跳转会歧义`,
        })
      } else {
        pageNames.set(pageName, page.id)
      }
    }
    for (const element of Array.isArray(page.elements) ? page.elements : []) {
      if (!element || typeof element !== 'object' || Array.isArray(element)) {
        problems.push({ kind: 'missing-id', detail: `页面「${page.name || page.id || '?'}」里的元素条目必须是对象` })
        continue
      }
      claimId(element.id, '元素')
    }
  }

  for (const [id, owners] of idOwners) {
    if (owners.length > 1) {
      problems.push({ kind: 'duplicate-id', id, detail: `id 重复：${id}（${owners.join(' / ')}）` })
    }
  }

  const startPageId = spec && spec.prototype && spec.prototype.startPageId
  if (startPageId && !pages.some((page) => page && page.id === startPageId)) {
    problems.push({ kind: 'missing-start-page', pageId: startPageId, detail: `起始页 ${startPageId} 不存在` })
  }

  const targets = collectTargets(spec)
  const annotationIds = new Set()
  for (const annotation of annotations) {
    if (!annotation || typeof annotation !== 'object' || Array.isArray(annotation)) {
      problems.push({ kind: 'invalid-annotation', detail: '批注条目必须是对象' })
      continue
    }
    const name = annotation.id || annotation.targetId || '(未命名批注)'
    if (typeof annotation.targetId !== 'string' || !annotation.targetId.trim()) {
      problems.push({ kind: 'missing-annotation-target', annotationId: annotation.id, detail: '批注缺少 targetId' })
    } else if (!targets.has(annotation.targetId)) {
      problems.push({
        kind: 'missing-annotation-target',
        annotationId: annotation.id,
        detail: `批注「${annotation.text || annotation.id}」的锚点 ${annotation.targetId} 不存在`,
      })
    }
    // id 校验与锚点无关：缺锚点的批注同样占用 id，重复必须报出来
    if (typeof annotation.id !== 'string' || !annotation.id.trim()) {
      problems.push({ kind: 'invalid-annotation', detail: `批注「${annotation.text || annotation.targetId}」缺少 id` })
    } else if (annotationIds.has(annotation.id)) {
      problems.push({ kind: 'invalid-annotation', detail: `批注 id 重复：${annotation.id}` })
    } else {
      annotationIds.add(annotation.id)
    }
    for (const [field, allowed] of [
      ['category', ANNOTATION_CATEGORIES],
      ['severity', ANNOTATION_SEVERITIES],
      ['status', ANNOTATION_STATUSES],
    ]) {
      const value = annotation[field]
      if (value == null) continue
      if (!allowed.includes(value)) {
        problems.push({ kind: 'invalid-annotation', detail: `批注 ${name} 的 ${field} 非法：${value}（可用 ${allowed.join(' / ')}）` })
      }
    }
    for (const field of ['author', 'createdAt']) {
      if (annotation[field] != null && typeof annotation[field] !== 'string') {
        problems.push({ kind: 'invalid-annotation', detail: `批注 ${name} 的 ${field} 必须是字符串` })
      }
    }
    if (typeof annotation.text !== 'string' || !annotation.text.trim()) {
      problems.push({ kind: 'invalid-annotation', detail: `批注 ${name} 缺少正文 text` })
    }
    if (annotation.replies != null && !Array.isArray(annotation.replies)) {
      problems.push({ kind: 'invalid-annotation', detail: `批注 ${name} 的 replies 必须是数组` })
    } else if (Array.isArray(annotation.replies)) {
      const replyIds = new Set()
      annotation.replies.forEach((reply, index) => {
        const at = `批注 ${name} 的回复 #${index + 1}`
        if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
          problems.push({ kind: 'invalid-annotation', detail: `${at} 必须是对象` })
          return
        }
        if (typeof reply.id !== 'string' || !reply.id.trim()) {
          problems.push({ kind: 'invalid-annotation', detail: `${at} 缺少 id` })
        } else if (replyIds.has(reply.id)) {
          problems.push({ kind: 'invalid-annotation', detail: `${at} 的 id 重复：${reply.id}` })
        } else {
          replyIds.add(reply.id)
        }
        if (typeof reply.text !== 'string' || !reply.text.trim()) {
          problems.push({ kind: 'invalid-annotation', detail: `${at} 缺少正文 text` })
        }
        for (const field of ['author', 'createdAt']) {
          if (reply[field] != null && typeof reply[field] !== 'string') {
            problems.push({ kind: 'invalid-annotation', detail: `${at} 的 ${field} 必须是字符串` })
          }
        }
      })
    }
  }

  // 互补原则：文档写意图 / 规则 / 数据 / 验收，原型承担布局与样式。
  for (const section of sections) {
    if (!section || !section.id || !sectionPageIds(section).length) continue
    const terms = detectVisualTerms(section.markdown)
    if (!terms.length) continue
    problems.push({
      kind: 'doc-visual-overlap',
      sectionId: section.id,
      detail: `章节「${section.title || section.id}」已关联原型页，正文却描述了 ${terms.join('、')}；布局与样式交给原型，文档只写意图、规则、数据与验收。`,
    })
  }

  for (const page of pages) {
    if (!page || !page.id) continue
    const elements = Array.isArray(page.elements) ? page.elements : []
    // 隐藏的规则标注不导出，不能当作页面已经把规则写清楚了
    const hasRule = elements.some((el) => el && !el.hidden && el.catalogId === 'comp-rule')
    const hasAnnotation = annotations.some(
      (annotation) => annotation && (annotation.targetId === page.id || elements.some((el) => el && !el.hidden && el.id === annotation.targetId)),
    )
    if (!hasRule && !hasAnnotation) {
      problems.push({ kind: 'page-without-rule', pageId: page.id, detail: `页面「${page.name || page.id}」既没有规则标注也没有元素批注` })
    }
  }

  return {
    problems,
    summary: {
      sections: sections.length,
      pages: pages.length,
      linkedPages: new Set(
        sections.flatMap((section) => sectionPageIds(section)).filter((id) => pageIds.has(id)),
      ).size,
    },
  }
}

/* ------------------------------------------------------------------ *
 * 图片素材：mime、内联为 data URL
 * ------------------------------------------------------------------ */

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
}

export function mimeForFile(filePath) {
  return MIME_BY_EXT[extname(String(filePath)).toLowerCase()] || 'application/octet-stream'
}

/** 扩展名是否是受支持的图片类型（不读文件内容） */
export function isImageFile(filePath) {
  return Boolean(MIME_BY_EXT[extname(String(filePath)).toLowerCase()])
}

export function isDataUrl(src) {
  return typeof src === 'string' && /^data:/i.test(src)
}

/**
 * 判断图片源能否离线内联：
 *   - `data:image/…` 直接可用；
 *   - 本地文件必须位于工作区 `assets/` 下、存在且是受支持的图片类型；
 *   - 外链、绝对路径、越界路径、非 assets 目录一律不可用（导出物必须离线自包含）。
 * @returns {{ok:boolean, src:string, data?:boolean, file?:string, reason?:string}}
 */
export function classifyImageSource(src, baseDir) {
  const value = String(src == null ? '' : src).trim()
  if (!value) return { ok: false, src: value, reason: '图片地址为空' }
  if (/^data:image\//i.test(value)) return { ok: true, src: value, data: true }
  if (isDataUrl(value)) return { ok: false, src: value, reason: 'data URL 必须是 data:image/…' }
  if (isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value) || /^[\\/]{2}/.test(value)) {
    return { ok: false, src: value, reason: '不允许绝对路径' }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) {
    return { ok: false, src: value, reason: '外链图片不能离线导出' }
  }
  const root = resolve(baseDir)
  const abs = resolve(root, value)
  if (!isInside(root, abs)) return { ok: false, src: value, reason: '越出工作区' }
  if (!isInside(resolve(root, 'assets'), abs)) return { ok: false, src: value, reason: '图片必须放在 assets/ 下' }
  if (!existsSync(abs)) return { ok: false, src: value, reason: '文件不存在' }
  let info
  try {
    info = lstatSync(abs)
  } catch {
    return { ok: false, src: value, reason: '文件不存在' }
  }
  if (info.isSymbolicLink()) return { ok: false, src: value, reason: '不支持符号链接素材' }
  if (!info.isFile()) return { ok: false, src: value, reason: '不是文件' }
  // 父目录可能是符号链接 / junction：真实位置必须仍在工作区 assets/ 内
  if (!isInsideReal(root, abs) || !isInsideReal(resolve(root, 'assets'), abs)) {
    return { ok: false, src: value, reason: '符号链接指向工作区外' }
  }
  if (!isImageFile(abs)) return { ok: false, src: value, reason: '不支持的图片类型' }
  return { ok: true, src: value, file: abs }
}

export function fileToDataUrl(filePath) {
  const buffer = readFileSync(filePath)
  return `data:${mimeForFile(filePath)};base64,${buffer.toString('base64')}`
}

/** 遍历规格中全部原型元素 */
function eachElement(spec, visit) {
  for (const page of prototypePages(spec)) {
    for (const element of Array.isArray(page.elements) ? page.elements : []) {
      if (element) visit(element)
    }
  }
}

export function collectImageSources(spec) {
  const out = []
  eachElement(spec, (element) => {
    // 隐藏元素不导出，它的图片也不该要求存在
    if (!element.hidden && element.kind === 'image' && element.src && !isDataUrl(element.src)) out.push(element.src)
  })
  for (const section of Array.isArray(spec && spec.sections) ? spec.sections : []) {
    for (const src of collectMarkdownImages(section && section.markdown)) {
      if (!isDataUrl(src)) out.push(src)
    }
  }
  return [...new Set(out)]
}

/**
 * 把规格中引用到的图片内联为 data URL（用于离线静态导出）。
 * `src` 一律按工作区 assets/ 解析；外链、越界、缺失或非图片文件记为 missing，不做任何越界读取。
 */
export function inlineSpecImages(spec, baseDir) {
  const clone = JSON.parse(JSON.stringify(spec || {}))
  const missing = []
  let inlined = 0
  const resolveOne = (src) => {
    if (!src) return src
    const info = classifyImageSource(src, baseDir)
    if (info.data) return src
    if (!info.ok) {
      missing.push(src)
      return src
    }
    inlined += 1
    return fileToDataUrl(info.file)
  }
  eachElement(clone, (element) => {
    // 隐藏元素不会被渲染，不需要内联（也不该因缺图报错）
    if (!element.hidden && element.kind === 'image' && element.src) element.src = resolveOne(element.src)
  })
  for (const section of Array.isArray(clone.sections) ? clone.sections : []) {
    if (!section || typeof section.markdown !== 'string') continue
    section.markdown = mapMarkdownImages(section.markdown, resolveOne)
  }
  return { spec: clone, inlined, missing }
}

/* ------------------------------------------------------------------ *
 * 纯渲染：把元素渲染成 HTML（画布与静态导出共用同一份契约）
 * ------------------------------------------------------------------ */

/** 图片元素可安全渲染的 src：data:image 或工作区 assets/ 相对路径（其余不请求网络）。 */
function safeImageSource(src, options = {}) {
  const value = String(src == null ? '' : src).trim()
  if (!value) return ''
  if (/^data:image\//i.test(value)) return value
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) return ''
  if (/^[\\/]/.test(value) || /^[A-Za-z]:[\\/]/.test(value)) return ''
  const parts = value.replace(/\\/g, '/').split('/').filter((part) => part && part !== '.')
  const parentCount = parts.filter((part) => part === '..').length
  if (parentCount) {
    // 多页面工程里页面在 pages/ 下，图片写成 ../assets/images/… 是合法的工程内路径；
    // 其余情况不允许向上穿越（静态页可能因此读到工作区外的本地文件）。
    if (!options.allowParentAssets) return ''
    if (parentCount > 1 || parts[0] !== '..' || parts[1] !== 'assets') return ''
  }
  if (parts[0] === 'assets' || (parentCount === 1 && parts[1] === 'assets')) return value
  return ''
}

function renderImageInner(el, ctx, options = {}) {
  const src = safeImageSource(el.src, options)
  const fit = el.fit === 'contain' ? 'contain' : 'cover'
  const radius = el.style && el.style.radius != null ? Number(el.style.radius) : 6
  if (!src) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px dashed #9aa4b2;border-radius:${radius}px;color:#6b7280;background:#f5f7fb;font-size:12px">图片占位<span style="font-size:11px;opacity:.75">${escapeHtml(el.alt || '')}</span></div>`
  }
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(el.alt || '')}" style="width:100%;height:100%;object-fit:${fit};display:block;border-radius:${radius}px">`
}

/**
 * 用目录定义渲染一个 catalog 元素（含 textStyles 覆盖）。
 * `options.interactive` 为真且条目提供 `interactive()` 时，导出成真实控件而非视觉 mock。
 */
export function renderCatalogElement(el, ctx, catalog, options = {}) {
  const def = catalog && catalog.get ? catalog.get(el.catalogId) : null
  if (!def || typeof def.render !== 'function') {
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed #c3cbd9;border-radius:6px;color:#9aa4b2;font-size:12px">未知目录部件 ${escapeHtml(el.catalogId || '')}</div>`
  }
  const render = options.interactive && typeof def.interactive === 'function' ? def.interactive : def.render
  try {
    return applyTextStyles(String(render(el.props || {}, ctx) || ''), el.textStyles)
  } catch {
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed #dc2626;border-radius:6px;color:#dc2626;font-size:12px">部件渲染失败 ${escapeHtml(el.catalogId || '')}</div>`
  }
}

/** 渲染任意原型元素 */
export function renderElementInner(el, ctx, catalog, options = {}) {
  if (!el) return ''
  if (el.kind === 'image') return renderImageInner(el, ctx, options)
  if (el.kind === 'catalog') return renderCatalogElement(el, ctx, catalog, options)
  return ''
}
