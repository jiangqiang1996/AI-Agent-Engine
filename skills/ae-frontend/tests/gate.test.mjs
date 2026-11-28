import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'lib', 'gate.mjs')

/** 搭一个含 skills/<技能>/scripts/lib/gate.mjs 的临时项目，验证默认产物路径推导 */
function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'ae-gate-'))
  const libDir = join(root, 'skills', 'ae-frontend', 'scripts', 'lib')
  mkdirSync(libDir, { recursive: true })
  writeFileSync(join(libDir, 'gate.mjs'), readFileSync(SCRIPT))
  writeFileSync(join(libDir, 'ae-paths.mjs'), readFileSync(join(SKILL_DIR, 'scripts', 'lib', 'ae-paths.mjs')))
  return root
}

function writeConfig(root, config) {
  const file = join(root, 'gate.json')
  writeFileSync(file, JSON.stringify(config))
  return file
}

function run(args, options = {}) {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
      ...options,
    })
    return { status: 0, stdout, stderr: '' }
  } catch (error) {
    return { status: error.status, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }
  }
}

test('全部必检项通过时 exit 0，并落盘报告', () => {
  const root = makeProject()
  const config = writeConfig(root, {
    name: 'demo',
    checks: [
      { id: 'ok', kind: 'command', layer: 'static', command: 'node -e "process.exit(0)"' },
    ],
  })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json')])
  assert.equal(result.status, 0)
  const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'))
  assert.equal(report.ok, true)
  assert.equal(report.checks[0].status, 'passed')
  assert.equal(report.checks[0].required, true)
})

test('必检命令非 0 退出时 exit 1，报告记录输出尾部', () => {
  const root = makeProject()
  const config = writeConfig(root, {
    checks: [
      { id: 'fail', kind: 'command', layer: 'static', command: 'node -e "console.error(\'boom\');process.exit(3)"' },
    ],
  })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json')])
  assert.equal(result.status, 1)
  const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'))
  assert.equal(report.ok, false)
  assert.equal(report.checks[0].exitCode, 3)
  assert.match(report.checks[0].outputTail, /boom/)
})

test('required=false 的项失败只告警，不阻断交付', () => {
  const root = makeProject()
  const config = writeConfig(root, {
    checks: [
      { id: 'ok', kind: 'command', command: 'node -e "process.exit(0)"' },
      { id: 'optional', kind: 'file', required: false, patterns: ['nope/*.png'] },
    ],
  })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json')])
  assert.equal(result.status, 0)
  const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'))
  assert.equal(report.ok, true)
  assert.equal(report.summary.optionalFailed, 1)
})

test('file 检查按 glob 统计匹配数，不足 minCount 时失败', () => {
  const root = makeProject()
  mkdirSync(join(root, 'tests', 'e2e', '__screenshots__'), { recursive: true })
  writeFileSync(join(root, 'tests', 'e2e', '__screenshots__', 'a.png'), 'x')
  writeFileSync(join(root, 'tests', 'e2e', '__screenshots__', 'b.png'), 'x')
  const config = writeConfig(root, {
    checks: [
      { id: 'shots', kind: 'file', patterns: ['tests/**/__screenshots__/*.png'], minCount: 2 },
      { id: 'too-many', kind: 'file', patterns: ['tests/**/*.png'], minCount: 3 },
    ],
  })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json')])
  assert.equal(result.status, 1)
  const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'))
  assert.equal(report.checks[0].matchedCount, 2)
  assert.equal(report.checks[0].status, 'passed')
  assert.equal(report.checks[1].status, 'failed')
})

test('* 不跨目录、** 跨目录', () => {
  const root = makeProject()
  mkdirSync(join(root, 'a', 'b'), { recursive: true })
  writeFileSync(join(root, 'a', 'b', 'deep.json'), '{}')
  writeFileSync(join(root, 'a', 'top.json'), '{}')
  const config = writeConfig(root, {
    checks: [
      { id: 'single-star', kind: 'file', patterns: ['a/*.json'], minCount: 1 },
      { id: 'double-star', kind: 'file', patterns: ['a/**/*.json'], minCount: 2 },
    ],
  })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json')])
  assert.equal(result.status, 0)
  const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'))
  assert.equal(report.checks[0].matchedCount, 1)
  assert.equal(report.checks[1].matchedCount, 2)
})

test('未传 --config 时按脚本自身路径推导 ae/<slug>/gate.json', () => {
  const root = makeProject()
  mkdirSync(join(root, 'ae', 'frontend'), { recursive: true })
  writeFileSync(join(root, 'ae', 'frontend', 'gate.json'), JSON.stringify({
    checks: [{ id: 'ok', kind: 'command', command: 'node -e "process.exit(0)"' }],
  }))
  const result = run(['--cwd', root])
  assert.equal(result.status, 0)
  assert.ok(existsSync(join(root, 'ae', 'frontend', 'gate-report.json')))
})

test('配置非法时 exit 2 并给出中文原因', () => {
  const root = makeProject()
  const cases = [
    { checks: [] },
    { checks: [{ id: 'x', kind: 'bogus' }] },
    { checks: [{ id: 'x', kind: 'command' }] },
    { checks: [{ id: 'x', kind: 'file', patterns: [] }] },
    { checks: [{ id: 'x', kind: 'file', patterns: ['a/*.png'], minCount: 0 }] },
    { checks: [{ id: 'x', kind: 'command', command: 'true' }, { id: 'x', kind: 'command', command: 'true' }] },
    { checks: [{ id: 'x', kind: 'command', command: 'true', unknownField: 1 }] },
  ]
  for (const config of cases) {
    const file = writeConfig(root, config)
    const result = run(['--cwd', root, '--config', file, '--report', join(root, 'report.json')])
    assert.equal(result.status, 2)
    assert.match(result.stderr, /配置校验失败|必须/)
  }
})

test('未知参数与缺参时 exit 2', () => {
  const root = makeProject()
  assert.equal(run(['--cwd', root, '--bogus']).status, 2)
  assert.equal(run(['--cwd']).status, 2)
})

test('命令超时视为失败', () => {
  const root = makeProject()
  const config = writeConfig(root, {
    checks: [
      { id: 'slow', kind: 'command', command: 'node -e "setTimeout(()=>{}, 5000)"', timeoutMs: 300 },
    ],
  })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json')])
  assert.equal(result.status, 1)
  const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'))
  assert.equal(report.checks[0].timedOut, true)
  assert.equal(report.checks[0].status, 'failed')
})

test('--json 输出完整报告到 stdout', () => {
  const root = makeProject()
  const config = writeConfig(root, { checks: [{ id: 'ok', kind: 'command', command: 'node -e "process.exit(0)"' }] })
  const result = run(['--cwd', root, '--config', config, '--report', join(root, 'report.json'), '--json'])
  assert.equal(result.status, 0)
  const report = JSON.parse(result.stdout)
  assert.equal(report.ok, true)
})
