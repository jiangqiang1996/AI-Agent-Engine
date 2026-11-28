import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'preflight.mjs')

function run(args, options = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', ...options })
}

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'release-preflight-'))
}

function parseStdout(result) {
  const line = result.stdout.trim().split('\n').filter(Boolean).pop()
  assert.ok(line, `脚本无 stdout 输出: ${result.stderr}`)
  return JSON.parse(line)
}

function findCheck(payload, name) {
  return payload.checks.find((item) => item.name === name)
}

test('未知参数被拒绝：exit 2 + 中文提示', () => {
  const r = run(['--bogus'])
  assert.equal(r.status, 2)
  assert.ok(r.stderr.includes('未知参数'), r.stderr)
  assert.ok(r.stderr.includes('--bogus'), r.stderr)
})

test('选项缺取值被拒绝：exit 2', () => {
  const r = run(['--env'])
  assert.equal(r.status, 2)
  assert.ok(r.stderr.includes('缺少取值'), r.stderr)
})

test('合法输入：ok 为 true 且退出码 0，写出结果文件', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.2.3' }))
    const r = run(['--root', root, '--env', 'staging', '--version', '1.2.3'], {
      env: { ...process.env, DEPLOY_TOKEN: 'secret' },
    })
    assert.equal(r.status, 0, r.stderr)
    const payload = parseStdout(r)
    assert.equal(payload.ok, true)
    assert.equal(payload.env, 'staging')
    assert.equal(payload.version, '1.2.3')
    assert.equal(findCheck(payload, 'env').ok, true)
    assert.equal(findCheck(payload, 'version').ok, true)
    const outFile = join(root, 'ae', 'release', 'preflight.json')
    assert.ok(existsSync(outFile), '应写出默认产物路径')
    assert.equal(JSON.parse(readFileSync(outFile, 'utf8')).ok, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('artifact 存在时该项通过', () => {
  const root = tempRoot()
  try {
    const artifact = join(root, 'dist')
    mkdirSync(artifact, { recursive: true })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run(['--root', root, '--version', '1.0.0', '--artifact', artifact])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(findCheck(parseStdout(r), 'artifact').ok, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('artifact 不存在时该项不通过且 ok 为 false', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run(['--root', root, '--version', '1.0.0', '--artifact', join(root, 'dist')])
    assert.equal(r.status, 1)
    const payload = parseStdout(r)
    assert.equal(findCheck(payload, 'artifact').ok, false)
    assert.equal(payload.ok, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('非法环境：ok 为 false 且退出码 1', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run(['--root', root, '--env', 'production'])
    assert.equal(r.status, 1)
    assert.equal(parseStdout(r).ok, false)
    assert.equal(findCheck(parseStdout(r), 'env').ok, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('非法版本号：该项不通过', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run(['--root', root, '--version', 'v1.2'])
    assert.equal(r.status, 1)
    assert.equal(findCheck(parseStdout(r), 'version').ok, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('版本号缺省时从 package.json 读取', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '2.3.4' }))
    const r = run(['--root', root])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(parseStdout(r).version, '2.3.4')
    assert.equal(findCheck(parseStdout(r), 'version').ok, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('未提供版本号且无 package.json：version 项不通过', () => {
  const root = tempRoot()
  try {
    const r = run(['--root', root])
    assert.equal(r.status, 1)
    assert.equal(findCheck(parseStdout(r), 'version').ok, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('未指定 --artifact 时为信息项，不影响 ok', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run(['--root', root])
    assert.equal(r.status, 0, r.stderr)
    const item = findCheck(parseStdout(r), 'artifact')
    assert.equal(item.informational, true)
    assert.equal(item.ok, true)
    assert.equal(parseStdout(r).ok, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('必需环境变量缺失时不通过，提供后通过', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const missing = run(['--root', root, '--require-env', 'DEPLOY_MISSING'], { env: { ...process.env } })
    assert.equal(missing.status, 1)
    assert.equal(findCheck(parseStdout(missing), 'env-var:DEPLOY_MISSING').ok, false)

    const provided = run(['--root', root, '--require-env', 'DEPLOY_PRESENT'], {
      env: { ...process.env, DEPLOY_PRESENT: 'value' },
    })
    assert.equal(provided.status, 0, provided.stderr)
    assert.equal(findCheck(parseStdout(provided), 'env-var:DEPLOY_PRESENT').ok, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--out 覆盖结果路径', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run(['--root', root, '--out', 'custom/preflight.json'])
    assert.equal(r.status, 0, r.stderr)
    assert.ok(existsSync(join(root, 'custom', 'preflight.json')))
    assert.ok(!existsSync(join(root, 'ae', 'release', 'preflight.json')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('等号写法 --env=dev 被接受', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }))
    const r = run([`--root=${root}`, '--env=dev'])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(parseStdout(r).env, 'dev')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
