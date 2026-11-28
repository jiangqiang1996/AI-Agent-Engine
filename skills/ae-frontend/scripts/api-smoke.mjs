#!/usr/bin/env node
/**
 * API 验收执行器（零依赖，随技能分发）
 *
 * 按 JSON 计划逐条发真实请求、断言状态码与响应字段、按依赖逆序清理副作用，
 * 产出结构化报告。把「接口契约验收」变成可重复执行的命令，而不是每次手写探针。
 *
 * 用法：
 *   node scripts/api-smoke.mjs [--config <plan.json>] [--cwd <项目根>] [--report <报告路径>] [--json] [--dry-run]
 *
 *   --cwd     项目根，缺省当前目录；报告默认写 <cwd>/ae/<技能 slug>/verify/api-report.json
 *   --config  验收计划，缺省 <cwd>/ae/<技能 slug>/api-smoke.json
 *   --json    完整报告同时打到 stdout
 *   --dry-run 只校验计划并展开请求，不发请求（联调前自检）
 *
 * 计划格式：
 * {
 *   "baseUrl": "http://localhost:8080",          // 或读 AE_API_BASE_URL
 *   "defaultHeaders": { "Content-Type": "application/json" },
 *   "auth": { "type": "bearer", "tokenEnv": "TEST_TOKEN" },   // bearer | basic | header | none
 *   "checks": [
 *     { "id": "create-user", "method": "POST", "path": "/api/users",
 *       "body": { "name": "smoke-${runId}" },
 *       "expect": { "status": 201, "json": [
 *         { "path": "data.id", "type": "string" },
 *         { "path": "data.status", "equals": "PENDING" }
 *       ] },
 *       "capture": { "userId": "data.id" },
 *       "cleanup": { "method": "DELETE", "path": "/api/users/${userId}" } }
 *   ]
 * }
 *
 * - `${name}` 依次从 capture 结果、环境变量、内置变量（runId / timestamp）取值；未定义即报错，不静默留空
 * - expect.status 可以是数字或数字数组（命中其一即通过）
 * - expect.json 逐项校验：type 检查类型（string/number/boolean/object/array/null），equals 检查字面值，
 *   exists 检查存在性（null 也视为存在）
 * - cleanup 在 finally 中按 checks 逆序执行，失败只告警；irreversible: true 的检查项跳过清理
 * - 输出与报告中的 Authorization / Cookie / token 类字段一律脱敏
 *
 * 退出码：0 全部通过；1 存在失败项或清理失败；2 用法/配置/环境错误（含生产环境拒绝）。
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_TIMEOUT_MS = 30_000
const MAX_BODY_CHARS = 4_000
const SECRET_KEY = /^(authorization|cookie|set-cookie|token|access_?token|refresh_?token|id_?token|password|secret|api-?key)$/i
const ALLOWED_CHECK_FIELDS = new Set(['id', 'method', 'path', 'body', 'headers', 'expect', 'capture', 'cleanup', 'irreversible', 'timeoutMs'])
const ALLOWED_EXPECT_FIELDS = new Set(['status', 'json'])
const ALLOWED_JSON_ASSERT_FIELDS = new Set(['path', 'type', 'equals', 'exists'])
const ALLOWED_AUTH_FIELDS = new Set(['type', 'tokenEnv', 'userEnv', 'passwordEnv', 'headerName', 'valueEnv'])
const VALID_TYPES = new Set(['string', 'number', 'boolean', 'object', 'array', 'null'])

const USAGE = '用法 node scripts/api-smoke.mjs [--config <plan.json>] [--cwd <项目根>] [--report <报告路径>] [--json] [--dry-run]'

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(2)
}

/* ------------------------------------------------------------------ *
 * 参数与路径
 * ------------------------------------------------------------------ */

function parseArgs(argv) {
  const values = new Map()
  const flags = new Set()
  const valueOptions = new Set(['--config', '--cwd', '--report'])
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const eq = arg.indexOf('=')
    const name = eq === -1 ? arg : arg.slice(0, eq)
    if (name === '--json' || name === '--dry-run') {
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

/** 从脚本自身路径推导归属技能名，避免写死；脚本位于 skills/<name>/scripts/ 下 */
function resolveOwningSkillName(scriptUrl) {
  let dir = dirname(fileURLToPath(scriptUrl))
  for (let depth = 0; depth < 5; depth += 1) {
    const name = basename(dir)
    if (/^ae-[a-z0-9-]+$/.test(name)) return name
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

const { values, flags } = parseArgs(process.argv.slice(2))
const root = resolve(values.get('--cwd') ?? '.')
const skillName = resolveOwningSkillName(import.meta.url)
if (!skillName) fail('无法从脚本路径推导所属技能名：请显式传 --config 与 --report')
const slug = skillName.slice(3)
const artifactDir = join(root, 'ae', slug, 'verify')
const configPath = values.get('--config') ? resolve(values.get('--config')) : join(root, 'ae', slug, 'api-smoke.json')
const reportPath = values.get('--report') ? resolve(values.get('--report')) : join(artifactDir, 'api-report.json')
const dryRun = flags.has('--dry-run')

/* ------------------------------------------------------------------ *
 * 计划校验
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

function validatePlan(plan) {
  const problems = []
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) fail('验收计划必须是对象')

  const baseUrl = plan.baseUrl ?? process.env.AE_API_BASE_URL
  if (typeof baseUrl !== 'string' || !/^https?:\/\//i.test(baseUrl)) {
    problems.push('baseUrl 必须是 http(s) 地址（也可用 AE_API_BASE_URL 提供）')
  }
  if (plan.defaultHeaders !== undefined && (typeof plan.defaultHeaders !== 'object' || plan.defaultHeaders === null)) {
    problems.push('defaultHeaders 必须是对象')
  }

  if (plan.auth !== undefined) {
    const auth = plan.auth
    if (!auth || typeof auth !== 'object' || Array.isArray(auth)) {
      problems.push('auth 必须是对象')
    } else {
      for (const key of Object.keys(auth)) {
        if (!ALLOWED_AUTH_FIELDS.has(key)) problems.push(`auth 含未知字段 ${key}`)
      }
      if (!['bearer', 'basic', 'header', 'none'].includes(auth.type)) {
        problems.push(`auth.type 非法: ${auth.type}（bearer / basic / header / none）`)
      }
      if (auth.type === 'bearer' && typeof auth.tokenEnv !== 'string') problems.push('auth.type=bearer 时必须提供 tokenEnv')
      if (auth.type === 'basic' && (typeof auth.userEnv !== 'string' || typeof auth.passwordEnv !== 'string')) {
        problems.push('auth.type=basic 时必须提供 userEnv 与 passwordEnv')
      }
      if (auth.type === 'header' && (typeof auth.headerName !== 'string' || typeof auth.valueEnv !== 'string')) {
        problems.push('auth.type=header 时必须提供 headerName 与 valueEnv')
      }
    }
  }

  if (!Array.isArray(plan.checks) || plan.checks.length === 0) {
    problems.push('checks 必须是非空数组')
  } else {
    const ids = new Set()
    plan.checks.forEach((check, index) => {
      const label = `checks[${index}]`
      if (!check || typeof check !== 'object' || Array.isArray(check)) {
        problems.push(`${label} 不是对象`)
        return
      }
      for (const key of Object.keys(check)) {
        if (!ALLOWED_CHECK_FIELDS.has(key)) problems.push(`${label} 含未知字段 ${key}`)
      }
      if (typeof check.id !== 'string' || check.id === '') {
        problems.push(`${label}.id 必须是非空字符串`)
      } else if (ids.has(check.id)) {
        problems.push(`${label}.id 重复: ${check.id}`)
      } else {
        ids.add(check.id)
      }
      if (typeof check.method !== 'string' || !/^[A-Z]+$/.test(check.method)) {
        problems.push(`${label}.method 必须是大写 HTTP 方法`)
      }
      if (typeof check.path !== 'string' || check.path === '') {
        problems.push(`${label}.path 必须是非空字符串`)
      }
      if (check.timeoutMs !== undefined && (!Number.isInteger(check.timeoutMs) || check.timeoutMs <= 0)) {
        problems.push(`${label}.timeoutMs 必须是正整数`)
      }
      if (check.irreversible !== undefined && typeof check.irreversible !== 'boolean') {
        problems.push(`${label}.irreversible 必须是布尔值`)
      }
      if (check.capture !== undefined) {
        if (!check.capture || typeof check.capture !== 'object' || Array.isArray(check.capture)) {
          problems.push(`${label}.capture 必须是对象`)
        } else {
          for (const [key, path] of Object.entries(check.capture)) {
            if (typeof path !== 'string' || path === '') problems.push(`${label}.capture.${key} 必须是非空字符串路径`)
          }
        }
      }
      if (check.cleanup !== undefined) {
        const cleanups = Array.isArray(check.cleanup) ? check.cleanup : [check.cleanup]
        cleanups.forEach((item, cleanupIndex) => {
          const cleanupLabel = `${label}.cleanup[${cleanupIndex}]`
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            problems.push(`${cleanupLabel} 不是对象`)
            return
          }
          for (const key of Object.keys(item)) {
            if (!ALLOWED_CHECK_FIELDS.has(key)) problems.push(`${cleanupLabel} 含未知字段 ${key}`)
          }
          if (typeof item.method !== 'string' || !/^[A-Z]+$/.test(item.method)) problems.push(`${cleanupLabel}.method 非法`)
          if (typeof item.path !== 'string' || item.path === '') problems.push(`${cleanupLabel}.path 必须是非空字符串`)
        })
      }
      if (check.expect !== undefined) {
        if (!check.expect || typeof check.expect !== 'object' || Array.isArray(check.expect)) {
          problems.push(`${label}.expect 必须是对象`)
          return
        }
        for (const key of Object.keys(check.expect)) {
          if (!ALLOWED_EXPECT_FIELDS.has(key)) problems.push(`${label}.expect 含未知字段 ${key}`)
        }
        if (check.expect.status !== undefined) {
          const status = check.expect.status
          const valid = Number.isInteger(status) || (Array.isArray(status) && status.length > 0 && status.every(Number.isInteger))
          if (!valid) problems.push(`${label}.expect.status 必须是整数或整数数组`)
        }
        if (check.expect.json !== undefined) {
          if (!Array.isArray(check.expect.json)) {
            problems.push(`${label}.expect.json 必须是数组`)
          } else {
            check.expect.json.forEach((assertion, assertIndex) => {
              const assertLabel = `${label}.expect.json[${assertIndex}]`
              if (!assertion || typeof assertion !== 'object' || Array.isArray(assertion)) {
                problems.push(`${assertLabel} 不是对象`)
                return
              }
              for (const key of Object.keys(assertion)) {
                if (!ALLOWED_JSON_ASSERT_FIELDS.has(key)) problems.push(`${assertLabel} 含未知字段 ${key}`)
              }
              if (typeof assertion.path !== 'string' || assertion.path === '') problems.push(`${assertLabel}.path 必须是非空字符串`)
              if (assertion.type !== undefined && !VALID_TYPES.has(assertion.type)) {
                problems.push(`${assertLabel}.type 非法: ${assertion.type}`)
              }
              if (assertion.type === undefined && assertion.equals === undefined && assertion.exists === undefined) {
                problems.push(`${assertLabel} 至少提供 type / equals / exists 之一`)
              }
            })
          }
        }
      }
    })
  }

  if (problems.length > 0) fail(`验收计划校验失败:\n  ${problems.join('\n  ')}`)
  return { baseUrl, plan }
}

/* ------------------------------------------------------------------ *
 * 变量展开与脱敏
 * ------------------------------------------------------------------ */

function makeVars(captured) {
  const builtins = {
    runId: `run-${Date.now()}`,
    timestamp: new Date().toISOString(),
  }
  return (text) => String(text).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (whole, name) => {
    if (name in captured) return String(captured[name])
    if (name in builtins) return builtins[name]
    const fromEnv = process.env[name]
    if (fromEnv !== undefined) return fromEnv
    throw new Error(`变量 ${whole} 未定义（capture / 环境变量 / 内置变量都没有）`)
  })
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, val] of Object.entries(value)) {
      out[key] = SECRET_KEY.test(key) ? '***REDACTED***' : redact(val)
    }
    return out
  }
  return value
}

function truncate(text) {
  const value = String(text ?? '')
  return value.length > MAX_BODY_CHARS ? `${value.slice(0, MAX_BODY_CHARS)}…（已截断 ${value.length} 字符）` : value
}

/* ------------------------------------------------------------------ *
 * 断言
 * ------------------------------------------------------------------ */

function readPath(value, path) {
  return path.split('.').filter(Boolean).reduce((acc, key) => (acc === null || acc === undefined ? undefined : acc[key]), value)
}

function typeOf(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function evaluateJsonAssertions(data, assertions, testName) {
  const results = []
  for (const assertion of assertions) {
    const actual = readPath(data, assertion.path)
    const problems = []
    if (assertion.exists !== undefined) {
      const exists = actual !== undefined
      if (exists !== assertion.exists) problems.push(`exists 期望 ${assertion.exists}，实际 ${exists}`)
    }
    if (assertion.type !== undefined) {
      const actualType = typeOf(actual)
      if (actualType !== assertion.type) problems.push(`type 期望 ${assertion.type}，实际 ${actualType}`)
    }
    if (assertion.equals !== undefined) {
      const equal = JSON.stringify(actual) === JSON.stringify(assertion.equals)
      if (!equal) problems.push(`期望 ${JSON.stringify(assertion.equals)}，实际 ${JSON.stringify(actual)}`)
    }
    results.push({
      path: assertion.path,
      passed: problems.length === 0,
      expected: {
        ...(assertion.exists === undefined ? {} : { exists: assertion.exists }),
        ...(assertion.type === undefined ? {} : { type: assertion.type }),
        ...(assertion.equals === undefined ? {} : { equals: assertion.equals }),
      },
      actual: truncate(JSON.stringify(actual ?? null)),
      message: problems.length ? `${testName} ${assertion.path}: ${problems.join('；')}` : null,
    })
  }
  return results
}

/* ------------------------------------------------------------------ *
 * 请求
 * ------------------------------------------------------------------ */

function buildHeaders(plan, expand) {
  const headers = { ...(plan.defaultHeaders ?? {}) }
  const auth = plan.auth
  if (auth && auth.type !== 'none') {
    if (auth.type === 'bearer') {
      const token = process.env[auth.tokenEnv]
      if (!token) throw new Error(`环境变量 ${auth.tokenEnv} 未设置（bearer token）`)
      headers.Authorization = `Bearer ${token}`
    } else if (auth.type === 'basic') {
      const user = process.env[auth.userEnv]
      const password = process.env[auth.passwordEnv]
      if (!user || !password) throw new Error(`环境变量 ${auth.userEnv} / ${auth.passwordEnv} 未设置（basic auth）`)
      headers.Authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`
    } else if (auth.type === 'header') {
      const value = process.env[auth.valueEnv]
      if (!value) throw new Error(`环境变量 ${auth.valueEnv} 未设置（${auth.headerName}）`)
      headers[auth.headerName] = value
    }
  }
  for (const [key, value] of Object.entries(headers)) {
    headers[key] = expand(value)
  }
  return headers
}

async function sendRequest({ baseUrl, method, path, body, headers, timeoutMs, expand }) {
  const url = new URL(expand(path), baseUrl)
  const options = { method, headers, signal: AbortSignal.timeout(timeoutMs ?? DEFAULT_TIMEOUT_MS) }
  if (body !== undefined) {
    options.body = typeof body === 'string' ? expand(body) : JSON.stringify(expandDeep(body, expand))
  }
  const started = Date.now()
  const response = await fetch(url, options)
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch { /* 非 JSON 响应保留原文 */ }
  return { status: response.status, text, json, durationMs: Date.now() - started, url: url.toString() }
}

/** 递归展开请求体里的字符串变量；未定义变量按 makeVars 的规则报错 */
function expandDeep(value, expand) {
  if (typeof value === 'string') return expand(value)
  if (Array.isArray(value)) return value.map((item) => expandDeep(item, expand))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, val] of Object.entries(value)) out[key] = expandDeep(val, expand)
    return out
  }
  return value
}

/* ------------------------------------------------------------------ *
 * 主流程
 * ------------------------------------------------------------------ */

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    fail('安全拒绝: NODE_ENV=production，禁止运行接口验收脚本')
  }
  const plan = readJson(configPath, `验收计划 ${configPath}`)
  const { baseUrl } = validatePlan(plan)
  if (plan.baseUrl && process.env.AE_API_BASE_URL) {
    process.stderr.write(`提示: 计划 baseUrl 覆盖 AE_API_BASE_URL（${baseUrl}）\n`)
  }

  const captured = {}
  const expand = makeVars(captured)
  const headers = buildHeaders(plan, expand)
  const allowedHosts = (process.env.AE_API_TEST_HOSTS ?? '').split(',').map((item) => item.trim()).filter(Boolean)
  if (allowedHosts.length > 0) {
    const host = new URL(baseUrl).hostname
    if (!allowedHosts.includes(host)) fail(`安全拒绝: ${host} 不在 AE_API_TEST_HOSTS 白名单中`)
  }

  const results = []
  const cleanups = []

  for (const check of plan.checks) {
    const started = Date.now()
    const record = { id: check.id, method: check.method, path: check.path, assertions: [] }
    try {
      if (dryRun) {
        record.status = 'dry-run'
        record.url = new URL(expand(check.path), baseUrl).toString()
      } else {
        const response = await sendRequest({
          baseUrl,
          method: check.method,
          path: check.path,
          body: check.body,
          headers: { ...headers, ...(check.headers ?? {}) },
          timeoutMs: check.timeoutMs,
          expand,
        })
        record.url = response.url
        record.httpStatus = response.status
        record.responseBody = truncate(response.text)

        const expectedStatus = check.expect?.status
        if (expectedStatus !== undefined) {
          const statuses = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus]
          record.assertions.push({
            type: 'status',
            passed: statuses.includes(response.status),
            expected: statuses,
            actual: response.status,
            message: statuses.includes(response.status) ? null : `${check.id}: 状态码期望 ${statuses.join(' / ')}，实际 ${response.status}`,
          })
        }
        if (Array.isArray(check.expect?.json)) {
          if (response.json === null) {
            record.assertions.push({
              type: 'body',
              passed: false,
              expected: 'JSON 响应',
              actual: '非 JSON 或空响应',
              message: `${check.id}: 响应不是合法 JSON`,
            })
          } else {
            for (const assertion of evaluateJsonAssertions(response.json, check.expect.json, check.id)) {
              record.assertions.push({ type: 'body', ...assertion })
            }
          }
        }
        for (const [name, path] of Object.entries(check.capture ?? {})) {
          const value = readPath(response.json, path)
          if (value === undefined) throw new Error(`capture ${name}: 路径 ${path} 不存在`)
          captured[name] = value
        }
        if (check.cleanup && !check.irreversible) {
          const items = Array.isArray(check.cleanup) ? check.cleanup : [check.cleanup]
          for (const item of items) cleanups.push({ ...item, owner: check.id })
        }
        if (check.irreversible) record.irreversible = true
      }
    } catch (error) {
      record.assertions.push({ type: 'runtime', passed: false, expected: '请求成功', actual: error.message, message: `${check.id}: ${error.message}` })
    }
    record.durationMs = Date.now() - started
    if (!dryRun) {
      record.status = record.assertions.some((item) => item.passed === false) ? 'failed' : 'passed'
    }
    results.push(record)
    const mark = record.status === 'passed' ? '✓' : '✗'
    process.stdout.write(`${mark} ${check.id} ${check.method} ${check.path}${record.httpStatus === undefined ? '' : ` → ${record.httpStatus}`} (${record.durationMs}ms)\n`)
    for (const assertion of record.assertions) {
      if (assertion.passed === false) process.stdout.write(`    ${assertion.message}\n`)
    }
  }

  // 清理：按创建逆序；失败只告警，不掩盖验收失败
  const cleanupResults = []
  for (const item of [...cleanups].reverse()) {
    try {
      if (dryRun) {
        cleanupResults.push({ owner: item.owner, method: item.method, path: item.path, status: 'dry-run' })
        continue
      }
      const response = await sendRequest({
        baseUrl,
        method: item.method,
        path: item.path,
        body: item.body,
        headers,
        timeoutMs: item.timeoutMs,
        expand,
      })
      const ok = response.status < 400 || response.status === 404
      cleanupResults.push({ owner: item.owner, method: item.method, path: item.path, httpStatus: response.status, status: ok ? 'passed' : 'failed' })
      if (!ok) process.stderr.write(`清理失败 ${item.owner}: ${item.method} ${item.path} → ${response.status}\n`)
    } catch (error) {
      cleanupResults.push({ owner: item.owner, method: item.method, path: item.path, status: 'failed', error: error.message })
      process.stderr.write(`清理失败 ${item.owner}: ${error.message}\n`)
    }
  }

  const failed = results.filter((item) => item.status === 'failed')
  const cleanupFailed = cleanupResults.filter((item) => item.status === 'failed')
  const report = {
    baseUrl,
    dryRun,
    configPath,
    startedAt: new Date().toISOString(),
    summary: {
      total: results.length,
      passed: results.length - failed.length,
      failed: failed.length,
      cleanupFailed: cleanupFailed.length,
    },
    results: redact(results),
    cleanups: redact(cleanupResults),
  }

  ensureDir(dirname(reportPath))
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  if (flags.has('--json')) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  process.stdout.write(`\n${failed.length === 0 ? '接口验收通过' : '接口验收未通过'}｜${report.summary.passed}/${report.summary.total} 通过｜报告 ${reportPath}\n`)
  return failed.length === 0 && cleanupFailed.length === 0 ? 0 : 1
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error) => {
    process.stderr.write(`验收执行失败: ${error?.message ?? error}\n`)
    process.exitCode = 2
  })
