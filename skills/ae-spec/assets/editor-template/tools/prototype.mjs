#!/usr/bin/env node
/**
 * npm run prototype：检查通过后产出 <工作区>/dist/prototype-html/ 多页面 HTML 原型工程。
 * 检查未通过时不写任何产物，并以非零码退出。
 */

import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { runPrototypeExport } from '../lib/prototype-project.mjs'
import { formatCheckReport, formatPrototypeReport } from '../lib/report.mjs'
import { contextFrom } from './context.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = contextFrom(dirname(HERE))

const result = await runPrototypeExport({ workspace: ctx.workspace })
for (const warning of result.warnings) process.stderr.write(`提示：${warning}\n`)
if (!result.ok) {
  process.stdout.write(`${formatCheckReport(result)}\n`)
  process.stderr.write('检查未通过，未写出原型工程。\n')
  process.exitCode = 1
} else {
  process.stdout.write(`${formatPrototypeReport(result)}\n`)
}
