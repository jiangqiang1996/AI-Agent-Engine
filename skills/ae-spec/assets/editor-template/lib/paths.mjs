/**
 * 路径与工作区（零依赖）
 *
 * 约定（唯一产物根）：
 *   <项目根>/ae/spec/                         需求规格根
 *     <YYYYMMDD>/<需求名>/                    需求工作区
 *       .editor/                              需求级编辑器（可运行，随需求演进）
 *       spec.json  docs/  assets/  catalog/  dist/
 *
 * 技能名 / slug 一律从脚本或编辑器自身位置推导，不在代码与产物里写死任何绝对路径。
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 产物根目录名（与仓库约定一致） */
export const AE_ROOT_DIR = 'ae'

/** 编辑器目录名（位于需求工作区内） */
export const EDITOR_DIR_NAME = '.editor'

/** 从技能根目录名推导 slug：skills/ae-spec → spec */
export function skillSlugOf(dir) {
  const name = basename(resolve(dir))
  if (!/^ae-[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    throw new Error(`无法从目录名推导技能名（预期 ae-xxx）：${name}`)
  }
  return name.slice(3)
}

/** 从 scripts/<name>.mjs 的 URL 推导 slug */
export function skillSlugFromScript(scriptUrl) {
  const scriptDir = dirname(fileURLToPath(scriptUrl))
  return skillSlugOf(dirname(scriptDir))
}

/** 规格目录：<项目根>/ae/spec/<YYYYMMDD>/<需求名>/ */
export function workspaceDirs(projectRoot, options = {}) {
  const root = resolve(projectRoot)
  const slug = requireSlug(options.slug)
  const date = normalizeWorkspaceDate(options.date, options.now)
  const name = normalizeWorkspaceName(options.name)
  const dir = join(root, AE_ROOT_DIR, slug, date, name)
  return {
    root,
    slug,
    date,
    name,
    dir,
    editorDir: join(dir, EDITOR_DIR_NAME),
    specPath: join(dir, 'spec.json'),
    docsDir: join(dir, 'docs'),
    assetsDir: join(dir, 'assets'),
    catalogDir: join(dir, 'catalog'),
    distDir: join(dir, 'dist'),
  }
}

function requireSlug(value) {
  const slug = String(value == null ? '' : value).trim()
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(`工作区 slug 非法：${slug || '(空)'}`)
  }
  if (slug.length > 64) throw new Error(`工作区 slug 不能超过 64 字符：${slug}`)
  return slug
}

/** 日期输入：YYYYMMDD 或 YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD（必须补零） */
const DATE_INPUT = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})$/

/**
 * 日期层：必须是真实存在的日历日期，统一成 YYYYMMDD。
 * 只认完整日期写法，不从任意字符串里抠数字（`abc20260101`、`20261332` 都直接报错）。
 */
export function normalizeWorkspaceDate(value, now = new Date()) {
  if (value == null || value === '') return todayStamp(now)
  const match = DATE_INPUT.exec(String(value).trim())
  if (!match) {
    throw new Error(`日期层必须是 YYYYMMDD（如 20261128），收到：${value}`)
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`日期不存在：${value}（需要 YYYYMMDD 形式的真实日期）`)
  }
  return `${match[1]}${match[2]}${match[3]}`
}

/** 当天日期戳（本地时区） */
export function todayStamp(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

/** Windows 保留设备名（不能直接用作目录名 / 文件名，带扩展名也不行） */
const RESERVED_DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/**
 * 是否是 Windows 保留设备名。
 * Windows 把「设备名 + 任意扩展名」都视为设备：`con`、`con.txt`、`aux.1` 都不能创建。
 */
export function isWindowsReservedName(value) {
  const base = String(value == null ? '' : value)
    .split('.')[0]
    .trim()
    .replace(/[ .]+$/g, '')
  return RESERVED_DEVICE_NAME.test(base)
}

/** 给保留设备名加后缀；后缀插在扩展名之前（`con.txt` → `con-req.txt`） */
export function avoidWindowsReservedName(value, suffix = '-x') {
  const name = String(value == null ? '' : value)
  if (!isWindowsReservedName(name)) return name
  const dot = name.indexOf('.')
  return dot < 0 ? `${name}${suffix}` : `${name.slice(0, dot)}${suffix}${name.slice(dot)}`
}

/**
 * 需求名：保留中文等 Unicode 字母/数字，只把路径分隔符、控制字符与 Windows 非法字符替换成 `-`。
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
  // 按码点截断：直接 slice 可能把代理对切成半个字符，留下非法文件名
  const capped = Array.from(slug)
    .slice(0, 64)
    .join('')
    // 先截断再去掉首尾的 `-` / `.`：截断可能刚好留下尾部标点
    .replace(/^[-.]+|[-.]+$/g, '')
  if (!capped) return 'spec'
  return avoidWindowsReservedName(capped, '-req')
}

/**
 * 解析编辑器上下文：编辑器位于 <项目根>/ae/<slug>/<YYYYMMDD>/<需求名>/.editor，
 * 工作区就是它的父目录；slug、日期、需求名全部从路径推导，不依赖额外配置文件。
 */
export function editorContext(editorDir) {
  const editor = resolve(editorDir)
  if (basename(editor) !== EDITOR_DIR_NAME) {
    throw new Error(`编辑器目录名必须是 ${EDITOR_DIR_NAME}，实际：${editor}`)
  }
  const workspaceDir = dirname(editor)
  const date = basename(dirname(workspaceDir))
  if (!/^\d{8}$/.test(date)) {
    throw new Error(`编辑器不在 <项目根>/ae/<slug>/<YYYYMMDD>/<需求名>/${EDITOR_DIR_NAME} 层级：${editor}`)
  }
  const slugRoot = resolve(workspaceDir, '..', '..')
  const aeRoot = resolve(slugRoot, '..')
  if (basename(aeRoot) !== AE_ROOT_DIR) {
    throw new Error(`编辑器不在 <项目根>/${AE_ROOT_DIR}/<slug>/${date}/<需求名>/${EDITOR_DIR_NAME} 层级：${editor}`)
  }
  const slug = requireSlug(basename(slugRoot))
  const name = basename(workspaceDir)
  const projectRoot = resolve(aeRoot, '..')
  const workspace = workspaceDirs(projectRoot, { slug, date, name })
  if (workspace.dir !== workspaceDir) {
    throw new Error(`工作区目录名不规范（应为 ${basename(workspace.dir)}）：${workspaceDir}`)
  }
  return { editorDir: editor, projectRoot, slug, date, name, workspace }
}

/**
 * 确保目录里的 `.js` 按 ESM 解析。
 * Node 用最近的 package.json 决定模块类型；工作区 catalog/ 在用户项目里，
 * 不能假定用户项目是 `type: module`，所以在目录内放一个最小标记。
 */
export function ensureEsmPackage(dir) {
  const file = join(dir, 'package.json')
  if (existsSync(file)) {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'))
      if (data && data.type === 'module') return file
      // 目录模块必须是 ESM：保留用户其它字段，只补 type
      writeFileSync(file, `${JSON.stringify({ ...(data || {}), type: 'module' }, null, 2)}\n`)
    } catch {
      // 坏 JSON 不覆盖：交给加载器报出原始错误
    }
    return file
  }
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`)
  return file
}

/** 原子写单个文本文件：先写同目录临时文件再 rename */
export function atomicWriteText(filePath, content) {  const dir = dirname(filePath)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
  writeFileSync(tmp, content)
  try {
    renameSync(tmp, filePath)
  } catch (error) {
    try {
      rmSync(tmp, { force: true })
    } catch {
      /* 清理失败不掩盖原始错误 */
    }
    throw error
  }
  return filePath
}

/**
 * 目标是否位于目录内（含目录自身）。
 * 用于素材内联、文档写入等所有「用户可控路径」的安全校验。
 */
export function isInside(root, target) {
  const base = resolve(root)
  const full = resolve(target)
  // Windows 路径大小写不敏感：C:\WS 与 c:\ws\a.png 是同一个位置
  const fold = process.platform === 'win32' ? (value) => value.toLowerCase() : (value) => value
  const baseKey = fold(base)
  const fullKey = fold(full)
  return fullKey === baseKey || fullKey.startsWith(baseKey + sep)
}

/** 两个路径是否指向同一位置（Windows 下忽略大小写） */
export function samePath(left, right) {
  const fold = process.platform === 'win32' ? (value) => value.toLowerCase() : (value) => value
  return fold(resolve(String(left))) === fold(resolve(String(right)))
}

/**
 * 解析路径的真实位置：已有的祖先目录走 realpath（解开符号链接 / junction），
 * 尚不存在的尾段按字面拼回。用于在路径不存在时也能做越界判断。
 */
function realPathLoose(target) {
  const full = resolve(String(target))
  const missing = []
  let current = full
  for (;;) {
    try {
      const real = realpathSync(current)
      return missing.length ? join(real, ...missing.reverse()) : real
    } catch {
      const parent = dirname(current)
      if (parent === current) return full
      missing.push(basename(current))
      current = parent
    }
  }
}

/**
 * 真实路径层面的包含判断：符号链接 / junction 指到工作区外时不算在内。
 * 与 isInside 一样，目录自身算在内。
 */
export function isInsideReal(root, target) {
  try {
    return isInside(realPathLoose(root), realPathLoose(target))
  } catch {
    return false
  }
}

/**
 * 产物文件名安全化：替换路径非法字符、按码点截断、去掉首尾标点，空值回退。
 * 按码点截断避免把代理对切成半个字符。
 */
export function artifactName(value, fallback = 'spec', max = 48) {
  const text = Array.from(
    String(value == null ? '' : value).replace(/[\\/:*?"<>|\s]+/g, '-'),
  )
    .slice(0, Math.max(1, Number(max) || 48))
    .join('')
    .replace(/^[-.]+|[-.]+$/g, '')
  return avoidWindowsReservedName(text || String(fallback == null || fallback === '' ? 'spec' : fallback), '-spec')
}

let idSequence = 0

/** 生成唯一 id（章节 / 页面 / 元素 / 批注共用一套 id 空间） */
export function makeId(prefix = 'id') {
  idSequence += 1
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 7)
  return `${prefix}-${stamp}-${idSequence.toString(36)}${rand}`
}

/** 解析规格 JSON。容忍 UTF-8 BOM：Windows 上的文本工具可能写入 BOM。 */
export function parseSpecJson(text) {
  return JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''))
}
