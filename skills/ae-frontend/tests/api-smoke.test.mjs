import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'api-smoke.mjs')

/** 起一个进程内假服务：POST 创建、GET 读取、DELETE 删除，并记录收到的 Authorization */
async function startFakeApi() {
  const state = { users: new Map(), nextId: 1, seenTokens: [], requireAuth: false, lastCreateName: null }
  const server = createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(body === undefined ? '' : JSON.stringify(body))
    }
    const authorization = req.headers.authorization
    if (authorization) state.seenTokens.push(authorization)
    if (state.requireAuth && !authorization) return send(401, { code: 401, message: 'Unauthorized' })
    const url = new URL(req.url, 'http://127.0.0.1')
    if (req.method === 'POST' && url.pathname === '/api/users') {
      let body = {}
      req.on('data', () => {})
      req.setEncoding('utf8')
      let raw = ''
      req.on('data', (chunk) => { raw += chunk })
      req.on('end', () => {
        try { body = JSON.parse(raw) } catch { body = {} }
        const id = `u-${state.nextId++}`
        state.lastCreateName = body.name ?? null
        state.users.set(id, { id, name: body.name ?? null, status: 'PENDING' })
        send(201, { data: { id, status: 'PENDING' } })
      })
      return
    }
    if (req.method === 'GET' && /^\/api\/users\/[^/]+$/.test(url.pathname)) {
      const id = url.pathname.split('/').pop()
      const user = state.users.get(id)
      return user ? send(200, { data: user }) : send(404, { code: 404, message: 'Not Found' })
    }
    if (req.method === 'DELETE' && /^\/api\/users\/[^/]+$/.test(url.pathname)) {
      const id = url.pathname.split('/').pop()
      state.users.delete(id)
      return send(204)
    }
    if (req.method === 'GET' && url.pathname === '/api/boom') {
      return send(500, { code: 500, message: 'Internal Server Error' })
    }
    send(404, { code: 404, message: 'Not Found' })
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise((done) => server.close(done)),
  }
}

function run(args, env = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...env },
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('close', (status) => resolvePromise({ status, stdout, stderr }))
  })
}

function writePlan(root, plan) {
  const file = join(root, 'plan.json')
  writeFileSync(file, JSON.stringify(plan))
  return file
}

test('真实请求 + 字段断言 + 按逆序清理', async (t) => {
  const api = await startFakeApi()
  t.after(() => api.close())
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))

  const plan = writePlan(root, {
    baseUrl: api.baseUrl,
    defaultHeaders: { 'Content-Type': 'application/json' },
    checks: [
      {
        id: 'create-user',
        method: 'POST',
        path: '/api/users',
        body: { name: 'smoke-${runId}' },
        expect: {
          status: 201,
          json: [
            { path: 'data.id', type: 'string' },
            { path: 'data.status', equals: 'PENDING' },
          ],
        },
        capture: { userId: 'data.id' },
        cleanup: { method: 'DELETE', path: '/api/users/${userId}' },
      },
      {
        id: 'read-user',
        method: 'GET',
        path: '/api/users/${userId}',
        expect: {
          status: [200],
          json: [
            { path: 'data.id', type: 'string' },
            { path: 'data.name', exists: true },
          ],
        },
      },
    ],
  })

  const reportPath = join(root, 'api-report.json')
  const result = await run(['--cwd', root, '--config', plan, '--report', reportPath])
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(readFileSync(reportPath, 'utf8'))
  assert.equal(report.summary.total, 2)
  assert.equal(report.summary.failed, 0)
  assert.equal(report.cleanups.length, 1)
  assert.equal(api.state.users.size, 0, '清理应按逆序执行并删掉创建的数据')
  assert.equal(api.state.lastCreateName?.startsWith('smoke-run-'), true, '嵌套请求体里的 ${runId} 必须被展开')
})

test('断言失败时 exit 1，且报告带期望值与实际值', async (t) => {
  const api = await startFakeApi()
  t.after(() => api.close())
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  const plan = writePlan(root, {
    baseUrl: api.baseUrl,
    checks: [
      {
        id: 'wrong-status',
        method: 'GET',
        path: '/api/boom',
        expect: { status: 200, json: [{ path: 'code', equals: 500 }] },
      },
    ],
  })
  const reportPath = join(root, 'api-report.json')
  const result = await run(['--cwd', root, '--config', plan, '--report', reportPath])
  assert.equal(result.status, 1)
  const report = JSON.parse(readFileSync(reportPath, 'utf8'))
  assert.equal(report.summary.failed, 1)
  const assertions = report.results[0].assertions
  assert.equal(assertions[0].type, 'status')
  assert.deepEqual(assertions[0].expected, [200])
  assert.equal(assertions[0].actual, 500)
  assert.equal(assertions[1].passed, true)
})

test('未定义变量报错而不是静默留空', async (t) => {
  const api = await startFakeApi()
  t.after(() => api.close())
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  const plan = writePlan(root, {
    baseUrl: api.baseUrl,
    checks: [{ id: 'x', method: 'GET', path: '/api/users/${missingVar}', expect: { status: 200 } }],
  })
  const result = await run(['--cwd', root, '--config', plan, '--report', join(root, 'api-report.json')])
  assert.equal(result.status, 1)
  const report = JSON.parse(readFileSync(join(root, 'api-report.json'), 'utf8'))
  assert.match(report.results[0].assertions[0].actual, /未定义/)
})

test('bearer 认证从环境变量注入并记录到脱敏后的请求', async (t) => {
  const api = await startFakeApi()
  t.after(() => api.close())
  api.state.requireAuth = true
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  const plan = writePlan(root, {
    baseUrl: api.baseUrl,
    auth: { type: 'bearer', tokenEnv: 'FAKE_TEST_TOKEN' },
    checks: [{ id: 'auth-ok', method: 'GET', path: '/api/users/u-1', expect: { status: [200, 404] } }],
  })
  const reportPath = join(root, 'api-report.json')
  const result = await run(['--cwd', root, '--config', plan, '--report', reportPath], { FAKE_TEST_TOKEN: 'secret-token-value' })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(api.state.seenTokens, ['Bearer secret-token-value'])
  const rawReport = readFileSync(reportPath, 'utf8')
  assert.equal(rawReport.includes('secret-token-value'), false, '报告不得出现 token 明文')
})

test('dry-run 不发请求，只展开计划', async (t) => {
  const api = await startFakeApi()
  t.after(() => api.close())
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  const plan = writePlan(root, {
    baseUrl: api.baseUrl,
    checks: [{ id: 'x', method: 'GET', path: '/api/users/1', expect: { status: 200 } }],
  })
  const result = await run(['--cwd', root, '--config', plan, '--report', join(root, 'api-report.json'), '--dry-run'])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(api.state.seenTokens.length, 0)
  const report = JSON.parse(readFileSync(join(root, 'api-report.json'), 'utf8'))
  assert.equal(report.dryRun, true)
  assert.equal(report.results[0].status, 'dry-run')
})

test('NODE_ENV=production 时拒绝运行', async () => {
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  const plan = writePlan(root, { baseUrl: 'http://127.0.0.1:1', checks: [{ id: 'x', method: 'GET', path: '/' }] })
  const result = await run(['--cwd', root, '--config', plan], { NODE_ENV: 'production' })
  assert.equal(result.status, 2)
  assert.match(result.stderr, /安全拒绝/)
})

test('计划非法时 exit 2 并列出全部问题', async () => {
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  const file = writePlan(root, {
    baseUrl: 'ftp://nope',
    checks: [
      { id: 'x', method: 'get', path: '' },
      { id: 'x', method: 'GET', path: '/a', unexpected: true },
      { method: 'GET', path: '/b', expect: { status: 'ok' } },
    ],
  })
  const result = await run(['--cwd', root, '--config', file])
  assert.equal(result.status, 2)
  assert.match(result.stderr, /验收计划校验失败/)
  assert.match(result.stderr, /method 必须是大写 HTTP 方法/)
  assert.match(result.stderr, /baseUrl/)
})

test('未传 --config 时按脚本自身路径推导 ae/<slug>/api-smoke.json', async () => {
  const root = mkdtempSync(join(tmpdir(), 'api-smoke-test-'))
  mkdirSync(join(root, 'skills', 'ae-frontend', 'scripts'), { recursive: true })
  writeFileSync(join(root, 'skills', 'ae-frontend', 'scripts', 'api-smoke.mjs'), readFileSync(SCRIPT))
  mkdirSync(join(root, 'ae', 'frontend'), { recursive: true })
  // 脚本被放在 ae-frontend 下，slug 应推导为 frontend
  const result = await run(['--cwd', root], {})
  assert.equal(result.status, 2)
  assert.match(result.stderr, /api-smoke\.json/)
})
