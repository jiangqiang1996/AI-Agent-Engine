#!/usr/bin/env node
/**
 * npm run preview：在唯一的预览窗口里打开 / 刷新只读页面。
 *
 * 编辑态（npm run dev）是画布，只读页是交付物，两者共用同一个浏览器窗口：
 * 首次运行启动一次预览窗口，之后每次只替换那一个预览标签页，不新建窗口。
 */

import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { editorContext } from './workspace.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = editorContext(dirname(HERE))

const preview = await import(pathToFileURL(join(ctx.skillDir, 'scripts', 'preview.mjs')).href)

// 先构建再打开，保证预览到的是最新产物
const { result, problems } = await preview.runPreviewCheck({ cwd: ctx.projectRoot, date: ctx.date, name: ctx.name })
const missingImages = result.missingImages || []
if (problems.length || missingImages.length) {
  process.stderr.write(
    `渲染自检未通过（${problems.length} 个渲染问题 / ${missingImages.length} 张图片缺失），已停止预览；先跑 npm run check 查看清单。\n`,
  )
  process.exitCode = 1
} else {
  process.stdout.write(`工作区     ${result.workspace.dir}\n`)
  process.stdout.write(`只读页面   ${result.htmlPath}\n`)
  process.stdout.write(preview.describeOpen(await preview.openPreview(result.htmlPath)) + '\n')
}
