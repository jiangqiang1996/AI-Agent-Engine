#!/usr/bin/env node
/**
 * 初始化需求规格编辑项目（Vue 3 设计画布 + Vite）。
 *
 * 在 <项目根>/ae/spec/<日期>/<需求名>/ 下落一份可 npm install / npm run dev 的 npm 项目；
 * 编辑结果仍写回 <工作区>/spec.json，静态导出与验收沿用本技能的零依赖脚本。
 *
 * 用法：node scripts/init-editor.mjs --date YYYYMMDD --name <需求名> [--force]
 */

import { cpSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { takeValue } from './cli-args.mjs'
import { makeSkeleton, skillDirHint, workspaceDirs } from './spec-model.mjs'

const MODULE_URL = import.meta.url
const SCRIPT_DIR = dirname(fileURLToPath(MODULE_URL))
const SKILL_DIR = dirname(SCRIPT_DIR)
const TEMPLATE_DIR = join(SKILL_DIR, 'assets', 'editor-template')

let isDirectRun = false
try {
  isDirectRun = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(MODULE_URL))
} catch {
  isDirectRun = false
}

function parseArgs(argv) {
  const options = { force: false, help: false, date: '', name: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--force') {
      options.force = true
    } else if (arg === '--date') {
      options.date = takeValue(argv, index, '--date')
      index += 1
    } else if (arg === '--name') {
      options.name = takeValue(argv, index, '--name')
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  if (!options.help) {
    if (!options.date) throw new Error('--date 需要 YYYYMMDD')
    if (!options.name) throw new Error('--name 需要需求名')
  }
  return options
}

/** 初始化编辑项目，返回落点信息 */
export function initEditor(options = {}) {
  const cwd = resolve(options.cwd || process.cwd())
  const workspace = workspaceDirs(cwd, { date: options.date, name: options.name })
  const editorDir = workspace.editorDir
  const specPath = workspace.specPath
  const configPath = join(editorDir, '.ae-spec.json')

  if (!existsSync(TEMPLATE_DIR)) {
    throw new Error(`编辑项目模板缺失：${TEMPLATE_DIR}`)
  }

  if (existsSync(editorDir)) {
    if (!options.force) {
      throw new Error(`编辑项目已存在：${editorDir}（确认覆盖请加 --force）`)
    }
    rmSync(editorDir, { recursive: true, force: true })
  }

  mkdirSync(workspace.dir, { recursive: true })
  if (!existsSync(specPath)) {
    writeFileSync(specPath, `${JSON.stringify(makeSkeleton(), null, 2)}\n`, 'utf8')
  }

  cpSync(TEMPLATE_DIR, editorDir, { recursive: true })
  // 只写可移植的定位信息（相对路径或搜索提示），不固化用户本机绝对路径。
  writeFileSync(
    configPath,
    `${JSON.stringify({
      skillDir: skillDirHint(SKILL_DIR, editorDir),
      slug: workspace.slug,
      date: workspace.date,
      name: workspace.name,
    }, null, 2)}\n`,
    'utf8',
  )

  return { cwd, slug: workspace.slug, workspace, specPath, editorDir, configPath }
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`参数错误：${error.message}\n`)
    process.exitCode = 2
    return
  }
  if (options.help) {
    process.stdout.write('用法：node scripts/init-editor.mjs --date YYYYMMDD --name <需求名> [--force]\n')
    return
  }
  try {
    const info = initEditor(options)
    process.stdout.write('需求规格编辑项目已初始化\n')
    process.stdout.write(`  工作区     ${info.workspace.dir}\n`)
    process.stdout.write(`  项目目录   ${info.editorDir}\n`)
    process.stdout.write(`  规格真源   ${info.specPath}\n`)
    process.stdout.write('接下来：\n')
    process.stdout.write(`  cd "${info.editorDir}"\n`)
    process.stdout.write('  npm install\n')
    process.stdout.write('  npm run dev\n')
  } catch (error) {
    process.stderr.write(`初始化失败：${error.message}\n`)
    process.exitCode = 1
  }
}

if (isDirectRun) {
  main()
}
