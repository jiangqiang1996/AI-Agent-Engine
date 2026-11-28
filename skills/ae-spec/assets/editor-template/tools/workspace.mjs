/**
 * 编辑项目的工作区定位（零依赖）。
 *
 * 目录约定：
 *   <项目根>/ae/spec/<YYYYMMDD>/<需求名>/editor/   ← 本文件所在项目
 *   <项目根>/ae/spec/<YYYYMMDD>/<需求名>/           ← 工作区（spec.json / assets / catalog / dist）
 *
 * 层级固定，全部用相对路径推导，不写死用户本机路径。
 */
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { resolveSkillDir } from './skill-dir.mjs'

/** editor 目录 → 项目根：editor/需求名/日期/spec/ae/项目根 */
const PROJECT_ROOT_DEPTH = ['..', '..', '..', '..', '..']

export function editorContext(editorDir, env = process.env) {
  const configPath = join(editorDir, '.ae-spec.json')
  if (!existsSync(configPath)) {
    throw new Error(`缺少 ${configPath}，请用 scripts/init-editor.mjs 生成编辑项目（勿手动复制模板）`)
  }
  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  if (!config.date || !config.name) {
    throw new Error('.ae-spec.json 缺少 date / name，请重新运行 scripts/init-editor.mjs')
  }
  const workspaceDir = resolve(editorDir, '..')
  if (basename(workspaceDir) !== config.name || basename(dirname(workspaceDir)) !== config.date) {
    throw new Error('.ae-spec.json 的 date / name 与所在目录层级不一致，请重新运行 scripts/init-editor.mjs')
  }
  const projectRoot = resolve(editorDir, ...PROJECT_ROOT_DEPTH)
  const skillDir = resolveSkillDir({ editorDir, skillDir: config.skillDir, env })
  return {
    editorDir,
    config,
    skillDir,
    workspaceDir,
    projectRoot,
    date: config.date,
    name: config.name,
    slug: config.slug || 'spec',
  }
}