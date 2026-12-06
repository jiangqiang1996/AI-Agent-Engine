import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'parse-report.mjs')

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'e2e-suite-report-'))
}

function writeReport(dir, name, data, encoding = 'utf8') {
  const file = join(dir, name)
  const text = typeof data === 'string' ? data : JSON.stringify(data)
  if (encoding === 'utf8-bom') {
    writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]))
  } else if (encoding === 'utf16le') {
    writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]))
  } else if (encoding === 'utf16be') {
    const le = Buffer.from(text, 'utf16le')
    const be = Buffer.alloc(le.length)
    for (let i = 0; i + 1 < le.length; i += 2) {
      be[i] = le[i + 1]
      be[i + 1] = le[i]
    }
    writeFileSync(file, Buffer.concat([Buffer.from([0xfe, 0xff]), be]))
  } else {
    writeFileSync(file, Buffer.from(text, 'utf8'))
  }
  return file
}

/** 构造 Playwright JSON reporter 形态的报告：failureCount 个失败用例 + passCount 个通过用例 */
function buildReport(failureCount, passCount = 0, extra = {}) {
  const specs = []
  for (let i = 0; i < failureCount; i++) {
    specs.push({
      title: `失败用例 ${i}`,
      file: `tests/e2e/spec-${i}.spec.ts`,
      line: i + 1,
      tests: [{
        status: 'unexpected',
        projectName: 'chromium',
        results: [{
          status: 'failed',
          error: { message: `断言失败 ${i}` },
          attachments: [{ name: 'screenshot', path: `shot-${i}.png`, contentType: 'image/png' }],
        }],
      }],
    })
  }
  for (let i = 0; i < passCount; i++) {
    specs.push({
      title: `通过用例 ${i}`,
      file: `tests/e2e/spec-ok-${i}.spec.ts`,
      line: i + 1,
      tests: [{ status: 'expected', projectName: 'chromium', results: [{ status: 'passed' }] }],
    })
  }
  return { suites: [{ title: 'suite', specs }], ...extra }
}

function parseStdout(result) {
  const line = result.stdout.trim().split('\n').filter(Boolean).pop()
  assert.ok(line, `脚本无 stdout 输出: ${result.stderr}`)
  return JSON.parse(line)
}

test('UTF-8（无 BOM）报告可解析', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(2, 1))
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.total, 3)
    assert.equal(out.failed, 2)
    assert.equal(out.passed, 1)
    assert.equal(out.failedTests.length, 2)
    assert.equal(out.failedTests[0].title, '失败用例 0 ｜ chromium')
    assert.equal(out.failedTests[0].file, 'tests/e2e/spec-0.spec.ts')
    assert.equal(out.failedTests[0].line, 1)
    assert.ok(out.failedTests[0].error.includes('断言失败 0'), out.failedTests[0].error)
    assert.deepEqual(out.failedTests[0].attachments, [
      { name: 'screenshot', path: 'shot-0.png', contentType: 'image/png' },
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('UTF-8 BOM 报告可解析（非 ASCII 标题不损坏）', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1)
    report.suites[0].specs[0].title = '中文用例标题'
    const file = writeReport(dir, 'pw-report-bom.json', report, 'utf8-bom')
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.failed, 1)
    assert.ok(out.failedTests[0].title.includes('中文用例标题'), out.failedTests[0].title)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('UTF-16LE BOM 报告可解析（PowerShell 重定向兜底）', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1)
    report.suites[0].specs[0].title = '中文用例标题'
    const file = writeReport(dir, 'pw-report-utf16.json', report, 'utf16le')
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.failed, 1)
    assert.ok(out.failedTests[0].title.includes('中文用例标题'), out.failedTests[0].title)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('报告文件缺失 → exit 2 + 中文提示', () => {
  const dir = tempDir()
  try {
    const r = run([join(dir, 'missing.json')])
    assert.equal(r.status, 2, `stdout=${r.stdout}`)
    assert.ok(r.stderr.includes('报告读取失败'), r.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('报告内容非合法 JSON → exit 2 + 中文提示', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'bad.json', '{ 非法 JSON')
    const r = run([file])
    assert.equal(r.status, 2, `stdout=${r.stdout}`)
    assert.ok(r.stderr.includes('报告读取失败'), r.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('缺少报告路径参数 → exit 2', () => {
  const r = run([])
  assert.equal(r.status, 2, `stdout=${r.stdout}`)
  assert.ok(r.stderr.includes('缺少报告路径参数'), r.stderr)
})

test('--max-failures 非法值 → exit 2', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(1))
    const r = run([file, '--max-failures', 'abc'])
    assert.equal(r.status, 2, `stdout=${r.stdout}`)
    assert.ok(r.stderr.includes('--max-failures'), r.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stats 段存在时以其为准（覆盖 walk 口径计数）', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1, 1, { stats: { expected: 7, unexpected: 3, flaky: 1, skipped: 2 } })
    const file = writeReport(dir, 'pw-report.json', report)
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.passed, 7)
    assert.equal(out.failed, 3)
    assert.equal(out.flaky, 1)
    assert.equal(out.skipped, 2)
    assert.equal(out.total, 13)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stats 缺失时按 walk 口径计数', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(2, 3))
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.total, 5)
    assert.equal(out.failed, 2)
    assert.equal(out.passed, 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('失败数恰好等于上限 → truncated=false', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(2))
    const r = run([file, '--max-failures', '2'])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.failed, 2)
    assert.equal(out.failedTests.length, 2)
    assert.equal(out.truncated, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('失败数超过上限 → truncated=true 且只保留前 N 项', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(5))
    const r = run([file, '--max-failures', '2'])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.failed, 5)
    assert.equal(out.failedTests.length, 2)
    assert.equal(out.truncated, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('失败数少于上限 → truncated=false', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(1))
    const r = run([file, '--max-failures', '10'])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.failedTests.length, 1)
    assert.equal(out.truncated, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('根级 errors 非空时透出（运行未成功信号）', () => {
  const dir = tempDir()
  try {
    const report = buildReport(0, 1, { errors: [{ message: 'global setup 失败' }] })
    const file = writeReport(dir, 'pw-report.json', report)
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.errors.length, 1)
    assert.ok(out.errors[0].includes('global setup 失败'), out.errors[0])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('UTF-16BE BOM 报告可解析（字节序交换分支）', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1)
    report.suites[0].specs[0].title = '大端标题'
    const file = writeReport(dir, 'pw-report-utf16be.json', report, 'utf16be')
    const r = run([file])
    assert.equal(r.status, 0, r.stderr)
    const out = parseStdout(r)
    assert.equal(out.failed, 1)
    assert.ok(out.failedTests[0].title.includes('大端标题'), out.failedTests[0].title)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('嵌套 suites 递归统计，flaky / skipped / expected 分别归位', () => {
  const dir = tempDir()
  try {
    const report = {
      suites: [{
        title: '外层',
        suites: [{
          title: '内层',
          specs: [
            { title: '失败', tests: [{ status: 'unexpected', results: [{ status: 'failed', error: { message: 'boom' } }] }] },
            { title: '抖动', tests: [{ status: 'flaky', results: [{ status: 'passed' }] }] },
            { title: '跳过', tests: [{ status: 'skipped', results: [] }] },
            { title: '通过', tests: [{ status: 'expected', results: [{ status: 'passed' }] }] },
          ],
        }],
      }],
    }
    const file = writeReport(dir, 'nested.json', report)
    const out = parseStdout(run([file]))
    assert.deepEqual(
      { total: out.total, passed: out.passed, failed: out.failed, flaky: out.flaky, skipped: out.skipped },
      { total: 4, passed: 1, failed: 1, flaky: 1, skipped: 1 },
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--max-failures 必须是正整数：0 / 负数 / 缺值都 exit 2', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'pw-report.json', buildReport(1))
    for (const args of [[file, '--max-failures', '0'], [file, '--max-failures', '-1'], [file, '--max-failures']]) {
      const r = run(args)
      assert.equal(r.status, 2, `应拒绝 ${args.join(' ')}：stdout=${r.stdout}`)
      assert.ok(r.stderr.includes('--max-failures'), r.stderr)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('默认最多保留 50 条失败用例，超过上限标记 truncated', () => {
  const dir = tempDir()
  try {
    const file = writeReport(dir, 'many.json', buildReport(55))
    const out = parseStdout(run([file]))
    assert.equal(out.failed, 55)
    assert.equal(out.failedTests.length, 50)
    assert.equal(out.truncated, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('失败用例取第一个非 passed 结果：error 回退 stack，attachments 跨结果合并并补默认值', () => {
  const dir = tempDir()
  try {
    const report = {
      suites: [{
        specs: [{
          title: '重试后失败',
          file: 'tests/e2e/retry.spec.ts',
          tests: [{
            status: 'unexpected',
            projectName: 'webkit',
            results: [
              { status: 'passed', attachments: [{ name: 'trace', path: 'trace.zip' }] },
              { status: 'failed', error: { stack: '堆栈里的错误' }, attachments: [{ name: 'screenshot', path: 's.png', contentType: 'image/png' }] },
            ],
          }],
        }],
      }],
    }
    const out = parseStdout(run([writeReport(dir, 'retry.json', report)]))
    assert.equal(out.failedTests[0].title, '重试后失败 ｜ webkit')
    assert.equal(out.failedTests[0].error, '堆栈里的错误')
    assert.deepEqual(out.failedTests[0].attachments, [
      { name: 'trace', path: 'trace.zip', contentType: '' },
      { name: 'screenshot', path: 's.png', contentType: 'image/png' },
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('超长错误与根级错误都按长度 / 条数截断', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1, 0, {
      errors: Array.from({ length: 12 }, (_, i) => ({ message: `err-${i}-${'x'.repeat(3000)}` })),
    })
    report.suites[0].specs[0].tests[0].results[0].error = { message: 'y'.repeat(3000) }
    const out = parseStdout(run([writeReport(dir, 'truncate.json', report)]))
    assert.equal(out.failedTests[0].error.length, 2000)
    assert.equal(out.errors.length, 10)
    assert.equal(out.fatalErrorsTruncated, true)
    assert.ok(out.errors[0].startsWith('err-0-'))
    assert.equal(out.errors[0].length, 2000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('根级 errors 兼容字符串与 { value }，缺失字段的用例降级为空值', () => {
  const dir = tempDir()
  try {
    const report = {
      suites: [{ specs: [{ tests: [{ status: 'unexpected', results: [{ status: 'failed' }] }] }] }],
      errors: ['纯字符串错误', { value: 'value 字段错误' }],
    }
    const out = parseStdout(run([writeReport(dir, 'shapes.json', report)]))
    assert.deepEqual(out.errors, ['纯字符串错误', 'value 字段错误'])
    assert.equal(out.failedTests[0].title, '')
    assert.equal(out.failedTests[0].file, '')
    assert.equal(out.failedTests[0].line, null)
    assert.equal(out.failedTests[0].error, '')
    assert.deepEqual(out.failedTests[0].attachments, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stats 字段不是整数时不采信，回退 walk 口径', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1, 2, { stats: { expected: '7', unexpected: 3 } })
    const out = parseStdout(run([writeReport(dir, 'stats-bad.json', report)]))
    assert.equal(out.total, 3)
    assert.equal(out.failed, 1)
    assert.equal(out.passed, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stats 只有部分字段时，缺失的 flaky / skipped 保留 walk 口径', () => {
  const dir = tempDir()
  try {
    const report = buildReport(1, 1)
    report.suites[0].specs.push({ title: '抖动', tests: [{ status: 'flaky', results: [] }] })
    report.stats = { expected: 9, unexpected: 4 }
    const out = parseStdout(run([writeReport(dir, 'stats-partial.json', report)]))
    assert.equal(out.passed, 9)
    assert.equal(out.failed, 4)
    assert.equal(out.flaky, 1, 'stats 没给 flaky 时保留 walk 结果')
    assert.equal(out.skipped, 0)
    assert.equal(out.total, 14)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('空报告与畸形 suites：不崩溃，计数全零', () => {
  const dir = tempDir()
  try {
    const out = parseStdout(run([writeReport(dir, 'empty.json', { suites: [] })]))
    assert.deepEqual(
      { total: out.total, failed: out.failed, passed: out.passed, errors: out.errors, failedTests: out.failedTests },
      { total: 0, failed: 0, passed: 0, errors: [], failedTests: [] },
    )
    const weird = parseStdout(run([writeReport(dir, 'weird.json', { suites: [null, { specs: 'nope' }, { specs: [{ tests: 'nope' }] }] })]))
    assert.equal(weird.total, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
