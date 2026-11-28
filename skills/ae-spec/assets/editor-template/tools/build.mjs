#!/usr/bin/env node
/** npm run build：调用技能的零依赖脚本生成只读 spec.html（不做前端打包） */

import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { editorContext } from './workspace.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = editorContext(dirname(HERE))

const { runBuild } = await import(pathToFileURL(join(ctx.skillDir, 'scripts', 'build-spec.mjs')).href)

const result = await runBuild({ cwd: ctx.projectRoot, date: ctx.date, name: ctx.name })
for (const warning of result.warnings) process.stderr.write(`提示：${warning}\n`)
process.stdout.write('需求规格静态导出完成\n')
process.stdout.write(`  工作区     ${result.workspace.dir}\n`)
process.stdout.write(`  只读页面   ${result.htmlPath}\n`)
process.stdout.write(`  批注清单   ${result.annotationsPath}\n`)
process.stdout.write(`  批注规则   ${result.rulesPath}\n`)
process.stdout.write(`  目录部件   ${result.catalogCount} 个\n`)
process.stdout.write(`  内联图片   ${result.inlinedImages} 张\n`)
process.stdout.write(`  渲染自检   ${result.renderCheck.pages} 页 / ${result.renderCheck.elements} 元素 / ${result.renderCheck.problems.length} 个问题\n`)
