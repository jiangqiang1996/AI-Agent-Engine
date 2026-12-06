/**
 * 路径与工作区（零依赖）
 *
 * 约定（唯一产物根）：
 *   <项目根>/ae/spec/                         需求规格根
 *     .editor/                                编辑器工具（项目级，一份，装一次）
 *     <YYYYMMDD>/<需求名>/                    需求工作区（纯内容）
 *       spec.json  docs/  assets/  catalog/  dist/
 *
 * 技能名 / slug 一律从脚本或编辑器自身位置推导，不在代码与产物里写死任何绝对路径。
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 产物根目录名（与仓库约定一致） */
export const AE_ROOT_DIR = 'ae'

/** 编辑器工具目录名（项目级） */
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
    specPath: join(dir, 'spec.json'),
    docsDir: join(dir, 'docs'),
    assetsDir: join(dir, 'assets'),
    catalogDir: join(dir, 'catalog'),
    distDir: join(dir, 'dist'),
    tmpDir: join(dir, 'tmp'),
  }
}

function requireSlug(value) {
  const slug = String(value == null ? '' : value).trim()
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(`工作区 slug 非法：${slug || '(空)'}`)
  }
  return slug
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
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 64)
  if (!slug) return 'spec'
  return RESERVED_DIR_NAMES.test(slug) ? `${slug}-req` : slug
}

/** 编辑器工具目录：<项目根>/ae/spec/.editor */
export function editorDirFor(projectRoot, slug) {
  return join(resolve(projectRoot), AE_ROOT_DIR, requireSlug(slug), EDITOR_DIR_NAME)
}

/**
 * 解析编辑器上下文：从 <项目根>/ae/spec/.editor 位置推导 slug / 工作区，再叠加 .editor.json 的 date / name。
 * 不读技能目录，也不依赖任何绝对路径配置。
 */
export function editorContext(editorDir) {
  const editor = resolve(editorDir)
  const specRoot = dirname(editor)
  if (basename(editor) !== EDITOR_DIR_NAME) {
    throw new Error(`编辑器目录必须是 <项目根>/ae/spec/${EDITOR_DIR_NAME}，实际：${editor}`)
  }
  if (basename(dirname(specRoot)) !== AE_ROOT_DIR) {
    throw new Error(`编辑器目录不在 <项目根>/${AE_ROOT_DIR}/<slug>/${EDITOR_DIR_NAME} 层级：${editor}`)
  }
  const slug = basename(specRoot)
  const projectRoot = resolve(specRoot, '..', '..')
  const configPath = join(editor, '.editor.json')
  if (!existsSync(configPath)) {
    throw new Error(`缺少 ${configPath}，请先运行 scripts/spec.mjs editor --date ... --name ...`)
  }
  const config = parseSpecJson(readFileSync(configPath, 'utf8'))
  if (!config || typeof config !== 'object' || !config.date || !config.name) {
    throw new Error('.editor.json 缺少 date / name，请重新运行 editor 初始化')
  }
  const workspace = workspaceDirs(projectRoot, { slug, date: config.date, name: config.name })
  return { editorDir: editor, projectRoot, slug, date: workspace.date, name: workspace.name, workspace }
}

/** 原子写单个文本文件：先写同目录临时文件再 rename */
export function atomicWriteText(filePath, content) {
  const dir = dirname(filePath)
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
  return full === base || full.startsWith(base + sep)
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
