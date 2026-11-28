#!/usr/bin/env node
/**
 * 交付门槛校验器（零依赖，随技能分发）
 *
 * 把「可交付」变成可执行的判定：读取一份 gate 配置，逐项执行静态检查命令、
 * 分层测试命令与证据文件检查，产出结构化报告。全部必检项通过才算交付达标。
 *
 * 用法：
 *   node scripts/lib/gate.mjs [--config <gate.json>] [--cwd <目录>] [--report <报告路径>] [--json] [--quiet]
 *
 *   --cwd      被测项目根，缺省当前目录
 *   --config   gate 配置，缺省 <cwd>/ae/<技能 slug>/gate.json
 *   --report   报告路径，缺省 <cwd>/ae/<技能 slug>/gate-report.json
 *   --json     额外把完整报告打到 stdout
 *
 * gate.json：
 * {
 *   "name": "可选，交付物名称",
 *   "checks": [
 *     { "id": "typecheck", "kind": "command", "layer": "static",
 *       "command": "npm run typecheck", "required": true, "timeoutMs": 300000 },
 *     { "id": "screenshots", "kind": "file", "layer": "evidence",
 *       "patterns": ["tests/<任意层级>/__screenshots__/<名称>.png"], "minCount": 1 }
 *   ]
 * }
 *
 * patterns 支持 * ? ** 三种通配符（** 跨目录，* 与 ? 不跨目录）。
 * 检查项字段：
 *   id         必填，非空且全文件唯一
 *   kind       必填，command | file
 *   required   可选，默认 true；false 时失败只告警，不阻断交付
 *   layer      可选，自由标签（static / unit / integration / e2e / evidence …）
 *   command    kind=command 时必填，按项目 shell 执行，退出码 0 视为通过
 *   cwd        可选，命令工作目录（相对 --cwd）
 *   timeoutMs  可选，默认 600000；超时视为失败
 *   patterns   kind=file 时必填，相对 --cwd 的 glob（支持 * / ? / **）
 *   minCount   可选，默认 1；匹配到的文件数不少于该值才通过
 *
 * 退出码：0 全部必检项通过；1 有必检项失败；2 用法或配置错误。
 * 报告固定写入磁盘（--report），作为交付证据。
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve, relative, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ensureDir, resolveOwningSkillName, skillArtifactDir } from './ae-paths.mjs'

const DEFAULT_TIMEOUT_MS = 600_000
const OUTPUT_TAIL_CHARS = 2_000
const SKIP_DIRS = new Set(['node_modules', '.git'])
const VALID_KINDS = new Set(['command', 'file'])
const ALLOWED_FIELDS = new Set(['id', 'kind', 'required', 'layer', 'command', 'cwd', 'timeoutMs', 'patterns', 'minCount'])

const USAGE = '用法 node scripts/lib/gate.mjs [--config <gate.json>] [--cwd <目录>] [--report <报告路径>] [--json] [--quiet]'

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(2)
}

/* ------------------------------------------------------------------ *
 * 参数
 * ------------------------------------------------------------------ */

function parseArgs(argv) {
  const values = new Map()
  const flags = new Set()
  const valueOptions = new Set(['--config', '--cwd', '--report'])
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const eq = arg.indexOf('=')
    const name = eq === -1 ? arg : arg.slice(0, eq)
    if (name === '--json' || name === '--quiet') {
      flags.add(name)
      continue
    }
    if (!valueOptions.has(name)) fail(`未知参数 ${name}：${USAGE}`)
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1)
    if (!value || (eq === -1 && value.startsWith('--'))) fail(`参数 ${name} 缺少取值：${USAGE}`)
    values.set(name, value)
  }
  return { values, flags }
}

const { values, flags } = parseArgs(process.argv.slice(2))
const root = resolve(values.get('--cwd') ?? '.')

/** 仅在需要默认路径时才推导技能名，显式传参时不写死也不依赖目录形态 */
function owningSlug() {
  const name = resolveOwningSkillName(import.meta.url)
  if (!name) {
    fail('无法从脚本路径推导所属技能名：请显式传 --config 与 --report，或保持脚本位于 skills/ae-<name>/ 下')
  }
  return name
}

const needsSlug = !values.get('--config') || !values.get('--report')
const slug = needsSlug ? owningSlug() : null
const configPath = values.get('--config')
  ? resolve(values.get('--config'))
  : join(skillArtifactDir(slug, root), 'gate.json')
const reportPath = values.get('--report')
  ? resolve(values.get('--report'))
  : join(skillArtifactDir(slug, root), 'gate-report.json')

/* ------------------------------------------------------------------ *
 * 配置校验
 * ------------------------------------------------------------------ */

function readJson(filePath, label) {
  let raw
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch (error) {
    fail(`${label} 读取失败: ${error.message}`)
  }
  if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1)
  try {
    return JSON.parse(raw)
  } catch (error) {
    fail(`${label} 不是合法 JSON: ${error.message}`)
  }
}

function validateConfig(config) {
  const problems = []
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    fail('gate 配置必须是对象')
  }
  if (!Array.isArray(config.checks) || config.checks.length === 0) {
    fail('gate 配置的 checks 必须是非空数组')
  }
  const ids = new Set()
  config.checks.forEach((check, index) => {
    const label = `checks[${index}]`
    if (!check || typeof check !== 'object' || Array.isArray(check)) {
      problems.push(`${label} 不是对象`)
      return
    }
    for (const key of Object.keys(check)) {
      if (!ALLOWED_FIELDS.has(key)) problems.push(`${label} 含未知字段 ${key}`)
    }
    if (typeof check.id !== 'string' || check.id === '') {
      problems.push(`${label}.id 必须是非空字符串`)
    } else if (ids.has(check.id)) {
      problems.push(`${label}.id 重复: ${check.id}`)
    } else {
      ids.add(check.id)
    }
    if (!VALID_KINDS.has(check.kind)) {
      problems.push(`${label}.kind 非法: ${check.kind}（只支持 ${[...VALID_KINDS].join(' / ')}）`)
      return
    }
    if (check.required !== undefined && typeof check.required !== 'boolean') {
      problems.push(`${label}.required 必须是布尔值`)
    }
    if (check.layer !== undefined && typeof check.layer !== 'string') {
      problems.push(`${label}.layer 必须是字符串`)
    }
    if (check.kind === 'command') {
      if (typeof check.command !== 'string' || check.command.trim() === '') {
        problems.push(`${label}.command 必须是非空字符串`)
      }
      if (check.timeoutMs !== undefined && (!Number.isInteger(check.timeoutMs) || check.timeoutMs <= 0)) {
        problems.push(`${label}.timeoutMs 必须是正整数`)
      }
      if (check.cwd !== undefined && typeof check.cwd !== 'string') {
        problems.push(`${label}.cwd 必须是字符串`)
      }
      if (check.patterns !== undefined) problems.push(`${label} 的 kind=command 不接受 patterns`)
    } else {
      if (!Array.isArray(check.patterns) || check.patterns.length === 0) {
        problems.push(`${label}.patterns 必须是非空数组`)
      } else if (check.patterns.some((pattern) => typeof pattern !== 'string' || pattern.trim() === '')) {
        problems.push(`${label}.patterns 每项都必须是非空字符串`)
      }
      if (check.minCount !== undefined && (!Number.isInteger(check.minCount) || check.minCount <= 0)) {
        problems.push(`${label}.minCount 必须是正整数`)
      }
      if (check.command !== undefined) problems.push(`${label} 的 kind=file 不接受 command`)
    }
  })
  if (problems.length > 0) {
    fail(`gate 配置校验失败:\n  ${problems.join('\n  ')}`)
  }
}

/* ------------------------------------------------------------------ *
 * 文件证据检查（* / ? / ** glob）
 * ------------------------------------------------------------------ */

function globToRegExp(pattern) {
  const normalized = pattern.split('\\').join('/')
  let source = ''
  for (let i = 0; i < normalized.length; i += 1) {
    const char = normalized[i]
    if (char === '*') {
      if (normalized[i + 1] === '*') {
        source += '.*'
        i += 1
        if (normalized[i + 1] === '/') i += 1
      } else {
        source += '[^/]*'
      }
    } else if (char === '?') {
      source += '[^/]'
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`^${source}$`)
}

/** 静态前缀目录：首个通配符之前最后一个斜杠所在部分 */
function staticPrefix(pattern) {
  const normalized = pattern.split('\\').join('/')
  const wildcard = normalized.search(/[*?]/)
  const literal = wildcard === -1 ? normalized : normalized.slice(0, wildcard)
  const slash = literal.lastIndexOf('/')
  return slash === -1 ? '.' : literal.slice(0, slash) || '.'
}

function walkFiles(dir, out = []) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      walkFiles(join(dir, entry.name), out)
    } else if (entry.isFile()) {
      out.push(join(dir, entry.name))
    }
  }
  return out
}

function matchPatterns(root, patterns) {
  const matched = new Set()
  const regexps = patterns.map((pattern) => ({ regex: globToRegExp(pattern), prefix: staticPrefix(pattern) }))
  // 一次遍历覆盖所有 pattern：以最浅的静态前缀为遍历根，逐文件比对
  const roots = [...new Set(regexps.map((item) => resolve(root, item.prefix)))]
  for (const base of roots) {
    if (!existsSync(base)) continue
    const files = statSync(base).isDirectory() ? walkFiles(base) : [base]
    for (const file of files) {
      const relPath = relative(root, file).split(sep).join('/')
      if (regexps.some((item) => item.regex.test(relPath))) matched.add(relPath)
    }
  }
  return [...matched].sort()
}

/* ------------------------------------------------------------------ *
 * 执行
 * ------------------------------------------------------------------ */

function tail(text) {
  const value = String(text ?? '').trim()
  return value.length > OUTPUT_TAIL_CHARS ? `…${value.slice(-OUTPUT_TAIL_CHARS)}` : value
}

function runCommandCheck(check, startedAt) {
  const cwd = check.cwd ? resolve(root, check.cwd) : root
  const timeout = check.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const started = Date.now()
  const result = spawnSync(check.command, {
    shell: true,
    cwd,
    timeout,
    encoding: 'utf8',
    env: { ...process.env, AE_GATE: '1' },
  })
  const durationMs = Date.now() - started
  const timedOut = result.error && result.error.code === 'ETIMEDOUT'
  const exitCode = timedOut ? null : result.status
  return {
    status: exitCode === 0 ? 'passed' : 'failed',
    exitCode,
    durationMs,
    timedOut: Boolean(timedOut),
    cwd,
    command: check.command,
    outputTail: tail(`${result.stdout ?? ''}\n${result.stderr ?? ''}`),
    startedAt,
  }
}

function runFileCheck(check) {
  const matched = matchPatterns(root, check.patterns)
  const minCount = check.minCount ?? 1
  return {
    status: matched.length >= minCount ? 'passed' : 'failed',
    minCount,
    matchedCount: matched.length,
    matchedFiles: matched.slice(0, 50),
  }
}

const config = readJson(configPath, `gate 配置 ${configPath}`)
validateConfig(config)

const startedAt = new Date().toISOString()
const gateStarted = Date.now()
const results = config.checks.map((check) => {
  const common = {
    id: check.id,
    kind: check.kind,
    layer: check.layer ?? null,
    required: check.required !== false,
  }
  const outcome = check.kind === 'command' ? runCommandCheck(check, startedAt) : runFileCheck(check)
  return { ...common, ...outcome }
})

const requiredFailed = results.filter((item) => item.required && item.status !== 'passed')
const optionalFailed = results.filter((item) => !item.required && item.status !== 'passed')
const report = {
  name: typeof config.name === 'string' ? config.name : null,
  ok: requiredFailed.length === 0,
  configPath,
  root,
  startedAt,
  durationMs: Date.now() - gateStarted,
  summary: {
    total: results.length,
    passed: results.filter((item) => item.status === 'passed').length,
    failed: results.filter((item) => item.status === 'failed').length,
    requiredFailed: requiredFailed.length,
    optionalFailed: optionalFailed.length,
  },
  checks: results,
}

ensureDir(resolve(reportPath, '..'))
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

if (flags.has('--json')) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
} else if (!flags.has('--quiet')) {
  for (const item of results) {
    const mark = item.status === 'passed' ? 'PASS' : item.required ? 'FAIL' : 'WARN'
    const detail = item.kind === 'command'
      ? `exit=${item.exitCode ?? 'timeout'} ${item.durationMs}ms`
      : `${item.matchedCount}/${item.minCount} 个文件`
    process.stdout.write(`[${mark}] ${item.id}${item.layer ? ` (${item.layer})` : ''} ${detail}\n`)
    if (item.status === 'failed' && item.outputTail) {
      process.stdout.write(`       ${item.outputTail.split('\n').join('\n       ')}\n`)
    }
    if (item.status === 'failed' && item.kind === 'file') {
      process.stdout.write(`       未匹配到足够证据文件：${item.matchedCount}/${item.minCount}\n`)
    }
  }
  const verdict = report.ok ? '交付达标' : '未达交付标准'
  process.stdout.write(`\n${verdict}｜必检 ${results.length - optionalFailed.length} 项，失败 ${requiredFailed.length} 项｜报告 ${reportPath}\n`)
}

process.exitCode = report.ok ? 0 : 1
