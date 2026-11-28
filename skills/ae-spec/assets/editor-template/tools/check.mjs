#!/usr/bin/env node
/**
 * npm run check：构建 + 渲染自检。
 *
 * **不打开浏览器**——编辑态（npm run dev）已经占着一个标签页，
 * 验收再开一份只会让标签页越堆越多。要看只读页请用 `npm run preview`：
 * 它复用同一个预览窗口与同一个预览标签页。
 */

import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { editorContext } from './workspace.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = editorContext(dirname(HERE))

const preview = await import(pathToFileURL(join(ctx.skillDir, 'scripts', 'preview.mjs')).href)

const { result, problems } = await preview.runPreviewCheck({ cwd: ctx.projectRoot, date: ctx.date, name: ctx.name })
const check = result.renderCheck || { pages: 0, elements: 0 }
const missingImages = result.missingImages || []
const catalogErrors = result.catalogErrors || []
process.stdout.write('原型渲染验收\n')
process.stdout.write(`  工作区     ${result.workspace.dir}\n`)
process.stdout.write(`  原型页面   ${check.pages} 页 / ${check.elements} 元素\n`)
const consistency = result.consistency || { problems: [] }
process.stdout.write(`  一致性问题 ${consistency.problems.length} 个（文档章节 ↔ 原型页 / 页面规则）\n`)
for (const problem of consistency.problems.slice(0, 10)) {
  process.stdout.write(`    · [${problem.kind}] ${problem.detail}\n`)
}
process.stdout.write(`  目录问题   ${catalogErrors.length} 个\n`)
for (const problem of catalogErrors.slice(0, 10)) {
  process.stdout.write(`    · [${problem.layer}/${problem.file}] ${problem.error}\n`)
}
process.stdout.write(`  缺失图片   ${missingImages.length} 个\n`)
process.stdout.write(`  渲染问题   ${problems.length} 个\n`)
process.stdout.write(`  只读页面   ${result.htmlPath}\n`)

if (problems.length || missingImages.length) {
  for (const problem of problems.slice(0, 30)) {
    process.stderr.write(`  问题：页面 ${problem.pageId} 元素 ${problem.elementId} [${problem.kind}] ${problem.detail}\n`)
  }
  if (missingImages.length) process.stderr.write('  图片素材缺失，导出页会出现占位；请补齐图片或改掉 src。\n')
  process.exitCode = 1
} else {
  process.stdout.write('  未打开浏览器（编辑态已占用标签页；需要预览请用 npm run preview）\n')
}
