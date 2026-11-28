import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'triage.mjs')

function run(args, options = {}) {
  return execFileSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
    ...options,
  })
}

function failure(overrides = {}) {
  return {
    testLayer: 'unit',
    failureType: 'assertion',
    testName: 'case-1',
    stackTrace: 'at Object.<anonymous>',
    expected: '1',
    actual: '2',
    ...overrides,
  }
}

test('规则 1：环境信号判定为环境问题并自动修环境', () => {
  const out = JSON.parse(run(['--json', JSON.stringify([failure({ stackTrace: 'Error: connect ECONNREFUSED 127.0.0.1:8080' })])]))
  assert.equal(out.auto, true)
  assert.equal(out.rootCause, 'env')
  assert.equal(out.dispatchTarget, 'env-fix')
  assert.equal(out.rule, 1)
  assert.deepEqual(out.matchedSignals, ['service-unreachable'])
  assert.ok(out.envHints.length > 0)
  assert.ok(out.nextAction.length > 0)
})

test('规则 1：浏览器内核缺失同样按环境处理', () => {
  const out = JSON.parse(run([
    '--json',
    JSON.stringify([failure({ failureType: 'env', stackTrace: "browserType.launch: Executable doesn't exist at /ms-playwright/chromium" })]),
  ]))
  assert.equal(out.rootCause, 'env')
  assert.equal(out.dispatchTarget, 'env-fix')
  assert.deepEqual(out.matchedSignals, ['browser-missing'])
})

test('规则 2：测试自身错误判定为 self-fix', () => {
  const out = JSON.parse(run(['--json', JSON.stringify([failure({ stackTrace: 'ReferenceError: foo is not defined' })])]))
  assert.equal(out.rootCause, 'test')
  assert.equal(out.dispatchTarget, 'self-fix')
  assert.equal(out.rule, 2)
  assert.equal(out.auto, true)
})

test('规则 2：定位器失效判定为 self-fix 而非环境问题', () => {
  const out = JSON.parse(run([
    '--json',
    JSON.stringify([failure({ testLayer: 'e2e', failureType: 'selector', stackTrace: 'waiting for locator("button") to be visible' })]),
  ]))
  assert.equal(out.dispatchTarget, 'self-fix')
  assert.equal(out.matchedSignals.length > 0, true)
})

test('规则 1 优先于规则 2：环境信号与测试信号同时出现时先修环境', () => {
  const out = JSON.parse(run([
    '--json',
    JSON.stringify([failure({ stackTrace: 'ECONNREFUSED\nReferenceError: foo is not defined' })]),
  ]))
  assert.equal(out.rule, 1)
  assert.equal(out.dispatchTarget, 'env-fix')
})

test('规则 3：全量失败且无单点信号时按环境处理', () => {
  const out = JSON.parse(run(['--json', JSON.stringify([failure(), failure()]), '--total', '2']))
  assert.equal(out.rootCause, 'env')
  assert.equal(out.dispatchTarget, 'env-fix')
  assert.equal(out.rule, 3)
  assert.equal(out.confidence, 'medium')
})

test('规则 4：无需求规格时以实现契约为基准继续语义诊断', () => {
  const out = JSON.parse(run(['--json', JSON.stringify([failure()])]))
  assert.equal(out.needsAgentDiagnosis, true)
  assert.equal(out.rule, 4)
  assert.equal(out.baseline, 'implementation')
  assert.equal(out.auto, true)
  assert.equal(out.baselinePaths.requirementPath, null)
  assert.ok(out.instructions.length > 0)
})

test('规则 4：有需求规格时基线为 spec', () => {
  const out = JSON.parse(run([
    '--json', JSON.stringify([failure()]),
    '--requirement', 'docs/requirements.md',
  ]))
  assert.equal(out.needsAgentDiagnosis, true)
  assert.equal(out.baseline, 'spec')
  assert.equal(out.baselinePaths.requirementPath, 'docs/requirements.md')
})

test('规则 4 的失败项带上完整的失败字段（含 stackTrace）', () => {
  const out = JSON.parse(run([
    '--json', JSON.stringify([failure()]),
    '--requirement', 'docs/requirements.md',
  ]))
  assert.equal(out.failures[0].stackTrace, 'at Object.<anonymous>')
  assert.equal(out.failures[0].expected, '1')
  assert.equal(out.failures[0].actual, '2')
})

test('用例规格路径可单独提供', () => {
  const out = JSON.parse(run([
    '--json', JSON.stringify([failure()]),
    '--case-spec', 'docs/test-cases.md',
  ]))
  assert.equal(out.needsAgentDiagnosis, true)
  assert.equal(out.baseline, 'spec')
  assert.equal(out.baselinePaths.caseSpecPath, 'docs/test-cases.md')
})

test('集成层标识合法', () => {
  const out = JSON.parse(run([
    '--json', JSON.stringify([failure({ testLayer: 'integration' })]),
    '--requirement', 'docs/requirements.md',
  ]))
  assert.equal(out.needsAgentDiagnosis, true)
  assert.equal(out.failures[0].testLayer, 'integration')
})

test('--json 接受顶层对象形态（与 --input 一致）', () => {
  const out = JSON.parse(run([
    '--json', JSON.stringify({ failures: [failure()], requirementPath: 'docs/requirements.md' }),
  ]))
  assert.equal(out.needsAgentDiagnosis, true)
  assert.equal(out.baselinePaths.requirementPath, 'docs/requirements.md')
})

test('带 BOM 的输入文件可被解析', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'ae-triage-')), 'failures.json')
  writeFileSync(file, `\uFEFF${JSON.stringify([failure()])}`, 'utf8')
  const out = JSON.parse(run(['--input', file]))
  assert.equal(out.rule, 4)
})

test('stackTrace / expected / actual 缺省时按空串补齐', () => {
  const out = JSON.parse(run([
    '--json', JSON.stringify([{ testLayer: 'unit', failureType: 'assertion', testName: 'case-2' }]),
    '--requirement', 'docs/requirements.md',
  ]))
  assert.equal(out.failures[0].stackTrace, '')
  assert.equal(out.failures[0].expected, '')
  assert.equal(out.failures[0].actual, '')
})

test('输入缺少必填字段时返回退出码 1', () => {
  assert.throws(
    () => run(['--json', JSON.stringify([{ testLayer: 'unit' }])]),
    (error) => error.status === 1,
  )
})

test('非法 testLayer 被拒绝', () => {
  assert.throws(
    () => run(['--json', JSON.stringify([failure({ testLayer: 'api' })])]),
    (error) => error.status === 1,
  )
})

test('任何分支都不输出需要人工确认的分派目标', () => {
  const cases = [
    [failure({ stackTrace: 'ECONNREFUSED' })],
    [failure({ stackTrace: 'ReferenceError: x is not defined' })],
    [failure()],
    [failure(), failure()],
  ]
  for (const failures of cases) {
    const out = JSON.parse(run(['--json', JSON.stringify(failures), '--total', String(failures.length)]))
    assert.equal(out.auto, true)
    assert.notEqual(out.dispatchTarget, 'manual')
    assert.notEqual(out.dispatchTarget, 'escalate')
  }
})
