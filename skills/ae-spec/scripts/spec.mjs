#!/usr/bin/env node
/**
 * 需求规格统一 CLI（零依赖）
 *
 * 一个入口覆盖全部动作，产物位置一律由 <cwd> 与 --date / --name 推导：
 *
 *   editor     在工作区内安装 / 继承编辑器（<cwd>/ae/spec/<date>/<name>/.editor）
 *   check      只读检查：渲染自检 + 一致性 + 素材；不写任何文件
 *   build      检查通过后产出 <工作区>/dist/spec.html + spec.json
 *   prototype  检查通过后产出 <工作区>/dist/prototype-html/ 多页面 HTML 原型工程
 *   bundle     构建并打包交付 zip
 *   component  在本期 catalog/ 生成自定义组件模块
 *   catalog    打印内置 + 本期目录清单（按真实模块生成，不做手工维护）
 *
 * 用法：
 *   node scripts/spec.mjs editor    --date YYYYMMDD --name <需求名> [--from <date>/<需求名>] [--force]
 *   node scripts/spec.mjs check     --date YYYYMMDD --name <需求名>
 *   node scripts/spec.mjs build     --date YYYYMMDD --name <需求名>
 *   node scripts/spec.mjs prototype --date YYYYMMDD --name <需求名>
 *   node scripts/spec.mjs bundle    --date YYYYMMDD --name <需求名>
 *   node scripts/spec.mjs component --id <组件id> --label <显示名> --date YYYYMMDD --name <需求名> [--group <分组>] [--kind chart|component] [--width N] [--height N] [--force]
 *   node scripts/spec.mjs catalog   [--date YYYYMMDD --name <需求名>]
 */

import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { runBuild } from '../assets/editor-template/lib/build.mjs'
import { runExport } from '../assets/editor-template/lib/bundle.mjs'
import { runCheck } from '../assets/editor-template/lib/check.mjs'
import { installEditor } from '../assets/editor-template/lib/editor.mjs'
import { runPrototypeExport } from '../assets/editor-template/lib/prototype-project.mjs'
import { checkConclusion, formatBuildReport, formatCheckReport, formatPrototypeReport } from '../assets/editor-template/lib/report.mjs'
import { BUILTIN_CATALOG_DIR } from '../assets/editor-template/lib/locate.mjs'
import { scaffoldComponent } from '../assets/editor-template/lib/scaffold.mjs'
import { loadCatalog } from '../assets/editor-template/lib/model.mjs'
import { skillSlugFromScript, workspaceDirs } from '../assets/editor-template/lib/paths.mjs'

const MODULE_URL = import.meta.url
const SLUG = skillSlugFromScript(MODULE_URL)

let isDirectRun = false
try {
  isDirectRun = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(MODULE_URL))
} catch {
  isDirectRun = false
}

const USAGE = [
  '用法：node scripts/spec.mjs <command> [options]',
  '',
  '  editor    --date YYYYMMDD --name <需求名> [--from <date>/<需求名>] [--force]   安装 / 继承工作区编辑器',
  '  check     --date YYYYMMDD --name <需求名>             只读检查',
  '  build     --date YYYYMMDD --name <需求名>             产出 dist/spec.html + spec.json',
  '  prototype --date YYYYMMDD --name <需求名>             产出 dist/prototype-html/ 多页面原型工程',
  '  bundle    --date YYYYMMDD --name <需求名>             构建并打包交付 zip',
  '  component --id <id> --label <显示名> --date YYYYMMDD --name <需求名> [--group <分组>] [--kind chart|component] [--width N] [--height N] [--force]',
  '  catalog   [--date YYYYMMDD --name <需求名>]           打印目录清单',
].join('\n')

/** 选项表：每个命令接受的参数（未列出的参数一律报错） */
const COMMAND_OPTIONS = {
  editor: ['cwd', 'date', 'name', 'from', 'force'],
  check: ['cwd', 'date', 'name'],
  build: ['cwd', 'date', 'name'],
  prototype: ['cwd', 'date', 'name'],
  bundle: ['cwd', 'date', 'name'],
  component: ['cwd', 'id', 'label', 'group', 'kind', 'width', 'height', 'date', 'name', 'force'],
  catalog: ['cwd', 'date', 'name'],
}

const VALUE_OPTIONS = new Set(['cwd', 'date', 'name', 'from', 'id', 'label', 'group', 'kind', 'width', 'height'])
const FLAG_OPTIONS = new Set(['force', 'help'])

function parseArgs(argv) {
  const [command, ...rest] = argv
  if (!command || command === '--help' || command === '-h') return { command: 'help' }
  if (!COMMAND_OPTIONS[command]) throw new Error(`未知命令：${command}`)
  const allowed = new Set(COMMAND_OPTIONS[command])
  const options = { command, cwd: process.cwd() }
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]
    if (arg === '--help' || arg === '-h') return { command: 'help' }
    if (!arg.startsWith('--')) throw new Error(`多余的参数：${arg}`)
    const key = arg.slice(2)
    if (!allowed.has(key)) throw new Error(`${command} 不接受参数 --${key}`)
    if (FLAG_OPTIONS.has(key)) {
      options[key] = true
      continue
    }
    if (!VALUE_OPTIONS.has(key)) throw new Error(`未知参数：${arg}`)
    const value = rest[index + 1]
    if (typeof value !== 'string' || value === '' || value.startsWith('--')) {
      throw new Error(`${arg} 需要一个值`)
    }
    options[key] = value
    index += 1
  }
  if (['editor', 'check', 'build', 'prototype', 'bundle', 'component'].includes(command)) {
    if (!options.date) throw new Error('需要 --date YYYYMMDD')
    if (!options.name) throw new Error('需要 --name <需求名>')
  }
  // catalog 可以不带工作区（只列内置层），但不能只给一半
  if (command === 'catalog' && Boolean(options.date) !== Boolean(options.name)) {
    throw new Error('catalog 的 --date 与 --name 需要同时提供')
  }
  return options
}

/** 打印目录清单：直接读模块，避免手写清单漂移 */
async function printCatalog(options = {}) {
  const projectDir = options.date && options.name
    ? workspaceDirs(options.cwd || process.cwd(), { slug: SLUG, date: options.date, name: options.name }).catalogDir
    : null
  const catalog = await loadCatalog({ builtinDir: BUILTIN_CATALOG_DIR, projectDir })
  const groups = new Map()
  for (const entry of catalog.list) {
    if (!groups.has(entry.group)) groups.set(entry.group, [])
    groups.get(entry.group).push(entry)
  }
  process.stdout.write(`目录条目 ${catalog.entries.size} 个（内置 + 本期）\n`)
  for (const [group, list] of groups) {
    process.stdout.write(`\n## ${group}（${list.length}）\n`)
    for (const entry of list.sort((a, b) => a.id.localeCompare(b.id))) {
      const layer = entry.layer === 'project' ? '（本期覆盖）' : ''
      process.stdout.write(`  ${entry.id}  ${entry.name}${layer}\n`)
    }
  }
  for (const problem of catalog.errors) {
    process.stderr.write(`目录问题 [${problem.layer}/${problem.file}]：${problem.error}\n`)
  }
  return catalog
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`参数错误：${error.message}\n\n${USAGE}\n`)
    process.exitCode = 2
    return
  }
  if (options.command === 'help') {
    process.stdout.write(`${USAGE}\n`)
    return
  }

  const cwd = resolve(options.cwd || process.cwd())
  const workspace = options.command === 'catalog' && !(options.date && options.name)
    ? null
    : workspaceDirs(cwd, { slug: SLUG, date: options.date, name: options.name })

  try {
    if (options.command === 'editor') {
      const info = installEditor({ ...options, slug: SLUG })
      process.stdout.write('编辑器已就绪\n')
      process.stdout.write(`  项目根     ${info.cwd}\n`)
      process.stdout.write(`  工作区     ${info.workspace.dir}\n`)
      process.stdout.write(`  编辑器     ${info.editorDir}\n`)
      if (info.seed) {
        const source = info.seed.type === 'template' ? '技能模板' : info.seed.dir
        process.stdout.write(`  播种来源   ${source}\n`)
      } else {
        process.stdout.write('  播种来源   复用已有编辑器（--force 可重新播种）\n')
      }
      process.stdout.write('接下来：\n')
      process.stdout.write(`  cd "${info.editorDir}"\n`)
      process.stdout.write('  npm install\n')
      process.stdout.write('  npm run dev\n')
      return
    }

    if (options.command === 'component') {
      if (!options.id) throw new Error('需要 --id <组件id>')
      const result = scaffoldComponent({
        dir: workspace.catalogDir,
        id: options.id,
        name: options.label || options.id,
        group: options.group,
        kind: options.kind,
        width: options.width == null ? undefined : Number(options.width),
        height: options.height == null ? undefined : Number(options.height),
        force: Boolean(options.force),
      })
      process.stdout.write('自定义组件已生成\n')
      process.stdout.write(`  文件     ${result.file}\n`)
      process.stdout.write(`  引用     catalog:${result.id}\n`)
      return
    }

    if (options.command === 'catalog') {
      await printCatalog(options)
      return
    }

    if (options.command === 'check') {
      const result = await runCheck({ workspace })
      process.stdout.write(`${formatCheckReport(result)}\n`)
      process.stdout.write(`${checkConclusion(result)}\n`)
      if (!result.ok) process.exitCode = 1
      return
    }

    if (options.command === 'build') {
      const result = await runBuild({ workspace })
      for (const warning of result.warnings) process.stderr.write(`提示：${warning}\n`)
      if (!result.ok) {
        process.stdout.write(`${formatCheckReport(result)}\n`)
        process.stderr.write('检查未通过，未写出任何产物。\n')
        process.exitCode = 1
        return
      }
      process.stdout.write(`${formatBuildReport(result)}\n`)
      return
    }

    if (options.command === 'prototype') {
      const result = await runPrototypeExport({ workspace })
      for (const warning of result.warnings) process.stderr.write(`提示：${warning}\n`)
      if (!result.ok) {
        process.stdout.write(`${formatCheckReport(result)}\n`)
        process.stderr.write('检查未通过，未写出原型工程。\n')
        process.exitCode = 1
        return
      }
      process.stdout.write(`${formatPrototypeReport(result)}\n`)
      return
    }

    if (options.command === 'bundle') {
      const result = await runExport({ workspace })
      for (const warning of result.build?.warnings || []) process.stderr.write(`提示：${warning}\n`)
      process.stdout.write('交付压缩包导出完成\n')
      process.stdout.write(`  工作区     ${result.workspace.dir}\n`)
      process.stdout.write(`  压缩包     ${result.outPath}\n`)
      process.stdout.write(`  体积       ${(result.size / 1024).toFixed(1)} KB\n`)
      process.stdout.write(`  文件       ${result.entries.length} 个\n`)
      process.stdout.write(`  原型       ${result.pages} 页 / ${result.elements} 元素\n`)
      return
    }
  } catch (error) {
    if (error.checkResult) process.stdout.write(`${formatCheckReport(error.checkResult)}\n`)
    process.stderr.write(`${options.command} 失败：${error.message}\n`)
    process.exitCode = 1
  }
}

if (isDirectRun) {
  main()
}
