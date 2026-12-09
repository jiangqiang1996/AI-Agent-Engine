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

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { collectMarkdownImages, mapMarkdownImages } from '../src/markdown.js'
import { detectVisualTerms } from '../src/document.js'
import { PAGE_BACKGROUNDS, PAGE_PRESETS, LINK_TRANSITIONS, pageBackground, pageTheme } from '../src/constants.js'
import { applyTextStyles, escapeHtml, textStyleCss } from '../src/render.js'
import { matchPageName, normalizeLabel, wireControls } from '../src/interaction.js'
import { BUILTIN_CATALOG_DIR } from './locate.mjs'
import { isInside, makeId } from './paths.mjs'

/** 元素交互类型：跳页 / 返回 / 关闭弹层 */
export const LINK_TYPES = ['page', 'back', 'close']

/** 页面呈现方式：整页切换，或叠加为居中弹窗 / 左右抽屉 */
export const PAGE_PRESENTATIONS = ['page', 'modal', 'drawer-right', 'drawer-left']

/** 页面底色、分辨率、主题与文字样式以编辑器模板为单一真源，这里只透传 */
export {
  PAGE_BACKGROUNDS,
  PAGE_PRESETS,
  LINK_TRANSITIONS,
  pageBackground,
  pageTheme,
  applyTextStyles,
  textStyleCss,
  matchPageName,
  normalizeLabel,
  wireControls,
}

/** 规范化页面呈现方式；非法值回退整页 */
export function normalizePresent(value) {
  return PAGE_PRESENTATIONS.includes(value) ? value : 'page'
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
  if (def.kind !== 'chart' && def.kind !== 'component') return `kind 必须是 chart 或 component，实际 ${def.kind}`
  if (typeof def.name !== 'string' || !def.name.trim()) return '缺少字符串 name'
  if (typeof def.render !== 'function') return '缺少 render 函数'
  if (def.interactive != null && typeof def.interactive !== 'function') return 'interactive 必须是函数'
  if (def.group != null && typeof def.group !== 'string') return 'group 必须是字符串'
  if (def.propSchema != null && !Array.isArray(def.propSchema)) return 'propSchema 必须是数组'
  if (def.defaultProps != null && (typeof def.defaultProps !== 'object' || Array.isArray(def.defaultProps))) return 'defaultProps 必须是对象'
  return null
}

function catalogMeta(def) {
  return {
    id: def.id,
    kind: def.kind,
    group: def.group || (def.kind === 'chart' ? '图表' : '组件'),
    name: def.name,
    size: def.size && typeof def.size === 'object'
      ? def.size
      : { w: def.kind === 'chart' ? 440 : 200, h: def.kind === 'chart' ? 260 : 60 },
    defaultProps: def.defaultProps ? JSON.parse(JSON.stringify(def.defaultProps)) : {},
    propSchema: Array.isArray(def.propSchema) ? JSON.parse(JSON.stringify(def.propSchema)) : [],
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
 * Node 的 ESM 缓存按 URL 生效；附加 mtime 后文件一变就会重新求值。
 */
async function importCatalogModule(fullPath, mtimeMs) {
  const url = pathToFileURL(fullPath).href
  try {
    return await import(`${url}?v=${Math.round(mtimeMs || 0)}`)
  } catch {
    return await import(url)
  }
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
    for (const file of listCatalogFiles(dir)) {
      const full = join(dir, file)
      let mtime = 0
      try {
        const info = statSync(full)
        if (!info.isFile()) continue
        mtime = info.mtimeMs
      } catch {
        continue
      }
      let mod
      try {
        mod = await importCatalogModule(full, mtime)
      } catch (error) {
        errors.push({ layer, file, error: `模块导入失败：${error.message}` })
        continue
      }
      const defs = Array.isArray(mod.default) ? mod.default : [mod.default]
      for (const def of defs) {
        const problem = validateCatalogDef(def)
        if (problem) {
          errors.push({ layer, file, error: `${problem}（id=${def && def.id}）` })
          continue
        }
        entries.set(def.id, {
          ...catalogMeta(def),
          layer,
          file,
          render: def.render,
          // 可选：导出开发工程时优先用它渲染真实控件（原生 input / select / textarea…）
          interactive: typeof def.interactive === 'function' ? def.interactive : null,
        })
      }
    }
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
    if (!link.pageId) return null
    const normalized = { type: 'page', pageId: link.pageId }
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

/** 原型页面列表 */
export function prototypePages(spec) {
  const pages = spec && spec.prototype && spec.prototype.pages
  return Array.isArray(pages) ? pages : []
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

/** 章节关联的原型页 id（没有就是独立需求描述，统一返回数组） */
export function sectionPageIds(section) {
  if (!section || !Array.isArray(section.pageIds)) return []
  return section.pageIds.filter((id) => typeof id === 'string' && id.trim())
}

/* ------------------------------------------------------------------ *
 * 批注：单一锚点 + 派生视图
 * ------------------------------------------------------------------ */

export function elementLabel(element) {
  if (!element) return 'element'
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
  const base = { ...ANNOTATION_DEFAULTS, ...(annotation || {}) }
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
    if (!annotation || typeof annotation !== 'object') continue
    const enriched = resolveAnnotation(annotation, targets)
    items.push(enriched)
    inc(counts.byScope, enriched.scope)
    inc(counts.bySeverity, enriched.severity)
    inc(counts.byCategory, enriched.category)
    inc(counts.byStatus, enriched.status)
  }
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
    const boxes = []
    for (const el of Array.isArray(page.elements) ? page.elements : []) {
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
      }
      // 控件接线：菜单 / 按钮 / 页签是否有可执行目标（页面名、热区、通用动作或本地切换）
      const wired = wireControls(rendered, pageIndex, {
        overlay: normalizePresent(page.present) !== 'page',
        hotspots: el.hotspots,
        elementLink: elementLinkValue(el),
      })
      rendered = wired.html
      for (const control of wired.controls) {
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
      boxes.push({
        id: el.id,
        label: el.catalogId || el.kind || 'element',
        groupId: el.groupId || '',
        x, y, w, h,
        hasText: visibleText(rendered) !== '',
      })
      if (el.link && el.link.type === 'page' && el.link.pageId && !pageIds.has(el.link.pageId)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'dangling-link', detail: `跳转目标页面不存在：${el.link.pageId}` })
      }
      for (const hs of Array.isArray(el.hotspots) ? el.hotspots : []) {
        const hx = Number(hs.x) || 0
        const hy = Number(hs.y) || 0
        const hw = Number(hs.w) || 0
        const hh = Number(hs.h) || 0
        if (hx < -1 || hy < -1 || hx + hw > w + 1 || hy + hh > h + 1) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'hotspot-out-of-bounds', detail: `热区 ${hs.label || hs.id || ''} 超出元素 ${w}×${h}` })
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
 * 硬错误（阻断构建）：
 *   - `duplicate-section`  章节 id 重复
 *   - `missing-page`       章节 pageIds 指向不存在的页面
 *   - `duplicate-page`     页面 id 重复
 *   - `missing-annotation-target` 批注锚点不存在
 * 提醒（不阻断）：
 *   - `page-without-rule`  页面既没有规则标注也没有元素批注
 *   - `doc-visual-overlap` 已关联原型的章节重复描述视觉细节
 */
export const HARD_CONSISTENCY = new Set(['duplicate-section', 'missing-page', 'duplicate-page', 'missing-annotation-target'])

export function checkConsistency(spec) {
  const problems = []
  const sections = Array.isArray(spec && spec.sections) ? spec.sections : []
  const pages = prototypePages(spec)
  const pageIds = new Set()
  const seenSections = new Set()

  for (const section of sections) {
    if (!section || !section.id) continue
    if (seenSections.has(section.id)) {
      problems.push({ kind: 'duplicate-section', sectionId: section.id, detail: `章节 id 重复：${section.id}` })
    }
    seenSections.add(section.id)
    for (const id of sectionPageIds(section)) {
      if (!pages.some((page) => page.id === id)) {
        problems.push({
          kind: 'missing-page',
          sectionId: section.id,
          pageId: id,
          detail: `章节「${section.title || section.id}」关联了不存在的页面 ${id}`,
        })
      }
    }
  }

  for (const page of pages) {
    if (!page || !page.id) continue
    if (pageIds.has(page.id)) {
      problems.push({ kind: 'duplicate-page', pageId: page.id, detail: `页面 id 重复：${page.id}` })
    }
    pageIds.add(page.id)
  }

  const targets = collectTargets(spec)
  for (const annotation of Array.isArray(spec && spec.annotations) ? spec.annotations : []) {
    if (!annotation || !annotation.targetId) {
      problems.push({ kind: 'missing-annotation-target', annotationId: annotation && annotation.id, detail: '批注缺少 targetId' })
      continue
    }
    if (!targets.has(annotation.targetId)) {
      problems.push({
        kind: 'missing-annotation-target',
        annotationId: annotation.id,
        detail: `批注「${annotation.text || annotation.id}」的锚点 ${annotation.targetId} 不存在`,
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
    const elements = Array.isArray(page.elements) ? page.elements : []
    const hasRule = elements.some((el) => el && el.catalogId === 'comp-rule')
    const hasAnnotation = (Array.isArray(spec && spec.annotations) ? spec.annotations : []).some(
      (annotation) => annotation && (annotation.targetId === page.id || elements.some((el) => el.id === annotation.targetId)),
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

export function isDataUrl(src) {
  return typeof src === 'string' && /^data:/i.test(src)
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
    if (element.kind === 'image' && element.src && !isDataUrl(element.src)) out.push(element.src)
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
 * `src` 一律按工作区解析；越出工作区或缺失的文件记为 missing，不做任何越界读取。
 */
export function inlineSpecImages(spec, baseDir) {
  const clone = JSON.parse(JSON.stringify(spec || {}))
  const missing = []
  let inlined = 0
  const root = resolve(baseDir)
  const resolveOne = (src) => {
    if (!src || isDataUrl(src)) return src
    if (isAbsolute(src)) {
      missing.push(src)
      return src
    }
    const abs = resolve(root, src)
    if (!isInside(root, abs)) {
      missing.push(src)
      return src
    }
    if (existsSync(abs)) {
      inlined += 1
      return fileToDataUrl(abs)
    }
    missing.push(src)
    return src
  }
  eachElement(clone, (element) => {
    if (element.kind === 'image' && element.src) element.src = resolveOne(element.src)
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

function renderImageInner(el) {
  const src = el.src || ''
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
  if (el.kind === 'image') return renderImageInner(el, ctx)
  if (el.kind === 'catalog') return renderCatalogElement(el, ctx, catalog, options)
  return ''
}
