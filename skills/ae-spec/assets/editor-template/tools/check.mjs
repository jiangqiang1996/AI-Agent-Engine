#!/usr/bin/env node
/**
 * npm run check：只读检查（渲染自检 + 一致性 + 素材），不写任何文件。
 */

import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { runCheck } from '../lib/check.mjs'
import { checkConclusion, formatCheckReport } from '../lib/report.mjs'
import { contextFrom } from './context.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = contextFrom(dirname(HERE))

const result = await runCheck({ workspace: ctx.workspace })
process.stdout.write(`${formatCheckReport(result)}\n`)
process.stdout.write(`${checkConclusion(result)}\n`)
if (!result.ok) process.exitCode = 1
