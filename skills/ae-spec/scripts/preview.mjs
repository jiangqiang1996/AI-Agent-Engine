#!/usr/bin/env node
/**
 * 原型绘制后的自动验收（零依赖）
 *
 * 行为：
 *   1. 构建静态导出（<工作区>/dist/*）；
 *   2. 对全部原型页面做渲染自检（可渲染、非空、无未知部件、无越界、无悬空跳转）；
 *   3. 自检有问题时打印问题清单并以非零码退出（先修再验收）。
 *
 * **默认不打开浏览器**：编辑态已经占着一个标签页，验收再开一份只会让标签页越堆越多。
 * 需要看只读页时显式加 `--open`（或跑编辑项目的 `npm run preview`），
 * 它复用同一个预览窗口与同一个预览标签页，不会新建窗口。
 *
 * 用法：node scripts/preview.mjs [--cwd <项目根>] [--out <输出目录>] [--open]
 */

import { realpathSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { takeValue } from './cli-args.mjs'
import { runBuild } from './build-spec.mjs'
import { openPreviewTab } from './open-browser.mjs'

const MODULE_URL = import.meta.url

let isDirectRun = false
try {
  isDirectRun = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(MODULE_URL))
} catch {
  isDirectRun = false
}

function parseArgs(argv) {
  const options = { cwd: process.cwd(), out: null, open: false, date: '', name: '', help: false }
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
    } else if (arg === '--open') {
      options.open = true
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
 * 验收：构建 + 渲染自检，返回结果（不打开浏览器）。
 * @param {{cwd?:string,out?:string}} opts
 */
export async function runPreviewCheck(opts = {}) {
  const result = await runBuild(opts)
  const problems = result.renderCheck ? result.renderCheck.problems : []
  return { result, problems }
}

/** 验收用页面地址：带 `?preview=1`，打开后自动进入原型预览 */
export function previewUrl(htmlPath) {
  return pathToFileURL(htmlPath).href + '?preview=1'
}

/**
 * 在唯一的预览窗口里打开 / 刷新只读页面。
 * 供 `preview.mjs --open` 与编辑项目的 `npm run preview` 共用。
 */
export async function openPreview(htmlPath, options = {}) {
  return openPreviewTab(previewUrl(htmlPath), options)
}

/** 打印打开结果（CLI 与编辑项目共用同一套文案） */
export function describeOpen(opened) {
  if (opened.skipped) return '  已跳过打开浏览器（AE_BROWSER_NO_OPEN=1）'
  if (opened.opened) {
    return opened.spawned
      ? '  已打开预览窗口（后续验收复用该窗口与标签页）'
      : '  已在预览窗口中刷新预览标签页（无新窗口）'
  }
  if (opened.reason === 'no-chromium') {
    return '  未找到 Chromium 内核浏览器，请手动打开上面的只读页面（加 ?preview=1 进入原型预览）'
  }
  if (opened.reason === 'devtools-unavailable') {
    return '  预览窗口已启动但未就绪，请手动打开上面的只读页面（加 ?preview=1 进入原型预览）'
  }
  return `  打开预览失败：${opened.reason || '未知原因'}`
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
    process.stdout.write('用法：node scripts/preview.mjs [--cwd <项目根>] [--date YYYYMMDD] [--name <需求名>] [--out <输出目录>] [--open]\n')
    return
  }

  let outcome
  try {
    outcome = await runPreviewCheck(options)
  } catch (error) {
    process.stderr.write(`验收失败：${error.message}\n`)
    process.exitCode = 1
    return
  }

  const { result, problems } = outcome
  const check = result.renderCheck || { pages: 0, elements: 0 }
  process.stdout.write('原型渲染验收\n')
  process.stdout.write(`  原型页面   ${check.pages} 页 / ${check.elements} 元素\n`)
  process.stdout.write(`  目录部件   ${result.catalogCount} 个\n`)
  process.stdout.write(`  渲染问题   ${problems.length} 个\n`)
  const consistency = result.consistency || { problems: [] }
  process.stdout.write(`  一致性问题 ${consistency.problems.length} 个\n`)
  for (const problem of consistency.problems.slice(0, 10)) {
    process.stdout.write(`    · [${problem.kind}] ${problem.detail}\n`)
  }
  if (consistency.problems.length > 10) {
    process.stdout.write(`    · …另有 ${consistency.problems.length - 10} 个\n`)
  }
  const catalogErrors = result.catalogErrors || []
  process.stdout.write(`  目录问题   ${catalogErrors.length} 个\n`)
  for (const problem of catalogErrors.slice(0, 10)) {
    process.stdout.write(`    · [${problem.layer}/${problem.file}] ${problem.error}\n`)
  }
  const missingImages = result.missingImages || []
  process.stdout.write(`  缺失图片   ${missingImages.length} 个\n`)
  for (const src of missingImages.slice(0, 10)) {
    process.stdout.write(`    · ${src}\n`)
  }
  process.stdout.write(`  只读页面   ${result.htmlPath}\n`)

  if (problems.length || missingImages.length) {
    for (const problem of problems.slice(0, 30)) {
      process.stderr.write(`  问题：页面 ${problem.pageId} 元素 ${problem.elementId} [${problem.kind}] ${problem.detail}\n`)
    }
    if (problems.length > 30) process.stderr.write(`  …另有 ${problems.length - 30} 个问题\n`)
    if (missingImages.length) process.stderr.write('  图片素材缺失，导出页会出现占位；请补齐图片或改掉 src。\n')
    process.stderr.write('渲染自检未通过，已保留产物；请先修复后再验收。\n')
    process.exitCode = 1
    return
  }

  if (options.open) {
    process.stdout.write(describeOpen(await openPreview(result.htmlPath)) + '\n')
  } else {
    process.stdout.write('  未打开浏览器（编辑态已占用标签页；需要预览请用 npm run preview）\n')
  }
}

if (isDirectRun) {
  main()
}
