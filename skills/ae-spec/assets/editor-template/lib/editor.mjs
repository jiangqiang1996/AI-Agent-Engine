/**
 * 安装 / 更新项目级编辑器（零依赖）
 *
 * 编辑器固定放在 <项目根>/ae/<slug>/.editor：一个项目一份、装一次；
 * 它自带 lib / catalog / src / tools，运行时不依赖技能目录，也从不写入任何本机绝对路径。
 * .editor.json 只记录当前指向哪个需求工作区（date / name）。
 */

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeSkeleton } from './model.mjs'
import { writeWorkspaceSpec } from './docs.mjs'
import { editorDirFor, workspaceDirs } from './paths.mjs'

/** 编辑器模板目录：<技能>/assets/editor-template */
export const TEMPLATE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * 初始化编辑器并指向目标工作区。
 * @param {{cwd?:string,slug:string,date:string,name:string,force?:boolean}} options
 */
export function installEditor(options = {}) {
  const cwd = resolve(options.cwd || process.cwd())
  const workspace = workspaceDirs(cwd, { slug: options.slug, date: options.date, name: options.name })
  const editorDir = editorDirFor(cwd, options.slug)
  const configPath = join(editorDir, '.editor.json')

  if (!existsSync(TEMPLATE_DIR)) throw new Error(`编辑器模板缺失：${TEMPLATE_DIR}`)
  if (existsSync(editorDir) && options.force) {
    rmSync(editorDir, { recursive: true, force: true })
  }

  mkdirSync(workspace.dir, { recursive: true })
  if (!existsSync(workspace.specPath)) {
    writeWorkspaceSpec(workspace, makeSkeleton())
  }

  if (!existsSync(editorDir)) {
    cpSync(TEMPLATE_DIR, editorDir, {
      recursive: true,
      filter: (src) => !['node_modules', 'dist'].includes(basename(src)),
    })
  }
  writeFileSync(
    configPath,
    `${JSON.stringify({ date: workspace.date, name: workspace.name }, null, 2)}\n`,
    'utf8',
  )

  return { cwd, workspace, editorDir, configPath }
}
