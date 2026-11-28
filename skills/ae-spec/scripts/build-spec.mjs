#!/usr/bin/env node
/**
 * 需求规格静态导出
 *
 * 读取 <工作区>/spec.json 与目录（内置 assets/catalog + 本期 <工作区>/catalog），
 * 产出：
 *   - <工作区>/dist/spec.html                 只读单文件页面（自包含、离线、无外部请求）
 *   - <工作区>/dist/annotations.json          结构化批注清单（含孤立锚点）
 *   - <工作区>/dist/annotation-rules.json     页面批注规则（JSON Schema 风格）
 *
 * 导出物不执行目录脚本：用到的 catalog:<id> 在构建期调用其 render 预渲染为静态 HTML/SVG 内联。
 * 图片引用会被内联为 data URL。
 *
 * 用法：node scripts/build-spec.mjs [--cwd <项目根>] [--date YYYYMMDD] [--name <需求名>] [--out <输出目录>]
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { takeValue } from './cli-args.mjs'
import {
  buildAnnotationRules,
  buildAnnotations,
  checkConsistency,
  checkRender,
  inlineSpecImages,
  loadCatalog,
  makeSkeleton,
  parseSpecJson,
  renderStaticHtml,
  workspaceDirs,
} from './spec-model.mjs'

export {
  ANNOTATION_CATEGORIES,
  ANNOTATION_SEVERITIES,
  ANNOTATION_STATUSES,
  buildAnnotationRules,
  buildAnnotations,
  checkRender,
  checkConsistency,
  collectImageSources,
  collectTargets,
  pagesOfSection,
  sectionPageIds,
  sectionsOfPage,
  defaultImage,
  defaultPage,
  elementLabel,
  elementLinkValue,
  ensureUniqueId,
  findPage,
  inlineSpecImages,
  isSafeCatalogFile,
  LINK_TYPES,
  loadCatalog,
  makeCatalogElement,
  makePrototypeSkeleton,
  makeSkeleton,
  normalizeId,
  normalizeLink,
  PAGE_PRESETS,
  parseSpecJson,
  prototypePages,
  renderCatalogElement,
  renderElementInner,
  renderStaticHtml,
  validateCatalogDef,
} from './spec-model.mjs'

/** 模块自身 URL（只在此处引用 import.meta.url） */
const MODULE_URL = import.meta.url

let isDirectRun = false
try {
  isDirectRun = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(MODULE_URL))
} catch {
  isDirectRun = false
}

/** 原子写：先写同目录临时文件再 rename */
export function atomicWriteFile(filePath, content) {
  const dir = dirname(filePath)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `.tmp-${process.pid}-${Date.now()}`)
  writeFileSync(tmp, content)
  try {
    renameSync(tmp, filePath)
  } catch (error) {
    try {
      rmSync(tmp, { force: true })
    } catch {
      // 清理失败不掩盖原始错误
    }
    throw error
  }
  return filePath
}

function parseArgs(argv) {
  const options = { cwd: process.cwd(), out: null, date: '', name: '', help: false }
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

/**
 * 执行导出（异步：需要加载目录模块）。
 * @param {{cwd?:string,out?:string,date?:string,name?:string,scriptUrl?:string,builtinDir?:string,projectDir?:string}} opts
 */
export async function runBuild(opts = {}) {
  const cwd = resolve(opts.cwd || process.cwd())
  const workspace = workspaceDirs(cwd, { date: opts.date, name: opts.name })
  const outDir = opts.out ? resolve(opts.out) : workspace.distDir
  const specPath = workspace.specPath

  const warnings = []
  let spec
  if (existsSync(specPath)) {
    const raw = readFileSync(specPath, 'utf8')
    try {
      spec = parseSpecJson(raw)
    } catch (error) {
      throw new Error(`spec.json 不是合法 JSON：${error.message}`)
    }
  } else {
    spec = makeSkeleton()
    warnings.push(`未找到 ${specPath}，已使用空骨架导出（先运行 dev 服务编辑并保存后再导出）`)
  }

  const catalog = await loadCatalog({
    builtinDir: opts.builtinDir,
    projectRoot: cwd,
    date: workspace.date,
    name: workspace.name,
    projectDir: opts.projectDir,
  })
  for (const problem of catalog.errors) {
    warnings.push(`目录模块问题 [${problem.layer}/${problem.file}]：${problem.error}`)
  }

  const renderCheck = checkRender(spec, catalog.entries)
  for (const problem of renderCheck.problems) {
    warnings.push(`渲染自检 [${problem.kind}] 页面 ${problem.pageId} 元素 ${problem.elementId}：${problem.detail}`)
  }

  // 需求章节 ↔ 原型页：关系缺失不该让导出失败，但必须显式提示，避免「文档说了一套、页面做了另一套」
  const consistency = checkConsistency(spec)
  for (const problem of consistency.problems) {
    warnings.push(`一致性 [${problem.kind}] ${problem.detail}`)
  }

  const { spec: inlinedSpec, missing, inlined } = inlineSpecImages(spec, cwd)
  for (const src of missing) {
    warnings.push(`图片素材缺失，未能内联：${src}`)
  }

  const htmlPath = join(outDir, 'spec.html')
  const annotationsPath = join(outDir, 'annotations.json')
  const rulesPath = join(outDir, 'annotation-rules.json')

  atomicWriteFile(htmlPath, renderStaticHtml(inlinedSpec, { catalog: catalog.entries }))

  const { items, orphans, counts } = buildAnnotations(inlinedSpec)
  atomicWriteFile(annotationsPath, `${JSON.stringify({ meta: inlinedSpec.meta || {}, counts, items, orphans }, null, 2)}\n`)
  atomicWriteFile(rulesPath, `${JSON.stringify(buildAnnotationRules(), null, 2)}\n`)

  return {
    workspace,
    specPath,
    outDir,
    htmlPath,
    annotationsPath,
    rulesPath,
    counts,
    catalogCount: catalog.entries.size,
    catalogErrors: catalog.errors,
    renderCheck,
    consistency,
    inlinedImages: inlined,
    missingImages: missing,
    warnings,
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
    process.stdout.write('用法：node scripts/build-spec.mjs [--cwd <项目根>] [--date YYYYMMDD] [--name <需求名>] [--out <输出目录>]\n')
    return
  }
  try {
    const result = await runBuild(options)
    for (const warning of result.warnings) {
      process.stderr.write(`提示：${warning}\n`)
    }
    process.stdout.write('需求规格静态导出完成\n')
    process.stdout.write(`  工作区     ${result.workspace.dir}\n`)
    process.stdout.write(`  只读页面   ${result.htmlPath}\n`)
    process.stdout.write(`  批注清单   ${result.annotationsPath}\n`)
    process.stdout.write(`  批注规则   ${result.rulesPath}\n`)
    process.stdout.write(`  目录部件   ${result.catalogCount} 个\n`)
    process.stdout.write(`  内联图片   ${result.inlinedImages} 张\n`)
    process.stdout.write(`  渲染自检   ${result.renderCheck.pages} 页 / ${result.renderCheck.elements} 元素 / ${result.renderCheck.problems.length} 个问题\n`)
    process.stdout.write(`  批注合计   ${result.counts.total} 条（孤立 ${result.counts.orphans}）\n`)
  } catch (error) {
    process.stderr.write(`导出失败：${error.message}\n`)
    process.exitCode = 1
  }
}

if (isDirectRun) {
  main()
}
