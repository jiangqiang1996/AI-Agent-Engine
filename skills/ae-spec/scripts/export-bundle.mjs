#!/usr/bin/env node
/**
 * 导出交付压缩包（零依赖）
 *
 * 把已确认的规格打包成一份可直接交给别人解压查看的 zip：
 *   spec.json                     规格真源（可再次导入编辑）
 *   spec.html                     只读可交互页面
 *   annotations.json              结构化批注清单
 *   annotation-rules.json         页面批注规则
 *   assets/*                      引用的图片素材
 *   catalog/*.js                  本期自定义目录模块（如有）
 *   README.md                     包内说明与打开方式
 *
 * 导出前会先跑一次构建（保证 zip 内是最新产物）；压缩包写入 outPath。
 *
 * 用法：node scripts/export-bundle.mjs [--cwd <项目根>] [--date YYYYMMDD] [--name <需求名>] [--out <zip 路径>] [--no-build]
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { takeValue } from './cli-args.mjs'
import { runBuild } from './build-spec.mjs'
import { workspaceDirs } from './spec-model.mjs'
import { createZip } from './zip.mjs'

const MODULE_URL = import.meta.url

let isDirectRun = false
try {
  isDirectRun = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(MODULE_URL))
} catch {
  isDirectRun = false
}

/** 递归收集目录下的文件（相对 root 的正斜杠路径） */
export function walkFiles(root, options = {}) {
  const skip = new Set(options.skip || [])
  const out = []
  if (!root || !existsSync(root)) return out
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(relative(root, full).split(sep).join('/'))
    }
  }
  visit(root)
  return out.sort()
}

function parseArgs(argv) {
  const options = { cwd: process.cwd(), out: null, build: true, date: '', name: '', help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--cwd') {
      options.cwd = takeValue(argv, index, '--cwd')
      index += 1
    } else if (arg === '--out') {
      options.out = takeValue(argv, index, '--out')
      index += 1
    } else if (arg === '--date') {
      options.date = takeValue(argv, index, '--date')
      index += 1
    } else if (arg === '--name') {
      options.name = takeValue(argv, index, '--name')
      index += 1
    } else if (arg === '--no-build') {
      options.build = false
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  if (!options.help) {
    if (!options.cwd) throw new Error('--cwd 需要目录值')
    if (!options.date) throw new Error('--date 需要 YYYYMMDD')
    if (!options.name) throw new Error('--name 需要需求名')
  }
  return options
}

/** 包内说明：打开方式与包内容 */
export function bundleReadme({ title, version, updatedAt, pages, elements, counts }) {
  return [
    `# ${title || '需求规格'} · 交付包`,
    '',
    `- 版本：${version || '1.0.0'}`,
    `- 更新时间：${updatedAt || ''}`,
    `- 原型：${pages} 页 / ${elements} 个元素`,
    `- 批注：${counts?.total ?? 0} 条（孤立 ${counts?.orphans ?? 0}）`,
    '',
    '## 怎么打开',
    '',
    '1. 双击 `spec.html`，用任意现代浏览器打开即可（离线，无外部请求）。',
    '2. 页面顶部可切换「原型 / 文档」；原型可按页面页签切换、点击带跳转的元素。',
    '3. 需要全屏演示时点右上角「全屏预览」，按 Esc 退出。',
    '',
    '## 包内文件',
    '',
    '| 文件 | 说明 |',
    '|---|---|',
    '| `spec.html` | 只读可交互页面（原型 + 文档 + 批注） |',
    '| `spec.json` | 规格真源，可再次导入编辑项目继续修改 |',
    '| `annotations.json` | 结构化批注清单 |',
    '| `annotation-rules.json` | 批注字段与处理规则 |',
    '| `assets/` | 规格引用的图片素材 |',
    '| `catalog/` | 自定义组件目录模块（如有） |',
    '',
    '## 继续编辑',
    '',
    '把 `spec.json` 放回对应需求工作区（`<项目根>/ae/spec/<日期>/<需求名>/spec.json`），重新启动编辑项目即可继续修改。',
    '',
  ].join('\n')
}

/**
 * 打包导出。
 * @param {{cwd?:string,out?:string,build?:boolean,scriptUrl?:string,builtinDir?:string,projectDir?:string}} opts
 */
export async function runExport(opts = {}) {
  const cwd = resolve(opts.cwd || process.cwd())
  const workspace = workspaceDirs(cwd, { date: opts.date, name: opts.name })
  const distDir = workspace.distDir
  const specPath = workspace.specPath

  if (!existsSync(specPath)) {
    throw new Error(`未找到 ${specPath}，请先创建并编辑规格`)
  }

  const warnings = []
  let build = null
  if (opts.build !== false) {
    build = await runBuild({
      cwd,
      out: distDir,
      date: workspace.date,
      name: workspace.name,
      builtinDir: opts.builtinDir,
      projectDir: opts.projectDir,
    })
    warnings.push(...(build.warnings || []))
  }

  const spec = JSON.parse(readFileSync(specPath, 'utf8').replace(/^\uFEFF/, ''))
  const pages = Array.isArray(spec?.prototype?.pages) ? spec.prototype.pages : []
  const elements = pages.reduce((sum, page) => sum + (Array.isArray(page.elements) ? page.elements.length : 0), 0)

  const entries = []
  const push = (name, data) => entries.push({ name, data })
  const missing = []

  for (const file of ['spec.html', 'annotations.json', 'annotation-rules.json']) {
    const full = join(distDir, file)
    if (!existsSync(full)) {
      missing.push(`dist/${file}`)
      continue
    }
    push(file, readFileSync(full))
  }
  push('spec.json', readFileSync(specPath))

  const assetDir = workspace.assetsDir
  for (const rel of walkFiles(assetDir)) {
    push(`assets/${rel}`, readFileSync(join(assetDir, rel)))
  }
  const projectCatalogDir = workspace.catalogDir
  for (const rel of walkFiles(projectCatalogDir)) {
    push(`catalog/${rel}`, readFileSync(join(projectCatalogDir, rel)))
  }

  let counts = null
  const annotationsPath = join(distDir, 'annotations.json')
  if (existsSync(annotationsPath)) {
    try {
      counts = JSON.parse(readFileSync(annotationsPath, 'utf8')).counts || null
    } catch {
      counts = null
    }
  }

  push(
    'README.md',
    bundleReadme({
      title: spec?.meta?.title,
      version: spec?.meta?.version,
      updatedAt: spec?.meta?.updatedAt,
      pages: pages.length,
      elements,
      counts,
    }),
  )

  if (missing.length) warnings.push(`缺少导出产物：${missing.join('、')}`)

  const zip = createZip(entries)
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const safeSlugName = String(spec?.meta?.title || workspace.name)
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || workspace.name
  const explicit = opts.out ? resolve(opts.out) : ''
  const outPath = explicit || join(distDir, `${safeSlugName}-${stamp}.zip`)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, zip)

  return {
    workspace,
    outPath,
    fileName: basename(outPath),
    buffer: zip,
    entries: entries.map((entry) => entry.name),
    size: zip.length,
    pages: pages.length,
    elements,
    counts,
    warnings,
    build,
  }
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
    process.stdout.write('用法：node scripts/export-bundle.mjs [--cwd <项目根>] [--date YYYYMMDD] [--name <需求名>] [--out <zip 路径>] [--no-build]\n')
    return
  }
  try {
    const result = await runExport(options)
    for (const warning of result.warnings) process.stderr.write(`提示：${warning}\n`)
    process.stdout.write('交付压缩包导出完成\n')
    process.stdout.write(`  工作区     ${result.workspace.dir}\n`)
    process.stdout.write(`  压缩包     ${result.outPath}\n`)
    process.stdout.write(`  体积       ${(result.size / 1024).toFixed(1)} KB\n`)
    process.stdout.write(`  文件       ${result.entries.length} 个\n`)
    process.stdout.write(`  原型       ${result.pages} 页 / ${result.elements} 元素\n`)
  } catch (error) {
    process.stderr.write(`导出失败：${error.message}\n`)
    process.exitCode = 1
  }
}

if (isDirectRun) {
  main()
}
