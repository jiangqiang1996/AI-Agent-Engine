/**
 * 安装 / 继承需求级编辑器（零依赖）
 *
 * 每个需求工作区自带一份可运行的编辑器 <工作区>/.editor：
 * - 首次安装：默认从最近一个需求工作区的编辑器复制，保留上一期的二次开发成果；
 *   没有可继承的需求时用技能模板播种。
 * - 已存在：直接复用；只有 --force 才丢掉现有副本重新播种。
 * - 复制时跳过 node_modules / dist / .vite，依赖在新目录重新 npm install。
 */

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeSkeleton } from './model.mjs'
import { writeWorkspaceSpec } from './docs.mjs'
import { ensureEsmPackage, samePath, workspaceDirs } from './paths.mjs'

/** 编辑器模板目录：<技能>/assets/editor-template */
export const TEMPLATE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** 复制编辑器时跳过的目录：依赖、构建产物、缓存与版本库 */
const SKIP_COPY = new Set(['node_modules', 'dist', '.vite', '.git'])

/**
 * 在需求工作区内安装编辑器。
 * @param {{cwd?:string,slug:string,date:string,name:string,from?:string,force?:boolean}} options
 * @returns {{cwd:string,workspace:object,editorDir:string,seed:null|{type:'workspace'|'template',dir:string}}}
 */
export function installEditor(options = {}) {
  const cwd = resolve(options.cwd || process.cwd())
  const workspace = workspaceDirs(cwd, { slug: options.slug, date: options.date, name: options.name })
  const editorDir = workspace.editorDir

  if (!existsSync(TEMPLATE_DIR)) throw new Error(`编辑器模板缺失：${TEMPLATE_DIR}`)
  if (existsSync(editorDir) && options.force) {
    rmSync(editorDir, { recursive: true, force: true })
  }
  if (existsSync(editorDir) && !statSync(editorDir).isDirectory()) {
    throw new Error(`编辑器路径不是目录：${editorDir}`)
  }

  mkdirSync(workspace.dir, { recursive: true })
  // catalog/ 位于用户项目里：用目录内的 package.json 固定 .js 为 ESM，不依赖用户项目配置
  ensureEsmPackage(workspace.catalogDir)
  if (!existsSync(workspace.specPath)) {
    writeWorkspaceSpec(workspace, makeSkeleton())
  }

  let seed = null
  if (!existsSync(editorDir)) {
    seed = resolveSeed(workspace, options.from)
    mkdirSync(editorDir, { recursive: true })
    cpSync(seed.dir, editorDir, {
      recursive: true,
      filter: (src) => !SKIP_COPY.has(basename(src)),
    })
  }

  return { cwd, workspace, editorDir, seed }
}

/**
 * 选择播种来源：显式 --from > 最近一个带编辑器的需求工作区 > 技能模板。
 * @param {object} workspace 当前工作区
 * @param {string} [from] `<YYYYMMDD>/<需求名>`
 */
function resolveSeed(workspace, from) {
  if (from) {
    const [date, ...rest] = String(from).split('/')
    const name = rest.join('/')
    if (!date || !name) throw new Error('--from 需要 <YYYYMMDD>/<需求名>')
    const previous = workspaceDirs(workspace.root, { slug: workspace.slug, date, name })
    if (samePath(previous.dir, workspace.dir)) throw new Error('--from 不能指向当前工作区')
    if (!existsSync(previous.editorDir)) throw new Error(`--from 指向的工作区没有编辑器：${previous.editorDir}`)
    return { type: 'workspace', dir: previous.editorDir }
  }
  const previous = latestEditorWorkspace(workspace)
  if (previous) return { type: 'workspace', dir: previous.editorDir }
  return { type: 'template', dir: TEMPLATE_DIR }
}

/**
 * 最近一个带编辑器的需求工作区：日期倒序，同日期按编辑器修改时间倒序。
 * 返回真实存在的 `.editor` 路径；不把目录名重新规范化后再拼接，
 * 否则历史目录名与规范化结果不一致时会指向不存在的路径。
 */
function latestEditorWorkspace(workspace) {
  const slugRoot = resolve(workspace.dir, '..', '..')
  if (!existsSync(slugRoot)) return null
  const candidates = []
  for (const dateEntry of readdirSync(slugRoot, { withFileTypes: true })) {
    if (!dateEntry.isDirectory() || !/^\d{8}$/.test(dateEntry.name)) continue
    const dateDir = join(slugRoot, dateEntry.name)
    for (const nameEntry of readdirSync(dateDir, { withFileTypes: true })) {
      if (!nameEntry.isDirectory()) continue
      const dir = join(dateDir, nameEntry.name)
      if (samePath(dir, workspace.dir)) continue
      const editorDir = join(dir, '.editor')
      if (existsSync(editorDir)) candidates.push({ date: dateEntry.name, name: nameEntry.name, editorDir, mtime: statSync(editorDir).mtimeMs })
    }
  }
  candidates.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    if (a.mtime !== b.mtime) return b.mtime - a.mtime
    return b.name.localeCompare(a.name)
  })
  return candidates[0] || null
}
