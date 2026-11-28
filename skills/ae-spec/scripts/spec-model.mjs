/**
 * 需求规格数据模型、目录（catalog）加载与静态导出纯逻辑（零依赖）
 *
 * 真源约定（每个「日期 / 需求」是一个独立工作区）：
 *   - 工作区：<项目根>/ae/spec/<YYYYMMDD>/<需求名>/
 *   - 规格真源：<工作区>/spec.json
 *   - 图片素材：<工作区>/assets/
 *   - 本期自定义组件：<工作区>/catalog/（同名 id 覆盖内置层）
 *   - 静态导出：<工作区>/dist/{spec.html,annotations.json,annotation-rules.json}
 *   - 编辑项目：<工作区>/editor/
 *
 * 模型分两条互不重叠的线：
 *   - 文档：sections（章节）→ blocks（区块），写需求正文。
 *   - 原型：prototype.pages（多页面）→ elements（组件/图表/图片），页面之间用
 *     element.link 建立跳转（page / back / close），present 为 modal/drawer 的页面作为弹层。
 *
 * 图表与组件不再硬编码在这里，而是由目录（catalog）模块提供：
 *   - 内置目录：本技能 assets/catalog/*.js（随技能分发）
 *   - 本期目录：<工作区>/catalog/*.js（同名 id 覆盖内置层）
 *
 * 不写死技能名：产物目录与 slug 一律从脚本自身路径推导。
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { collectMarkdownImages, mapMarkdownImages, renderMarkdown } from '../assets/editor-template/src/markdown.js'

/** 产物根目录名（与仓库约定一致） */
export const AE_ROOT_DIR = 'ae'

/** 本技能 slug（从脚本自身路径推导，与 resolveSkillSlug 同一套规则） */
const OWN_SLUG = resolveSkillSlug(import.meta.url)

/** 画布元素类型 */
export const ELEMENT_KINDS = ['catalog', 'image']

/** 原型页面尺寸预设 */
export const PAGE_PRESETS = {
  desktop: { width: 1440, height: 900, label: '桌面 1440×900' },
  screen: { width: 1920, height: 1080, label: '数据大屏 1920×1080' },
  tablet: { width: 1024, height: 768, label: '平板 1024×768' },
  mobile: { width: 390, height: 844, label: '手机 390×844' },
  android: { width: 360, height: 800, label: '安卓 360×800' },
}

/** 元素交互类型：跳页 / 返回 / 关闭弹层 */
export const LINK_TYPES = ['page', 'back', 'close']

/**
 * 页面呈现方式：整页切换，或叠加为居中弹窗 / 左右抽屉。
 * 跳转目标页的呈现方式决定按钮点开后的形态——同一个「跳转到某页」既能换页，
 * 也能是弹窗与抽屉，不需要为每种交互定义新的 link 类型。
 */
export const PAGE_PRESENTATIONS = ['page', 'modal', 'drawer-right', 'drawer-left']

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

/** 内置目录所在目录（随技能分发） */
export const BUILTIN_CATALOG_DIR = join(dirname(dirname(fileURLToPath(import.meta.url))), 'assets', 'catalog')

/** 批注分类 / 严重度 / 状态枚举 */
export const ANNOTATION_CATEGORIES = ['issue', 'suggestion', 'confirm', 'todo']
export const ANNOTATION_SEVERITIES = ['blocker', 'major', 'minor']
export const ANNOTATION_STATUSES = ['open', 'resolved', 'wontfix']

/* ------------------------------------------------------------------ *
 * 技能归属推导（不写死技能名）
 * ------------------------------------------------------------------ */

export function resolveOwningSkillName(scriptUrl) {
  let dir = dirname(fileURLToPath(scriptUrl))
  for (let depth = 0; depth < 5; depth += 1) {
    const name = basename(dir)
    if (/^ae-[a-z0-9-]+$/.test(name)) {
      return name
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

/**
 * 从起始目录向上搜索技能目录（不写死技能名）。
 * 判定依据是同时存在 scripts/spec-model.mjs 与 assets/catalog 的目录。
 * @param {string[]} startDirs
 * @param {number} [maxDepth]
 * @returns {string|null}
 */
export function findSkillDir(startDirs, maxDepth = 8) {
  const isSkillDir = (dir) => existsSync(join(dir, 'scripts', 'spec-model.mjs')) && existsSync(join(dir, 'assets', 'catalog'))
  for (const start of startDirs) {
    if (!start) continue
    let dir = resolve(start)
    for (let depth = 0; depth < maxDepth; depth += 1) {
      if (isSkillDir(dir)) return dir
      for (const nested of ['skills', join('.agents', 'skills')]) {
        const base = join(dir, nested)
        if (!existsSync(base)) continue
        for (const entry of readdirSync(base, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          const candidate = join(base, entry.name)
          if (isSkillDir(candidate)) return candidate
        }
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return null
}

/**
 * 生成 .ae-spec.json 里的 skillDir 值。
 *
 * 优先写相对路径（跨机器可移植）；当编辑器项目在技能目录之外（含跨盘符）时，
 * 相对路径无法表达或会跑到项目外，此时写绝对路径以保证「装完就能跑」。
 * 这是 init 时按本机实际情况推导出的值，不是技能里写死的路径。
 */
export function skillDirHint(skillDir, editorDir) {
  const target = resolve(skillDir)
  const rel = relative(resolve(editorDir), target)
  // 同盘且在项目子树内 → 相对路径最可移植
  if (rel && !isAbsolute(rel) && !rel.startsWith('..')) return rel.split(sep).join('/')
  // 跨盘符或位于项目之外 → 只能绝对路径，否则编辑器启动时无法定位技能
  return target.split(sep).join('/')
}

export function resolveSkillDir(options = {}) {
  const env = options.env || process.env
  const editorDir = resolve(options.editorDir || process.cwd())
  const configured = options.skillDir
  if (env.AE_SPEC_SKILL_DIR) {
    const fromEnv = resolve(env.AE_SPEC_SKILL_DIR)
    if (existsSync(fromEnv)) return fromEnv
  }
  if (configured) {
    const candidate = isAbsolute(configured) ? resolve(configured) : resolve(editorDir, configured)
    if (existsSync(candidate)) return candidate
  }
  const found = findSkillDir([editorDir, process.cwd()])
  if (found) return found
  throw new Error('无法定位技能目录：请设置环境变量 AE_SPEC_SKILL_DIR，或在 <工作区>/editor/.ae-spec.json 中写入相对 skillDir')
}

export function resolveSkillSlug(scriptUrl) {
  const name = resolveOwningSkillName(scriptUrl)
  if (!name) {
    throw new Error('无法从脚本路径推导技能名，预期脚本位于 skills/<ae-xxx>/scripts/ 下')
  }
  return name.startsWith('ae-') ? name.slice(3) : name
}

/** 规格目录：<项目根>/ae/<slug>/<YYYYMMDD>/<需求名>/ */
export function workspaceDirs(projectRoot = process.cwd(), options = {}) {
  const root = resolve(projectRoot)
  const date = normalizeWorkspaceDate(options.date, options.now)
  const name = normalizeWorkspaceName(options.name)
  const dir = join(root, AE_ROOT_DIR, OWN_SLUG, date, name)
  return {
    root,
    slug: OWN_SLUG,
    date,
    name,
    dir,
    specPath: join(dir, 'spec.json'),
    assetsDir: join(dir, 'assets'),
    catalogDir: join(dir, 'catalog'),
    editorDir: join(dir, 'editor'),
    distDir: join(dir, 'dist'),
    tmpDir: join(dir, 'tmp'),
  }
}

/** 日期层：YYYYMMDD；也接受 2026-11-28 这种写法 */
export function normalizeWorkspaceDate(value, now = new Date()) {
  if (value == null || value === '') return todayStamp(now)
  const digits = String(value).replace(/[^0-9]/g, '')
  if (digits.length !== 8) {
    throw new Error(`日期层必须是 YYYYMMDD（如 20261128），收到：${value}`)
  }
  return digits
}

/** 当天日期戳（本地时区） */
export function todayStamp(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

/** Windows 保留设备名（不能直接用作目录名） */
const RESERVED_DIR_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/**
 * 需求名：作为工作区目录名，保留中文等 Unicode 字母/数字，
 * 只把路径分隔符、控制字符与 Windows 非法字符替换成 `-`。
 * 纯 ASCII 时与 slug 规则一致（小写、连字符）。
 */
export function normalizeWorkspaceName(value) {
  const raw = String(value == null ? '' : value).trim()
  if (!raw) return 'spec'
  const slug = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 64)
  if (!slug) return 'spec'
  return RESERVED_DIR_NAMES.test(slug) ? `${slug}-req` : slug
}

/** 规格目录（需求工作区） */
export function specDir(projectRoot = process.cwd(), options = {}) {
  return workspaceDirs(projectRoot, options).dir
}

/** 图片素材目录 */
export function assetsDir(projectRoot = process.cwd(), options = {}) {
  return workspaceDirs(projectRoot, options).assetsDir
}

/** 本期自定义组件目录（同名 id 覆盖内置层） */
export function projectCatalogDir(projectRoot = process.cwd(), options = {}) {
  return workspaceDirs(projectRoot, options).catalogDir
}

/** 静态导出目录 */
export function distDir(projectRoot = process.cwd(), options = {}) {
  return workspaceDirs(projectRoot, options).distDir
}

/* ------------------------------------------------------------------ *
 * id 规范化与生成
 * ------------------------------------------------------------------ */

let idSequence = 0

export function makeId(prefix = 'id') {
  idSequence += 1
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 7)
  return `${prefix}-${stamp}-${idSequence.toString(36)}${rand}`
}

export function normalizeId(input, fallback = 'untitled') {
  const raw = String(input == null ? '' : input).toLowerCase()
  const slug = raw
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || fallback
}

export function ensureUniqueId(base, used) {
  let candidate = base
  let counter = 2
  while (used.has(candidate)) {
    candidate = `${base}-${counter}`
    counter += 1
  }
  used.add(candidate)
  return candidate
}

/**
 * 解析规格 JSON。容忍 UTF-8 BOM：编辑器/文本工具在 Windows 上可能把 BOM 写进 spec.json，
 * 直接 JSON.parse 会抛出难以理解的 "Unexpected token" 错误。
 */
export function parseSpecJson(text) {
  return JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''))
}

/* ------------------------------------------------------------------ *
 * 目录（catalog）加载
 * ------------------------------------------------------------------ */

const CATALOG_FILE_PATTERN = /^[A-Za-z0-9._-]+\.js$/

/** 目录文件名是否安全（禁止目录穿越） */
export function isSafeCatalogFile(name) {
  return typeof name === 'string' && CATALOG_FILE_PATTERN.test(name) && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\')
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
    icon: def.icon || '',
    size: def.size && typeof def.size === 'object' ? def.size : { w: def.kind === 'chart' ? 440 : 200, h: def.kind === 'chart' ? 260 : 60 },
    defaultProps: def.defaultProps ? JSON.parse(JSON.stringify(def.defaultProps)) : {},
    propSchema: Array.isArray(def.propSchema) ? JSON.parse(JSON.stringify(def.propSchema)) : [],
  }
}

/** 列出目录下的模块文件（按名排序，跳过 `_` 前缀与目录） */
export function listCatalogFiles(dir) {
  if (!dir || !existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isSafeCatalogFile(entry.name) && !entry.name.startsWith('_') && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort()
}

/**
 * 导入目录模块，并在文件变更后自动失效 ESM 缓存。
 *
 * Node 的 ESM 模块缓存按 URL 生效，同一路径再次 import 会命中旧模块；
 * 编辑器长期运行时，用户改完组件定义再拖入画布会拿到旧 defaultProps。
 * 这里在 URL 上附加文件 mtime，文件一变 URL 就变，自然重新求值。
 * 同一 mtime 仍复用缓存，避免每次请求都重复解析。
 */
async function importCatalogModule(fullPath, mtimeMs) {
  const url = pathToFileURL(fullPath).href
  const versioned = `${url}?v=${Math.round(mtimeMs || 0)}`
  try {
    return await import(versioned)
  } catch (error) {
    // 带 query 的导入某些环境不被支持时，退回原始 URL
    return await import(url)
  }
}

/**
 * 加载内置 + 项目目录定义。
 * @param {{projectRoot?:string,builtinDir?:string,projectDir?:string}} [options]
 * @returns {Promise<{entries:Map<string,object>,list:object[],errors:object[]}>}
 */
export async function loadCatalog(options = {}) {
  const builtinDir = options.builtinDir || BUILTIN_CATALOG_DIR
  const projectDir = options.projectDir
    || (options.projectRoot ? projectCatalogDir(options.projectRoot, { date: options.date, name: options.name }) : null)
  const entries = new Map()
  const errors = []

  const readLayer = async (dir, layer) => {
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
        const record = { ...catalogMeta(def), layer, file, moduleUrl: `/catalog/${layer}/${file}`, render: def.render }
        // 后加载的项目层覆盖先加载的内置层
        entries.set(def.id, record)
      }
    }
  }

  await readLayer(builtinDir, 'builtin')
  await readLayer(projectDir, 'project')

  return { entries, list: [...entries.values()], errors }
}

/* ------------------------------------------------------------------ *
 * 原型页面与元素
 * ------------------------------------------------------------------ */

/** 规范化一条元素跳转链接；非法返回 null */
export function normalizeLink(link) {
  if (!link || typeof link !== 'object') return null
  if (!LINK_TYPES.includes(link.type)) return null
  if (link.type === 'page') return link.pageId ? { type: 'page', pageId: link.pageId } : null
  return { type: link.type }
}

/** 元素跳转的紧凑表示（用于导出/编辑器 data-link 属性） */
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

/**
 * 用目录定义创建一个原型元素。
 * @param {object} def 目录定义（含 id/defaultProps/size）
 */
export function makeCatalogElement(def, options = {}) {
  const size = (def && def.size) || { w: 200, h: 60 }
  // 默认 props 打底，允许调用方覆盖任意字段（含深层对象与热区）
  const defaults = def && def.defaultProps ? JSON.parse(JSON.stringify(def.defaultProps)) : {}
  const provided = options.props && typeof options.props === 'object' ? options.props : {}
  const element = {
    id: options.id || makeId('el'),
    kind: 'catalog',
    catalogId: def.id,
    type: `catalog:${def.id}`,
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

/** 创建一个图片元素 */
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

/**
 * 页面底色预设。`bg` 只存一个值，可以是：
 *   - 语义色 token：'light' | 'dark' | 'blue' | 'navy' | 'slate' | 'green' | 'none'
 *   - 任意 CSS 颜色（#0a1a2e / linear-gradient(...)）
 * 组件通过 ctx.bg / ctx.colorful 感知所在页底色并自动适配，
 * 因此「同一个组件放大屏是蓝底、放普通页是白底」不需要两套组件。
 */
export const PAGE_BACKGROUNDS = {
  light: { label: '白色', bg: '#ffffff', theme: 'light' },
  dark: { label: '深色', bg: '#0f172a', theme: 'dark' },
  blue: { label: '科技蓝', bg: 'linear-gradient(160deg,#0a2440,#061427)', theme: 'dark' },
  navy: { label: '藏青', bg: '#0b1e33', theme: 'dark' },
  slate: { label: '石板灰', bg: '#1e293b', theme: 'dark' },
  green: { label: '护眼绿', bg: '#eef6ef', theme: 'light' },
  none: { label: '透明', bg: 'transparent', theme: 'light' },
}

/** 取页面底色对应的 CSS（未设置时按 theme 推导） */
export function pageBackground(page) {
  const value = page && page.bg
  if (typeof value === 'string' && value.trim()) {
    const preset = PAGE_BACKGROUNDS[value.trim()]
    return preset ? preset.bg : value.trim()
  }
  return (page && page.theme === 'dark') ? PAGE_BACKGROUNDS.dark.bg : PAGE_BACKGROUNDS.light.bg
}

/** 页面是否彩色/深底（决定组件用深色还是浅色适配） */
export function pageIsDark(page) {
  const value = page && page.bg
  if (typeof value === 'string' && value.trim() && PAGE_BACKGROUNDS[value.trim()]) {
    return PAGE_BACKGROUNDS[value.trim()].theme === 'dark'
  }
  const luminance = hexLuminance(value)
  if (luminance != null) return luminance < 0.55
  return Boolean(page && page.theme === 'dark')
}

/** 3 / 6 位十六进制颜色的相对亮度；非 hex 返回 null */
function hexLuminance(value) {
  if (typeof value !== 'string') return null
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (!match) return null
  let hex = match[1]
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('')
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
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

/** 原型骨架：只有原型页面，没有文档章节（用于大屏/纯原型） */
export function makePrototypeSkeleton(now = new Date()) {
  const spec = makeSkeleton(now)
  spec.meta.title = '未命名原型'
  spec.sections = []
  const page = defaultPage({ name: '数据大屏', preset: 'screen', theme: 'dark' })
  spec.prototype = { startPageId: page.id, pages: [page] }
  return spec
}

/* ------------------------------------------------------------------ *
 * 批注聚合与规则
 * ------------------------------------------------------------------ */

export function elementLabel(element) {
  if (!element) return 'element'
  if (element.kind === 'image') return `图片 · ${element.alt || ''}`
  if (element.kind === 'catalog') return element.catalogId || 'catalog'
  return element.kind || 'element'
}

/** 收集全部可被批注锚定的目标（章节 / 页面 / 页面元素） */
export function collectTargets(spec) {
  const map = new Map()
  const sections = Array.isArray(spec?.sections) ? spec.sections : []
  for (const section of sections) {
    if (!section || !section.id) continue
    map.set(section.id, section.title || '未命名章节')
  }
  for (const page of prototypePages(spec)) {
    if (!page || !page.id) continue
    map.set(page.id, `页面 · ${page.name || page.id}`)
    for (const element of Array.isArray(page.elements) ? page.elements : []) {
      if (!element || !element.id) continue
      map.set(element.id, elementLabel(element))
    }
  }
  return map
}

/* ------------------------------------------------------------------ *
 * 需求章节 ↔ 原型页面（双向关联与一致性检查）
 * ------------------------------------------------------------------ */

/** 章节关联的原型页 id（没有就是独立需求描述，统一返回数组） */
export function sectionPageIds(section) {
  if (!section || !Array.isArray(section.pageIds)) return []
  return section.pageIds.filter((id) => typeof id === 'string' && id.trim())
}

/** 某个原型页被哪些章节关联 */
export function sectionsOfPage(spec, pageId) {
  return (Array.isArray(spec?.sections) ? spec.sections : []).filter(
    (section) => sectionPageIds(section).includes(pageId),
  )
}

/** 某个章节关联的原型页对象 */
export function pagesOfSection(spec, sectionId) {
  const section = (Array.isArray(spec?.sections) ? spec.sections : []).find((item) => item.id === sectionId)
  const ids = sectionPageIds(section)
  return prototypePages(spec).filter((page) => ids.includes(page.id))
}

/**
 * 一致性检查。
 *
 * 文档章节与原型页都可以独立存在：`pageIds` 只是可选的补充关系，没写不视为缺陷。
 * 只检查真正的坏引用与原型质量：
 *   - `pageIds` 引用了不存在的页面 → missing-page（错误）
 *   - 文档批注的 `pageId` 引用了不存在的页面 → missing-annotation-page（错误）
 *   - 章节 id 重复 → duplicate-section（错误）
 *   - 页面既没有规则标注、也没有元素批注 → page-without-rule（提醒）
 */
export function checkConsistency(spec) {
  const problems = []
  const sections = Array.isArray(spec?.sections) ? spec.sections : []
  const pages = prototypePages(spec)
  const pageIds = new Set(pages.map((page) => page.id))
  const seenSections = new Set()

  for (const section of sections) {
    if (!section || !section.id) continue
    if (seenSections.has(section.id)) {
      problems.push({ kind: 'duplicate-section', sectionId: section.id, detail: `章节 id 重复：${section.id}` })
    }
    seenSections.add(section.id)
    for (const id of sectionPageIds(section)) {
      if (!pageIds.has(id)) {
        problems.push({
          kind: 'missing-page',
          sectionId: section.id,
          pageId: id,
          detail: `章节「${section.title || section.id}」关联了不存在的页面 ${id}`,
        })
      }
    }
  }

  for (const annotation of Array.isArray(spec?.annotations) ? spec.annotations : []) {
    if (!annotation || annotation.scope !== 'document') continue
    const pageId = annotation.pageId
    if (typeof pageId === 'string' && pageId.trim() && !pageIds.has(pageId)) {
      problems.push({
        kind: 'missing-annotation-page',
        annotationId: annotation.id,
        pageId,
        detail: `文档批注「${annotation.text || annotation.id}」关联的页面 ${pageId} 不存在`,
      })
    }
  }

  for (const page of pages) {
    const elements = Array.isArray(page.elements) ? page.elements : []
    const hasRule = elements.some((el) => el && el.catalogId === 'comp-rule')
    const hasAnnotation = (Array.isArray(spec?.annotations) ? spec.annotations : []).some(
      (annotation) => annotation && annotation.scope === 'prototype'
        && (annotation.targetId === page.id || elements.some((el) => el.id === annotation.targetId)),
    )
    if (!hasRule && !hasAnnotation) {
      problems.push({
        kind: 'page-without-rule',
        pageId: page.id,
        detail: `页面「${page.name || page.id}」既没有规则标注也没有元素批注`,
      })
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

export function buildAnnotations(spec) {
  const targets = collectTargets(spec)
  const pages = prototypePages(spec)
  const pageIds = new Set(pages.map((page) => page.id))
  const pageLabels = new Map(pages.map((page) => [page.id, page.name || page.id]))
  const list = Array.isArray(spec?.annotations) ? spec.annotations : []
  const items = []
  const orphans = []
  const counts = { total: list.length, orphans: 0, byScope: {}, bySeverity: {}, byCategory: {}, byStatus: {} }
  const inc = (bucket, key) => {
    const name = key || 'unknown'
    bucket[name] = (bucket[name] || 0) + 1
  }
  for (const annotation of list) {
    if (!annotation || typeof annotation !== 'object') continue
    const scope = annotation.scope === 'document' ? 'document' : 'prototype'
    const orphan = !targets.has(annotation.targetId)
    const pageJump = scope === 'document' && annotation.pageId && pageIds.has(annotation.pageId) ? annotation.pageId : ''
    const enriched = {
      ...annotation,
      scope,
      pageId: scope === 'document' ? (annotation.pageId || '') : '',
      pageJump,
      pageLabel: pageJump ? pageLabels.get(pageJump) : '',
      targetLabel: targets.get(annotation.targetId) || '',
      orphan,
    }
    if (orphan) orphans.push(enriched)
    else items.push(enriched)
    inc(counts.byScope, scope)
    inc(counts.bySeverity, annotation.severity)
    inc(counts.byCategory, annotation.category)
    inc(counts.byStatus, annotation.status)
  }
  counts.orphans = orphans.length
  return { items, orphans, counts }
}

export function buildAnnotationRules() {
  return {
    version: '1.0.0',
    title: '需求规格批注规则',
    description: '文档批注与原型元素批注的契约：作用域、锚点语义、页面关联、处理规则与消费规则。',
    anchorSemantics: {
      binding: 'id',
      summary: '批注绑定 id，不绑定坐标；元素移动或修改文案不影响锚点有效性。',
      orphan: '锚点被删除时，批注标记为 orphan 并在导出中单列。',
      scopes: {
        document: '锚定需求章节（section id），可选 pageId 记录对应原型页，用于点击跳转。',
        prototype: '锚定原型页面 / 元素 / 热区，显示在原型视图右侧批注面板。',
      },
      targetIdSpace: ['section', 'prototype-page', 'prototype-element'],
    },
    fields: {
      type: 'object',
      additionalProperties: true,
      required: ['id', 'scope', 'targetId', 'category', 'severity', 'status', 'text'],
      properties: {
        id: { type: 'string', description: '批注唯一 id' },
        scope: { type: 'string', enum: ['document', 'prototype'], description: '文档批注 / 原型元素批注' },
        targetId: { type: 'string', description: '文档批注锚章节 id；元素批注锚页面或元素 id' },
        pageId: { type: 'string', description: '仅文档批注：关联的原型页 id，可空' },
        category: { type: 'string', enum: ANNOTATION_CATEGORIES },
        severity: { type: 'string', enum: ANNOTATION_SEVERITIES },
        status: { type: 'string', enum: ANNOTATION_STATUSES },
        author: { type: 'string' },
        createdAt: { type: 'string', format: 'date-time' },
        text: { type: 'string' },
        replies: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'text'],
            properties: {
              id: { type: 'string' },
              author: { type: 'string' },
              createdAt: { type: 'string', format: 'date-time' },
              text: { type: 'string' },
            },
          },
        },
      },
    },
    handling: {
      blocker: '必须闭环：改需求或改设计后置为 resolved，并留下处理说明。',
      major: '必须闭环：同上；未闭环不得视为交付完成。',
      minor: '可选择性采纳，采纳后置为 resolved，不采纳置为 wontfix。',
      suggestion: '可选择性采纳；采纳置 resolved，驳回置 wontfix 并说明理由。',
      confirm: '必须给出结论：确认后置 resolved 并写明结论。',
      todo: '按计划执行，完成后置 resolved。',
    },
    aiConsumption: {
      steps: [
        '读取 annotations.json，按 scope 分组、severity 从高到低聚合。',
        '逐条给出「采纳 / 驳回 / 待确认」结论并回写 status。',
        'blocker 与 major 不得忽略，必须闭环或明确升级为新的批注。',
      ],
      mustResolve: ['blocker', 'major'],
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
  const sections = Array.isArray(spec?.sections) ? spec.sections : []
  for (const section of sections) {
    for (const src of collectMarkdownImages(section && section.markdown)) {
      if (!isDataUrl(src)) out.push(src)
    }
  }
  return [...new Set(out)]
}

/**
 * 把规格中引用到的本地图片内联为 data URL（用于离线静态导出）。
 */
export function inlineSpecImages(spec, cwd) {
  const clone = JSON.parse(JSON.stringify(spec || {}))
  const missing = []
  let inlined = 0
  const resolveOne = (src) => {
    if (!src || isDataUrl(src)) return src
    const abs = isAbsolute(src) ? src : resolve(cwd || process.cwd(), src)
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
  const sections = Array.isArray(clone?.sections) ? clone.sections : []
  for (const section of sections) {
    if (!section || typeof section.markdown !== 'string') continue
    section.markdown = mapMarkdownImages(section.markdown, resolveOne)
  }
  return { spec: clone, inlined, missing }
}

/* ------------------------------------------------------------------ *
 * 原型渲染自检（绘制后自动验收）
 * ------------------------------------------------------------------ */

/**
 * 对整份原型做渲染自检：每个目录元素可渲染且非空、无未知部件、图片有地址、元素不越界。
 * 用于「绘制后自动打开浏览器验收」之前的程序化把关。
 * @param {object} spec
 * @param {Map<string,object>|object[]} catalog
 * @returns {{pages:number,elements:number,problems:Array<{pageId:string,elementId:string,kind:string,detail:string}>}}
 */
export function checkRender(spec, catalog) {
  let entries = catalog
  if (Array.isArray(entries)) entries = new Map(entries.map((item) => [item.id, item]))
  const problems = []
  const pages = prototypePages(spec)
  const pageIds = new Set(pages.map((page) => page.id))
  let elements = 0
  for (const page of pages) {
    const pageW = Number(page.width) || 0
    const pageH = Number(page.height) || 0
    for (const el of Array.isArray(page.elements) ? page.elements : []) {
      elements += 1
      if (el.kind === 'catalog') {
        const def = entries && entries.get ? entries.get(el.catalogId) : null
        if (!def) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'unknown-catalog', detail: el.catalogId || '' })
        } else {
          try {
            const out = def.render(el.props || {}, {
              width: Number(el.w) || 100,
              height: Number(el.h) || 60,
              theme: pageIsDark(page) ? 'dark' : 'light',
              bg: pageBackground(page),
            })
            if (!out || !String(out).trim()) problems.push({ pageId: page.id, elementId: el.id, kind: 'empty-render', detail: el.catalogId })
          } catch (error) {
            problems.push({ pageId: page.id, elementId: el.id, kind: 'render-error', detail: `${el.catalogId}: ${error.message}` })
          }
        }
      } else if (el.kind === 'image' && !el.src) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'image-empty', detail: el.alt || '' })
      }
      const x = Number(el.x) || 0
      const y = Number(el.y) || 0
      const w = Number(el.w) || 0
      const h = Number(el.h) || 0
      if (el.link && el.link.type === 'page' && el.link.pageId && !pageIds.has(el.link.pageId)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'dangling-link', detail: `跳转目标页面不存在：${el.link.pageId}` })
      }
      for (const hs of Array.isArray(el.hotspots) ? el.hotspots : []) {
        const hx = Number(hs.x) || 0
        const hy = Number(hs.y) || 0
        const hw = Number(hs.w) || 0
        const hh = Number(hs.h) || 0
        if (hx < -1 || hy < -1 || hx + hw > w + 1 || hy + hh > h + 1) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'hotspot-out-of-bounds', detail: `热区 ${hs.label || hs.id || ''} ${hx},${hy} ${hw}×${hh} 超出元素 ${w}×${h}` })
        }
        if (hs.link && hs.link.type === 'page' && hs.link.pageId && !pageIds.has(hs.link.pageId)) {
          problems.push({ pageId: page.id, elementId: el.id, kind: 'hotspot-dangling-link', detail: `热区 ${hs.label || hs.id || ''} 跳转目标页面不存在：${hs.link.pageId}` })
        }
      }
      if (pageW && pageH && (x < -1 || y < -1 || x + w > pageW + 1 || y + h > pageH + 1)) {
        problems.push({ pageId: page.id, elementId: el.id, kind: 'out-of-bounds', detail: `${x},${y} ${w}×${h} 超出 ${pageW}×${pageH}` })
      }
    }
  }
  return { pages: pages.length, elements, problems }
}

/* ------------------------------------------------------------------ *
 * 静态页面渲染
 * ------------------------------------------------------------------ */

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function jsonForScript(value) {
  return JSON.stringify(value == null ? null : value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function renderPins(targetId, annosByTarget) {
  const list = annosByTarget.get(targetId)
  if (!list || list.length === 0) return ''
  const sorted = [...list].sort((a, b) => severityRank(a.severity) - severityRank(b.severity))
  const first = sorted[0]
  return `<span class="pin pin-${escapeHtml(first.severity || 'minor')}" title="${escapeHtml(first.text || '')}">${list.length}</span>`
}
function severityRank(severity) {
  return { blocker: 0, major: 1, minor: 2 }[severity] ?? 3
}

/** 渲染图片元素（非 catalog 部件，保留在模型内） */
function renderImageInner(el, ctx) {
  ctx = ctx || {}
  let src = el.src || ''
  if (src && ctx.resolveSrc) src = ctx.resolveSrc(src)
  const fit = el.fit === 'contain' ? 'contain' : 'cover'
  const radius = el.style && el.style.radius != null ? Number(el.style.radius) : 6
  if (!src) {
    return `<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px dashed #9aa4b2;border-radius:${radius}px;color:#6b7280;background:#f5f7fb;font-size:12px">图片占位<span style="font-size:11px;opacity:.75">${escapeHtml(el.alt || '')}</span></div>`
  }
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(el.alt || '')}" style="width:100%;height:100%;object-fit:${fit};display:block;border-radius:${radius}px">`
}

/**
 * 文字样式覆盖：把元素上的 `textStyles` 应用到 `data-prop` 文字上。
 *
 * 目录部件的 `field()` 只输出 `<span class="cfield" data-prop="…">`，
 * 组件本身不关心字号颜色。这里在渲染结果上补一层行内样式，
 * 于是页面上**每一处可编辑文字**都能单独改字号与颜色，且导出页与画布一致。
 *
 * 允许的键：
 *   fs    字号（6–300）
 *   color 颜色（#rgb / #rrggbb / rgb() / rgba() / 少量关键字）
 *   weight 字重（100–900 / normal / bold）
 */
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

/** 给渲染结果里的 `data-prop` 文字挂上行内样式；没有覆盖时原样返回 */
export function applyTextStyles(html, textStyles) {
  const styles = textStyles && typeof textStyles === 'object' ? textStyles : null
  const keys = styles ? Object.keys(styles).filter((key) => textStyleCss(styles[key])) : []
  if (!keys.length) return html
  return String(html == null ? '' : html).replace(
    /<span class="(cfield[^"]*)"([^>]*?)data-prop="([^"]*)"([^>]*)>/g,
    (match, classAttr, before, key, after) => {
      const css = textStyleCss(styles[key])
      if (!css) return match
      const rest = `${before}${after}`
      if (/\sstyle="/.test(rest)) return match
      return `<span class="${classAttr}"${before}data-prop="${key}" style="${css}"${after}>`
    },
  )
}

/** 用目录定义渲染一个 catalog 元素 */
export function renderCatalogElement(el, ctx, catalog) {
  const def = catalog && catalog.get ? catalog.get(el.catalogId) : null
  if (!def || typeof def.render !== 'function') {
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed #c3cbd9;border-radius:6px;color:#9aa4b2;font-size:12px">未知目录部件 ${escapeHtml(el.catalogId || '')}</div>`
  }
  try {
    return applyTextStyles(String(def.render(el.props || {}, ctx) || ''), el.textStyles)
  } catch (error) {
    return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed #dc2626;border-radius:6px;color:#dc2626;font-size:12px">部件渲染失败 ${escapeHtml(el.catalogId || '')}</div>`
  }
}

/** 渲染任意原型元素 */
export function renderElementInner(el, ctx, catalog) {
  if (!el) return ''
  if (el.kind === 'image') return renderImageInner(el, ctx)
  if (el.kind === 'catalog') return renderCatalogElement(el, ctx, catalog)
  return ''
}

/** 渲染一个原型页面的元素层（绝对定位、页面本地坐标） */
function renderPageElements(page, annosByTarget, catalog, resolveSrc) {
  // 组件按页面底色适配：深底用深色配色，浅底用浅色配色
  const theme = pageIsDark(page) ? 'dark' : 'light'
  const bg = pageBackground(page)
  return (Array.isArray(page.elements) ? page.elements : []).map((el) => {
    const style = `position:absolute;left:${Math.round(Number(el.x) || 0)}px;top:${Math.round(Number(el.y) || 0)}px;width:${Math.round(Number(el.w) || 100)}px;height:${Math.round(Number(el.h) || 60)}px`
    const link = elementLinkValue(el)
    const inner = renderElementInner(el, { width: Number(el.w) || 100, height: Number(el.h) || 60, theme, bg, resolveSrc }, catalog)
    const hotspotsHtml = (Array.isArray(el.hotspots) ? el.hotspots : []).map((hs) => {
      const hsLink = elementLinkValue(hs)
      const hsStyle = `position:absolute;left:${Math.round(Number(hs.x) || 0)}px;top:${Math.round(Number(hs.y) || 0)}px;width:${Math.round(Number(hs.w) || 40)}px;height:${Math.round(Number(hs.h) || 30)}px`
      return `<div class="hotspot"${hsLink ? ` data-link="${escapeHtml(hsLink)}"` : ''} title="${escapeHtml(hs.label || '按钮交互')}" style="${hsStyle}"></div>`
    }).join('')
    return `<div class="el el-${escapeHtml(el.kind)}${link ? ' linked' : ''}" id="${escapeHtml(el.id)}"${link ? ` data-link="${escapeHtml(link)}"` : ''} style="${style}">${renderPins(el.id, annosByTarget)}${inner}${hotspotsHtml}</div>`
  }).join('')
}

/** 渲染原型区（页面切换条 + 全部页面 + 跳转运行时） */
function renderPrototype(spec, annosByTarget, catalog, resolveSrc) {
  const pages = prototypePages(spec)
  if (!pages.length) return ''
  const startPageId = findPage(spec, spec?.prototype?.startPageId) ? spec.prototype.startPageId : pages[0].id
  const tabs = pages.map((page) => `<button class="proto-tab" data-goto="${escapeHtml(page.id)}">${escapeHtml(page.name || page.id)}</button>`).join('')
  const pageHtml = pages.map((page) => {
    const present = normalizePresent(page.present)
    const stacked = present !== 'page'
    const w = Math.round(page.width)
    const h = Math.round(page.height)
    // 弹窗按设计尺寸显示；抽屉保持整页高度、只锁宽度
    const sizeStyle = stacked
      ? `width:${w}px;${present === 'modal' ? `height:${h}px;` : ''}`
      : ''
    const innerStyle = sizeStyle ? ` style="${sizeStyle}background:${escapeHtml(pageBackground(page))}"` : ''
    // 叠加页的外层只做遮罩：底色写在内容层，避免外层背景盖住遮罩与底层页
    const outerBackground = stacked ? '' : `background:${escapeHtml(pageBackground(page))}`
    return `<div class="proto-page" data-page="${escapeHtml(page.id)}" data-present="${escapeHtml(present)}" data-theme="${pageIsDark(page) ? 'dark' : 'light'}" data-overlay="${stacked ? 'true' : 'false'}" data-w="${w}" data-h="${h}" style="width:${w}px;height:${h}px;${outerBackground}"><div class="page-inner"${innerStyle}>${renderPageElements(page, annosByTarget, catalog, resolveSrc)}</div>${renderPins(page.id, annosByTarget)}</div>`
  }).join('')
  return [
    `<section class="proto" id="proto" data-start="${escapeHtml(startPageId)}">`,
    '<div class="proto-bar">',
    '<span class="proto-label">原型</span>',
    `<div class="proto-tabs">${tabs}</div>`,
    '<button class="proto-btn" data-proto-back>← 返回</button>',
    '<button class="proto-btn" data-proto-reset>重置</button>',
    '<button class="proto-btn" data-proto-fs-exit hidden>退出全屏</button>',
    `<span class="proto-count">${pages.length} 页</span>`,
    '</div>',
    `<div class="proto-viewport"><div class="proto-fit"><div class="proto-stage">${pageHtml}</div></div></div>`,
    '</section>',
  ].join('')
}

function renderAnnotationCard(annotation) {
  const replies = (Array.isArray(annotation.replies) ? annotation.replies : [])
    .map((reply) => `<li class="reply"><span class="reply-meta">${escapeHtml(reply.author || '匿名')} · ${escapeHtml(reply.createdAt || '')}</span>${escapeHtml(reply.text || '')}</li>`)
    .join('')
  const scope = annotation.scope === 'document' ? 'document' : 'prototype'
  const scopeLabel = scope === 'document' ? '文档' : '原型'
  const pageChip = annotation.pageJump
    ? `<button class="anno-page" type="button" data-page-jump="${escapeHtml(annotation.pageJump)}">关联页面 · ${escapeHtml(annotation.pageLabel || annotation.pageJump)} ↗</button>`
    : ''
  return [
    `<article class="anno anno-${escapeHtml(annotation.severity || 'minor')}" data-anno-scope="${scope}" data-anno-orphan="${annotation.orphan ? 'true' : 'false'}" data-anno-jump="${escapeHtml(annotation.targetId || '')}" title="点击跳转到锚点">`,
    `<header><span class="badge badge-${escapeHtml(annotation.severity || 'minor')}">${escapeHtml(annotation.severity || '')}</span>`,
    `<span class="cat">${escapeHtml(annotation.category || '')}</span>`,
    `<span class="scope">${scopeLabel}</span>`,
    `<span class="status status-${escapeHtml(annotation.status || 'open')}">${escapeHtml(annotation.status || 'open')}</span>`,
    annotation.orphan ? '<span class="orphan">孤立锚点</span>' : '',
    '</header>',
    `<p class="target">锚点：${escapeHtml(annotation.targetLabel || annotation.targetId || '')}</p>`,
    `<p class="text">${escapeHtml(annotation.text || '')}</p>`,
    pageChip,
    replies ? `<ul class="replies">${replies}</ul>` : '',
    '</article>',
  ].join('')
}

/** 导出页里的原型跳转 + 全屏预览运行时（自包含、离线、无外部请求） */
export const PROTOTYPE_RUNTIME = [
  '(function(){',
  "  var root=document.getElementById('proto'); if(!root) return;",
  "  var layout=document.querySelector('.layout');",
  "  var start=root.getAttribute('data-start'); var pages={};",
  "  root.querySelectorAll('.proto-page').forEach(function(p){pages[p.getAttribute('data-page')]=p});",
  "  var tabs=root.querySelectorAll('[data-goto]'); var stack=[start];",
  "  var cards=Array.prototype.slice.call(document.querySelectorAll('[data-anno-jump]')); var annoCount=document.querySelector('.anno-visible');",
  "  var viewport=root.querySelector('.proto-viewport'); var fit=root.querySelector('.proto-fit'); var stage=root.querySelector('.proto-stage');",
  "  function isOverlay(id){var p=pages[id];return p&&p.getAttribute('data-overlay')==='true'}",
  "  var basePage=start;",
  "  // 整页跳转的历史栈：back 先从叠加层出栈，再从历史栈回退，最后回到起始页",
  "  var history=[];",
  "  // 栈底是当前展示的整页，栈上叠加的是弹窗/抽屉；缩放以整页为准",
  "  function current(){return stack.length?stack[0]:basePage}",
  "  function pageSize(id){var p=pages[id];if(!p)return null;return {w:Number(p.getAttribute('data-w'))||p.offsetWidth||1440,h:Number(p.getAttribute('data-h'))||p.offsetHeight||900}}",
  '  function fitPage(){',
  "    if(!viewport||!fit||!stage) return;",
  "    var base=pageSize(current())||pageSize(start); if(!base) return;",
  "    var cs=getComputedStyle(viewport);",
  "    var avW=viewport.clientWidth-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0);",
  "    var avH=viewport.clientHeight-parseFloat(cs.paddingTop||0)-parseFloat(cs.paddingBottom||0);",
  "    if(!avW||!avH){avW=base.w;avH=base.h}",
  "    var s=Math.min(avW/base.w, avH/base.h); s=Math.max(s,0.2); s=Math.min(s,2);",
  "    fit.style.width=(base.w*s)+'px'; fit.style.height=(base.h*s)+'px';",
  "    stage.style.width=base.w+'px'; stage.style.height=base.h+'px'; stage.style.transform='scale('+s+')';",
  '  }',
  "  function filterAnnotations(){",
  "    var inDoc=layout&&layout.getAttribute('data-view')==='doc'; var allowed={};",
  "    var id=stack[stack.length-1]; allowed[id]=true;",
  "    var specPages=specData&&specData.prototype&&specData.prototype.pages||[];",
  "    for(var i=0;i<specPages.length;i++){var sp=specPages[i];if(sp.id===id){(sp.elements||[]).forEach(function(el){allowed[el.id]=true});break}}",
  "    var shown=0; cards.forEach(function(c){",
  "      var scope=c.getAttribute('data-anno-scope');",
  "      var hit;",
  "      if(c.getAttribute('data-anno-orphan')==='true') hit=true;",
  "      else if(scope==='document') hit=inDoc;",
  "      else hit=!inDoc&&!!allowed[c.getAttribute('data-anno-jump')];",
  "      c.hidden=!hit; if(hit)shown++",
  "    });",
  "    if(annoCount) annoCount.textContent=String(shown);",
  '  }',
  '  function render(){',
  "    Object.keys(pages).forEach(function(id){pages[id].classList.remove('active')});",
  "    // 非叠加页只显示栈底那一页，叠加页（弹窗/抽屉）按栈顺序叠上去",
  "    stack.forEach(function(id,i){if(pages[id]) pages[id].classList.add('active')});",
  "    var top=stack[0]; tabs.forEach(function(b){b.classList.toggle('active', b.getAttribute('data-goto')===top)});",
  '    fitPage();',
  '    filterAnnotations();',
  '  }',
  "  function nav(id){if(!pages[id])return; if(isOverlay(id)) stack.push(id); else { if(stack[0]!==id) history.push(stack[0]); stack=[id]; basePage=id } render()}",
  "  function back(){if(stack.length>1) {stack.pop()} else if(history.length) {var prev=history.pop(); stack=[prev]; basePage=prev} else {stack=[start]; basePage=start} render()}",
  "  var specData=null; try{var sd=document.getElementById('spec-data');if(sd)specData=JSON.parse(sd.textContent||'{}')}catch(e){}",
  "  function jumpTo(id){",
  "    if(!id||!specData||!specData.prototype) return;",
  "    var ps=specData.prototype.pages||[]; var tp=null;",
  "    for(var i=0;i<ps.length&&!tp;i++){var p=ps[i]; if(p.id===id){tp=p;break} var es=p.elements||[]; for(var j=0;j<es.length;j++){if(es[j].id===id){tp=p;break}}}",
  "    if(tp){ setView('proto'); nav(tp.id); var el=document.getElementById(id); if(el){el.classList.add('anno-hl'); setTimeout(function(){el.classList.remove('anno-hl')},2500)} return }",
  "    setView('doc'); var b=document.getElementById(id); if(b&&b.scrollIntoView) b.scrollIntoView({block:'center'})",
  "  }",
  "  function setView(v){",
  "    if(!layout||(v!=='proto'&&v!=='doc')) return;",
  "    layout.setAttribute('data-view', v);",
  "    var btns=document.querySelectorAll('[data-view-btn]'); for(var i=0;i<btns.length;i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-view-btn')===v);",
  "    if(v==='proto') fitPage();",
  '    filterAnnotations();',
  '  }',
  '  function setFs(on, gesture){',
  "    if(on) setView('proto');",
  '    on=!!on; root.classList.toggle(\'proto-fs\', on); if(document.body) document.body.classList.toggle(\'proto-fs\', on);',
  "    var exit=root.querySelector('[data-proto-fs-exit]'); if(exit) exit.hidden=!on;",
  "    var hb=document.getElementById('btn-fullscreen'); if(hb) hb.textContent=on?'退出全屏':'全屏预览';",
  '    fitPage();',
  '    if(!gesture) return; // 自动预览仅应用样式，真实全屏需用户手势（避免浏览器拦截报错）',
  '    try{',
  "      if(on){ if(!document.fullscreenElement&&document.documentElement.requestFullscreen){var p=document.documentElement.requestFullscreen(); if(p&&p.catch)p.catch(function(){})} }",
  "      else if(document.fullscreenElement&&document.exitFullscreen){var q=document.exitFullscreen(); if(q&&q.catch)q.catch(function(){})}",
  '    }catch(e){}',
  '  }',
  "  function toggleFs(){setFs(!root.classList.contains('proto-fs'), true)}",
  '  root.addEventListener(\'click\', function(e){',
  "    var b=e.target.closest('[data-proto-back]'); if(b){back(); return}",
  "    var r=e.target.closest('[data-proto-reset]'); if(r){stack=[start]; basePage=start; history=[]; render(); return}",
  "    var x=e.target.closest('[data-proto-fs-exit]'); if(x){setFs(false, true); return}",
  "    var g=e.target.closest('[data-goto]'); if(g){setView('proto'); nav(g.getAttribute('data-goto')); return}",
  "    // 地图下钻：点区域进入子地图，点「返回」回到上级地图",
  "    var backEl=e.target.closest('[data-drill-back]'); if(backEl){ drillBack(backEl.closest('.map-drill')); return }",
  "    var rg=e.target.closest('[data-drill]'); if(rg){ drillTo(rg.closest('.map-drill'), rg.getAttribute('data-drill')); return }",
  "    var t=e.target.closest('[data-link]'); if(t){var v=t.getAttribute('data-link'); if(v==='back') back(); else if(v==='close') back(); else if(v.indexOf('page:')===0) nav(v.slice(5)); e.preventDefault()}",
  '  });',
  "  function drillTo(box, key){",
  "    if(!box||!key) return;",
  "    var tpl=box.querySelector('template[data-map-template=\"'+key+'\"]'); if(!tpl) return;",
  "    var stage=box.querySelector('.map-drill-stage'); var name=box.querySelector('.map-drill-name');",
  "    if(!stage) return;",
  "    if(!box.getAttribute('data-origin-html')){ box.setAttribute('data-origin-html', stage.innerHTML); box.setAttribute('data-origin-label', name?name.textContent:'') }",
  "    stage.innerHTML=tpl.innerHTML;",
  "    var label=tpl.getAttribute('data-map-label')||key;",
  "    if(name) name.textContent=label;",
  "    var backBtn=box.querySelector('.map-drill-back'); if(backBtn) backBtn.hidden=false;",
  "  }",
  "  function drillBack(box){",
  "    if(!box) return;",
  "    var origin=box.getAttribute('data-origin-html'); if(origin==null) return;",
  "    var stage=box.querySelector('.map-drill-stage'); if(stage) stage.innerHTML=origin;",
  "    var label=box.getAttribute('data-origin-label');",
  "    box.removeAttribute('data-origin-html'); box.removeAttribute('data-origin-label');",
  "    var name=box.querySelector('.map-drill-name'); if(name) name.textContent=label||box.getAttribute('data-map-key')||'';",
  "    if(!box.getAttribute('data-map-parent')){ var btn=box.querySelector('.map-drill-back'); if(btn) btn.hidden=true }",
  "  }",
  "  if(layout){",
  "    document.addEventListener('click', function(e){",
  "      var vb=e.target.closest('[data-view-btn]'); if(vb){setView(vb.getAttribute('data-view-btn')); window.scrollTo(0,0); return}",
  "      var dl=e.target.closest('[data-view-link]'); if(dl){setView(dl.getAttribute('data-view-link'))}",
  "      // 文档章节里的「对应原型」按钮在 #proto 之外，必须在这里处理跳转",
  "      var dg=e.target.closest('[data-goto]'); if(dg&&(!root.contains(dg))){setView('proto'); nav(dg.getAttribute('data-goto')); return}",
  "      var pj=e.target.closest('[data-page-jump]'); if(pj){setView('proto'); nav(pj.getAttribute('data-page-jump')); return}",
  "      var aj=e.target.closest('[data-anno-jump]'); if(aj){jumpTo(aj.getAttribute('data-anno-jump')); return}",
  '    });',
  '  }',
  "  var hb=document.getElementById('btn-fullscreen'); if(hb) hb.addEventListener('click', toggleFs);",
  "  window.addEventListener('resize', fitPage);",
  "  window.addEventListener('fullscreenchange', function(){ if(root.classList.contains('proto-fs')&&!document.fullscreenElement) setFs(false) });",
  "  window.addEventListener('keydown', function(e){ if(e.key==='Escape'&&root.classList.contains('proto-fs')) setFs(false) });",
  "  function applyHash(){var h=(location.hash||'').replace('#',''); if(!h) return; if(h==='proto'){setView('proto');return} if(document.getElementById(h)) setView('doc')}",
  "  if(layout) setView(layout.getAttribute('data-view')||'proto');",
  '  render();',
  "  window.addEventListener('hashchange', applyHash);",
  '  applyHash();',
  "  if(location.search&&location.search.indexOf('preview')>=0) setFs(true);",
  '})();',
].join('\n')

const STATIC_STYLE = [
  ':root{--bg:#f6f7f9;--card:#fff;--ink:#1f2430;--muted:#6b7280;--line:#e3e6ec;--accent:#3b6ef5;--blocker:#dc2626;--major:#ea8a04;--minor:#6b7280}',
  '*{box-sizing:border-box}',
  'body{margin:0;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink);background:var(--bg)}',
  '.doc-head{padding:24px 32px;border-bottom:1px solid var(--line);background:var(--card);position:relative}',
  '.doc-head h1{margin:0;font-size:24px}',
  '.doc-head .meta{color:var(--muted);font-size:13px;margin-top:4px}',
  '.doc-btn{position:absolute;right:24px;top:28px;border:1px solid var(--line);background:#fff;border-radius:8px;padding:6px 12px;cursor:pointer;font:inherit}',
  '.doc-btn:hover{background:#eef1f7}',
  '.layout{display:grid;grid-template-columns:200px minmax(0,1fr) 340px;gap:0;align-items:start}',
  '.layout.has-viewbar{height:calc(100vh - 150px);min-height:520px}',
  '.layout.has-viewbar .doc{height:100%;overflow:auto}',
  '.view-proto{height:100%;display:flex;flex-direction:column}',
  '.view-proto .proto{height:100%;min-height:0;display:flex;flex-direction:column;margin:0}',
  '.outline{position:sticky;top:0;padding:20px 16px;font-size:13px;border-right:1px solid var(--line);height:100vh;overflow:auto}',
  '.outline a{display:block;color:var(--muted);text-decoration:none;padding:4px 8px;border-radius:6px;margin-bottom:2px}',
  '.outline a:hover{background:#eef1f7;color:var(--ink)}',
  '.viewbar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:8px;height:46px;padding:0 20px;background:var(--card);border-bottom:1px solid var(--line)}',
  '.vb-btn{border:1px solid var(--line);background:#fff;border-radius:8px;padding:5px 16px;cursor:pointer;font:inherit;font-weight:600;color:var(--muted)}',
  '.vb-btn:hover{background:#eef1f7;color:var(--ink)}',
  '.vb-btn.active{background:var(--accent);color:#fff;border-color:var(--accent)}',
  '.vb-hint{color:var(--muted);font-size:12px;margin-left:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.view{display:block}',
  '.layout[data-view="proto"] .view-doc{display:none}',
  '.layout[data-view="doc"] .view-proto{display:none}',
  '.ol-group{margin-bottom:16px}',
  '.ol-head{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 8px 6px}',
  '.layout.has-viewbar .outline,.layout.has-viewbar .annos{top:46px;height:calc(100vh - 46px)}',
  '.doc{padding:28px 36px 120px;min-width:0;overflow:auto}',
  '.sec{margin-bottom:36px;position:relative}',
  '.sec>h2{font-size:18px;border-left:3px solid var(--accent);padding-left:10px;margin:0 0 12px}',
  '.sec-pages{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:14px 0 0;font-size:12px;color:var(--muted)}',
  '.sec-page-link{border:1px solid var(--line);background:#fff;border-radius:14px;padding:2px 10px;font:inherit;font-size:12px;color:var(--accent);cursor:pointer}',
  '.sec-page-link:hover{background:#eef1f7}',
  '.md{font-size:14px;line-height:1.75;color:var(--ink)}',
  '.md>p{white-space:pre-wrap;margin:10px 0}',
  '.md h1{font-size:22px;margin:20px 0 10px}.md h2{font-size:19px;margin:18px 0 8px}.md h3{font-size:16px;margin:16px 0 6px}',
  '.md h4,.md h5,.md h6{font-size:14px;margin:14px 0 6px}',
  '.md ul,.md ol{margin:8px 0;padding-left:24px}.md li{margin:3px 0}',
  '.md code{background:#f2f4f8;border-radius:4px;padding:1px 5px;font:12px/1.6 ui-monospace,Menlo,Consolas,monospace}',
  '.md-code{background:#f2f4f8;border:1px solid var(--line);border-radius:6px;padding:10px 12px;overflow:auto;font:12px/1.6 ui-monospace,Menlo,Consolas,monospace}',
  '.md-code code{background:none;padding:0}',
  '.md blockquote{margin:12px 0;padding:6px 12px;border-left:3px solid var(--accent);background:#f5f8ff;color:#4b5563}',
  '.md blockquote p{margin:4px 0}',
  '.md img.md-img{max-width:100%;border-radius:8px;display:block;margin:8px 0}',
  '.md a{color:var(--accent)}',
  '.md-table{overflow:auto;margin:10px 0}',
  '.md table{border-collapse:collapse;width:100%;font-size:13px}',
  '.md th,.md td{border:1px solid var(--line);padding:6px 8px;text-align:left}',
  '.md th{background:#f2f4f8}',
  'hr{border:0;border-top:1px solid var(--line);margin:16px 0}',
  '.pin{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;border-radius:9px;color:#fff;font-size:11px;font-weight:700;margin-left:8px;vertical-align:middle;cursor:default;position:relative;z-index:2}',
  '.pin-blocker{background:var(--blocker)}.pin-major{background:var(--major)}.pin-minor{background:var(--minor)}',
  '.proto{margin:0 0 36px}',
  '.proto-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;flex:0 0 auto}',
  '.proto-label{font-weight:700;color:var(--accent)}',
  '.proto-tabs{display:flex;gap:6px;flex-wrap:wrap}',
  '.proto-tab{border:1px solid var(--line);background:#fff;border-radius:7px;padding:4px 10px;cursor:pointer;font:inherit}',
  '.proto-tab.active{background:var(--accent);color:#fff;border-color:var(--accent)}',
  '.proto-btn{border:1px solid var(--line);background:#fff;border-radius:7px;padding:4px 10px;cursor:pointer;font:inherit}',
  '.proto-count{color:var(--muted);font-size:12px}',
  '.proto-viewport{overflow:auto;border:1px solid var(--line);border-radius:10px;background:#e9edf4;max-height:none;flex:1 1 auto;min-height:240px;display:flex;align-items:center;justify-content:center;padding:16px;transition:background .15s}',
  '.proto-fit{position:relative;transform-origin:top left}',
  '.proto-stage{position:relative;transform-origin:top left}',
  '.proto-page{position:relative;display:none;overflow:hidden}',
  '.proto-page[data-present="page"].active{display:block}',
  '.proto-page[data-present="modal"],.proto-page[data-present="drawer-right"],.proto-page[data-present="drawer-left"]{position:absolute;left:0;top:0;width:100%!important;height:100%!important;z-index:20;background:rgba(15,23,42,.45)}',
  '.proto-page[data-present="modal"] .page-inner{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:12px;box-shadow:0 18px 50px rgba(15,23,42,.35);overflow:auto;max-width:96%;max-height:92%}',
  '.proto-page[data-present="drawer-right"] .page-inner{position:absolute;right:0;top:0;height:100%!important;max-width:100%;box-shadow:-18px 0 50px rgba(15,23,42,.32);overflow:auto;animation:proto-drawer-right .22s ease-out}',
  '.proto-page[data-present="drawer-left"] .page-inner{position:absolute;left:0;top:0;height:100%!important;max-width:100%;box-shadow:18px 0 50px rgba(15,23,42,.32);overflow:auto;animation:proto-drawer-left .22s ease-out}',
  '@keyframes proto-drawer-right{from{transform:translateX(100%)}to{transform:translateX(0)}}',
  '@keyframes proto-drawer-left{from{transform:translateX(-100%)}to{transform:translateX(0)}}',
  '.proto-page[data-overlay="true"].active{display:block}',
  '#proto.proto-fs{position:fixed;inset:0;z-index:1000;margin:0;background:#0f172a;display:flex;flex-direction:column;padding:0}',
  'body.proto-fs{overflow:hidden}',
  '#proto.proto-fs .proto-bar{margin:0;padding:10px 16px;background:#111c2e;border-bottom:1px solid #1e2b40;flex:0 0 auto}',
  '#proto.proto-fs .proto-label{color:#93c5fd}',
  '#proto.proto-fs .proto-tab{background:#1b2942;color:#e6edf7;border-color:#2b3d5c}',
  '#proto.proto-fs .proto-tab.active{background:var(--accent);color:#fff;border-color:var(--accent)}',
  '#proto.proto-fs .proto-btn{background:#1b2942;color:#e6edf7;border-color:#2b3d5c}',
  '#proto.proto-fs .proto-btn:hover{background:#243553}',
  '#proto.proto-fs .proto-count{color:#8fb2e0}',
  '#proto.proto-fs .proto-viewport{flex:1;width:100%;border:0;border-radius:0;background:#0f172a;max-height:none;align-items:center}',
  '.page-inner{position:relative;width:100%;height:100%}',
  '.el{overflow:hidden}',
  '.el.linked{cursor:pointer}',
  '.el.linked:hover{outline:2px solid var(--accent);outline-offset:-2px}',
  '.hotspot{position:absolute;z-index:5;cursor:pointer;background:transparent;border:1px dashed transparent}',
  '.hotspot:hover{border-color:var(--accent);background:rgba(59,110,245,.07)}',
  '.el.anno-hl{outline:3px solid var(--accent);outline-offset:2px;box-shadow:0 0 0 6px rgba(59,110,245,.18)}',
  '.el>.pin{position:absolute;margin:0;transform:translate(-50%,-50%)}',
  '.annos{padding:20px 16px 60px;border-left:1px solid var(--line);height:100vh;overflow:auto;position:sticky;top:0;background:var(--card)}',
  '.annos h2{font-size:15px;margin:0 0 12px}',
  '.anno{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;cursor:pointer}',
  '.anno-blocker{border-left:4px solid var(--blocker)}.anno-major{border-left:4px solid var(--major)}.anno-minor{border-left:4px solid var(--minor)}',
  '.anno header{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px}',
  '.badge{padding:1px 6px;border-radius:10px;color:#fff;font-weight:700;font-size:11px}',
  '.badge-blocker{background:var(--blocker)}.badge-major{background:var(--major)}.badge-minor{background:var(--minor)}',
  '.cat{color:var(--accent);font-weight:600}.scope{color:var(--muted);font-size:11px;border:1px solid var(--line);border-radius:8px;padding:0 5px}.status{color:var(--muted)}.status-resolved{color:#0a7a3d}.status-wontfix{color:#9aa4b2}',
  '.orphan{color:var(--blocker);font-size:11px}',
  '.anno-page{display:inline-block;margin-top:6px;border:1px solid #cfdcff;background:#eef3ff;color:var(--accent);border-radius:12px;padding:1px 8px;font:inherit;font-size:11px;cursor:pointer}',
  '.anno-page:hover{background:#e0e9ff}',
  '.anno[hidden]{display:none}',
  '.anno-visible{font-weight:700;color:var(--accent)}',
  '.anno .target{color:var(--muted);font-size:12px;margin:6px 0 2px}',
  '.anno .text{margin:2px 0}',
  '.replies{list-style:none;margin:6px 0 0;padding:0}',
  '.reply{border-top:1px dashed var(--line);padding:6px 0;font-size:13px}',
  '.reply-meta{display:block;color:var(--muted);font-size:11px}',
  '@media(max-width:1000px){.layout{grid-template-columns:1fr}.outline,.annos{position:static;height:auto;border:0}}',
].join('\n')

/**
 * 渲染只读单文件静态页面（原型预览 + 文档内容 + 目录部件 + 批注）。
 * @param {object} spec
 * @param {{catalog?:Map<string,object>|object[],resolveSrc?:(src:string)=>string}} [options]
 */
export function renderStaticHtml(spec, options) {
  const opts = options || {}
  let catalog = opts.catalog
  if (Array.isArray(catalog)) {
    catalog = new Map(catalog.map((item) => [item.id, item]))
  }
  const resolveSrc = opts.resolveSrc
  const safeSpec = spec && typeof spec === 'object' ? spec : makeSkeleton()
  const sections = Array.isArray(safeSpec.sections) ? safeSpec.sections : []
  const pages = prototypePages(safeSpec)
  const pageNameById = new Map(pages.map((page) => [page.id, page.name || page.id]))
  const { items, orphans, counts } = buildAnnotations(safeSpec)

  const docAnnosByTarget = new Map()
  const protoAnnosByTarget = new Map()
  for (const annotation of items) {
    const bucket = annotation.scope === 'document' ? docAnnosByTarget : protoAnnosByTarget
    const key = annotation.targetId
    if (!bucket.has(key)) bucket.set(key, [])
    bucket.get(key).push(annotation)
  }

  const docOutlineHtml = sections
    .map((section, index) => `<a href="#${escapeHtml(section.id)}" data-view-link="doc">${index + 1}. ${escapeHtml(section.title || '未命名章节')}</a>`)
    .join('')
  const outlineHtml = sections.length
    ? `<div class="ol-group ol-doc"><div class="ol-head">文档章节</div>${docOutlineHtml}</div>`
    : ''

  const docHtml = sections
    .map((section) => {
      const markdownHtml = renderMarkdown(section.markdown || '', {
        resolveImage: (src) => (typeof resolveSrc === 'function' ? resolveSrc(src) : src),
      })
      const linked = (Array.isArray(section.pageIds) ? section.pageIds : []).filter((id) => pageNameById.has(id))
      const linkedHtml = linked.length
        ? `<div class="sec-pages">对应原型：${linked.map((id) => `<button class="sec-page-link" type="button" data-goto="${escapeHtml(id)}">${escapeHtml(pageNameById.get(id))}</button>`).join('')}</div>`
        : ''
      return `<section class="sec" id="${escapeHtml(section.id)}"><h2>${escapeHtml(section.title || '未命名章节')}${renderPins(section.id, docAnnosByTarget)}</h2><div class="md">${markdownHtml}</div>${linkedHtml}</section>`
    })
    .join('')

  const protoHtml = renderPrototype(safeSpec, protoAnnosByTarget, catalog, resolveSrc)
  const cardsHtml = items.map(renderAnnotationCard).join('')
  const orphansHtml = orphans.length ? `<h3 class="orphan-title">孤立批注（锚点已删除）</h3>${orphans.map(renderAnnotationCard).join('')}` : ''

  const hasProto = !!protoHtml
  const hasDoc = sections.length > 0
  const defaultView = hasProto ? 'proto' : 'doc'
  const viewbarHtml = hasProto && hasDoc
    ? [
        '<div class="viewbar" role="tablist">',
        `<button class="vb-btn${defaultView === 'proto' ? ' active' : ''}" type="button" role="tab" data-view-btn="proto">原型</button>`,
        `<button class="vb-btn${defaultView === 'doc' ? ' active' : ''}" type="button" role="tab" data-view-btn="doc">文档</button>`,
        '<span class="vb-hint">「原型」可点击跳转；「文档」阅读章节正文</span>',
        '</div>',
      ].join('')
    : ''

  const meta = safeSpec.meta || {}
  const specJson = jsonForScript(safeSpec)
  const rulesJson = jsonForScript(buildAnnotationRules())
  const runtime = protoHtml ? `<script>${PROTOTYPE_RUNTIME}</script>` : ''

  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(meta.title || '需求规格')}</title>`,
    `<style>${STATIC_STYLE}</style>`,
    '<noscript><style>.view-doc,.view-proto,.ol-doc{display:block!important}</style></noscript>',
    '</head>',
    '<body>',
    '<header class="doc-head">',
    `<h1>${escapeHtml(meta.title || '需求规格')}</h1>`,
    `<div class="meta">版本 ${escapeHtml(meta.version || '')} · 更新于 ${escapeHtml(meta.updatedAt || '')} · 原型 ${pages.length} 页 · 批注 ${counts.total} 条（孤立 ${counts.orphans}）</div>`,
    '<button class="doc-btn" id="btn-fullscreen" type="button">全屏预览</button>',
    '</header>',
    viewbarHtml,
    `<div class="layout${viewbarHtml ? ' has-viewbar' : ''}" data-view="${defaultView}">`,
    `<nav class="outline">${outlineHtml}</nav>`,
    `<main class="doc"><div class="view view-proto">${protoHtml}</div><div class="view view-doc">${docHtml}</div></main>`,
    `<aside class="annos"><h2>批注清单（<span class="anno-visible">${counts.total}</span> / ${counts.total}）</h2><div class="anno-list">${cardsHtml}${orphansHtml}</div></aside>`,
    '</div>',
    `<script id="spec-data" type="application/json">${specJson}</script>`,
    `<script id="annotation-rules" type="application/json">${rulesJson}</script>`,
    runtime,
    '</body>',
    '</html>',
  ].join('\n')
}
