import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'check-env.mjs')

function run(args, options = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', ...options })
}

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'e2e-suite-checkenv-'))
}

function parseStdout(result) {
  const line = result.stdout.trim().split('\n').filter(Boolean).pop()
  assert.ok(line, `脚本无 stdout 输出: ${result.stderr}`)
  return JSON.parse(line)
}

function findCheck(payload, name) {
  const item = payload.checks.find(c => c.name === name)
  assert.ok(item, `缺少检查项 ${name}: ${JSON.stringify(payload.checks.map(c => c.name))}`)
  return item
}

test('未传 --electron-entry 时自动定位构建产物入口（不阻断 ok）', () => {
  const root = tempRoot()
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo' }))
  writeFileSync(join(root, 'playwright.config.ts'), 'export default {}')
  mkdirSync(join(root, 'out', 'main'), { recursive: true })
  writeFileSync(join(root, 'out', 'main', 'index.js'), '')
  const result = run(['--root', root])
  const json = parseStdout(result)
  const entry = json.checks.find((item) => item.name === 'electron-entry')
  assert.ok(entry, '信息项 electron-entry 恒存在')
  assert.equal(entry.informational, true)
  assert.match(entry.detail, /out\/main\/index\.js/)
})

test('自动定位不到入口时给出可操作提示而非报错', () => {
  const root = tempRoot()
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo' }))
  writeFileSync(join(root, 'playwright.config.ts'), 'export default {}')
  const result = run(['--root', root])
  const json = parseStdout(result)
  const entry = json.checks.find((item) => item.name === 'electron-entry')
  assert.equal(entry.informational, true)
  assert.match(entry.detail, /--electron-entry/)
})

test('--root <路径> 空格写法被接受并生效', () => {
  const root = tempRoot()
  try {
    const r = run(['--root', root])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(parseStdout(r).root, resolve(root))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--root=<路径> 等号写法被接受并生效', () => {
  const root = tempRoot()
  try {
    const r = run([`--root=${root}`])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(parseStdout(r).root, resolve(root))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--config=<路径> 等号写法被接受并生效', () => {
  const root = tempRoot()
  try {
    const r = run([`--root=${root}`, '--config=playwright.custom.config.ts'])
    assert.equal(r.status, 0, r.stderr)
    const config = findCheck(parseStdout(r), 'config')
    assert.equal(config.ok, false)
    assert.ok(config.detail.includes('playwright.custom.config.ts'), config.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--electron-entry=<路径> 等号写法被接受并生效', () => {
  const root = tempRoot()
  try {
    const r = run([`--root=${root}`, '--electron-entry=out/main/index.js'])
    assert.equal(r.status, 0, r.stderr)
    const entry = findCheck(parseStdout(r), 'electron-entry')
    assert.equal(entry.ok, false)
    assert.equal(entry.detail, resolve(root, 'out', 'main', 'index.js'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('未知参数（空格写法）被拒绝：exit 2 + 中文提示', () => {
  const r = run(['--bogus'])
  assert.equal(r.status, 2, `stdout=${r.stdout} stderr=${r.stderr}`)
  assert.ok(r.stderr.includes('未知参数'), r.stderr)
  assert.ok(r.stderr.includes('--bogus'), r.stderr)
})

test('未知参数（等号写法）被拒绝：exit 2 + 中文提示', () => {
  const r = run(['--bogus=1'])
  assert.equal(r.status, 2, `stdout=${r.stdout} stderr=${r.stderr}`)
  assert.ok(r.stderr.includes('未知参数'), r.stderr)
  assert.ok(r.stderr.includes('--bogus'), r.stderr)
})

test('选项缺取值被拒绝：exit 2 + 中文提示', () => {
  const r = run(['--root'])
  assert.equal(r.status, 2, `stdout=${r.stdout} stderr=${r.stderr}`)
  assert.ok(r.stderr.includes('缺少取值'), r.stderr)
})

test('--root=<空值> 被拒绝：exit 2', () => {
  const r = run(['--root='])
  assert.equal(r.status, 2, `stdout=${r.stdout} stderr=${r.stderr}`)
  assert.ok(r.stderr.includes('缺少取值'), r.stderr)
})

test('npm-scripts 信息项恒定存在：package.json 有测试脚本时列出脚本', () => {
  const root = tempRoot()
  try {
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'demo',
        scripts: { test: 'vitest run', 'test:e2e': 'playwright test', build: 'vite build' },
      }),
      'utf-8',
    )
    const r = run([`--root=${root}`])
    assert.equal(r.status, 0, r.stderr)
    const item = findCheck(parseStdout(r), 'npm-scripts')
    assert.equal(item.informational, true)
    assert.ok(item.detail.includes('test:e2e='), item.detail)
    assert.ok(item.detail.includes('test='), item.detail)
    assert.ok(!item.detail.includes('build='), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('npm-scripts 信息项恒定存在：package.json 缺失时给出缺失说明', () => {
  const root = tempRoot()
  try {
    const r = run([`--root=${root}`])
    assert.equal(r.status, 0, r.stderr)
    const item = findCheck(parseStdout(r), 'npm-scripts')
    assert.equal(item.informational, true)
    assert.ok(item.detail.includes('package.json 缺失'), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('npm-scripts 信息项恒定存在：package.json 解析失败时给出解析失败说明', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), '{ 这不是合法 JSON', 'utf-8')
    const r = run([`--root=${root}`])
    assert.equal(r.status, 0, r.stderr)
    const item = findCheck(parseStdout(r), 'npm-scripts')
    assert.equal(item.informational, true)
    assert.ok(item.detail.includes('package.json 解析失败'), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('npm-scripts 信息项恒定存在：package.json 无 scripts 时给出补齐提示', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo' }), 'utf-8')
    const r = run([`--root=${root}`])
    assert.equal(r.status, 0, r.stderr)
    const item = findCheck(parseStdout(r), 'npm-scripts')
    assert.equal(item.informational, true)
    assert.ok(item.detail.includes('无测试相关脚本'), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('信息项不计入 ok 判定，硬性项失败时 ok=false', () => {
  const root = tempRoot()
  try {
    const r = run([`--root=${root}`])
    assert.equal(r.status, 0, r.stderr)
    const payload = parseStdout(r)
    const informational = payload.checks.filter(c => c.informational).map(c => c.name)
    assert.ok(informational.includes('npm-scripts'), informational.join(','))
    assert.ok(informational.includes('e2e-layout'), informational.join(','))
    assert.ok(informational.includes('artifacts'), informational.join(','))
    // 空目录缺 Playwright 依赖与配置 → 硬性项失败
    assert.equal(payload.ok, false)
    assert.equal(findCheck(payload, 'playwright-dep').ok, false)
    assert.match(findCheck(payload, 'e2e-layout').detail, /未发现既有 e2e 目录/)
    assert.match(findCheck(payload, 'artifacts').detail, /未发现产物目录/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('playwright-dep：dependencies 里的 @playwright/test 同样认', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { '@playwright/test': '1.51.0' } }))
    const item = findCheck(parseStdout(run([`--root=${root}`])), 'playwright-dep')
    assert.equal(item.ok, true)
    assert.ok(item.detail.includes('1.51.0'), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('playwright-dep：package.json 坏 JSON 时说明解析失败', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'package.json'), '{ 坏 JSON')
    const item = findCheck(parseStdout(run([`--root=${root}`])), 'playwright-dep')
    assert.equal(item.ok, false)
    assert.ok(item.detail.includes('解析失败'), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--config 指向已存在的自定义配置文件时通过', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'custom.config.ts'), 'export default {}')
    const item = findCheck(parseStdout(run([`--root=${root}`, '--config', 'custom.config.ts'])), 'config')
    assert.equal(item.ok, true)
    assert.equal(item.detail, resolve(root, 'custom.config.ts'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--root 支持相对路径（按子进程 cwd 解析）', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'proj'))
    const r = run(['--root', 'proj'], { cwd: root })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(parseStdout(r).root, resolve(root, 'proj'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('browsers：bundled 目录只统计浏览器包，ffmpeg 等辅助组件不算', () => {
  const root = tempRoot()
  const browsers = tempRoot()
  try {
    mkdirSync(join(browsers, 'ffmpeg-1006'))
    mkdirSync(join(browsers, 'chromium-1200'))
    mkdirSync(join(browsers, 'webkit-2100'))
    const r = run([`--root=${root}`], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsers } })
    const item = findCheck(parseStdout(r), 'browsers')
    assert.equal(item.ok, true)
    assert.ok(item.detail.includes('chromium-1200'), item.detail)
    assert.ok(item.detail.includes('webkit-2100'), item.detail)
    assert.ok(!item.detail.includes('ffmpeg'), '辅助组件不能算浏览器包')
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(browsers, { recursive: true, force: true })
  }
})

test('browsers：只有辅助组件且无本机浏览器可复用时给出安装提示', { skip: process.platform !== 'win32' ? '仅在 Windows 上可确定地清空浏览器候选' : undefined }, () => {
  const root = tempRoot()
  const browsers = tempRoot()
  const empty = tempRoot()
  try {
    mkdirSync(join(browsers, 'ffmpeg-1006'))
    const env = {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: browsers,
      ProgramFiles: empty,
      'ProgramFiles(x86)': empty,
      LocalAppData: empty,
      PATH: '',
    }
    const payload = parseStdout(run([`--root=${root}`], { env }))
    const item = findCheck(payload, 'browsers')
    assert.equal(item.ok, false)
    assert.ok(item.detail.includes('ffmpeg'), item.detail)
    assert.ok(item.detail.includes('playwright install'), item.detail)
    assert.ok(findCheck(payload, 'system-browser').detail.includes('未发现本机'), payload.checks)
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(browsers, { recursive: true, force: true })
    rmSync(empty, { recursive: true, force: true })
  }
})

test('electron 目标：显式入口存在即通过，browsers 降为信息项', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'out', 'main'), { recursive: true })
    writeFileSync(join(root, 'out', 'main', 'index.js'), '')
    const payload = parseStdout(run([`--root=${root}`, '--electron-entry=out/main/index.js']))
    assert.equal(findCheck(payload, 'electron-entry').ok, true)
    assert.equal(findCheck(payload, 'browsers').informational, true)
    assert.match(findCheck(payload, 'browsers').detail, /electron 目标非必需/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('electron-entry：package.json 的 main 也参与自动定位', () => {
  const root = tempRoot()
  try {
    mkdirSync(join(root, 'electron'), { recursive: true })
    writeFileSync(join(root, 'electron', 'main.js'), '')
    writeFileSync(join(root, 'package.json'), JSON.stringify({ main: 'electron/main.js' }))
    const item = findCheck(parseStdout(run([`--root=${root}`])), 'electron-entry')
    assert.equal(item.informational, true)
    assert.ok(item.detail.includes('electron/main.js'), item.detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('e2e-layout：勘察 helpers / fixtures / golden / global-setup / spec 数与配置文件', () => {
  const root = tempRoot()
  try {
    const dir = join(root, 'pkg', 'tests', 'e2e')
    for (const sub of ['helpers', 'fixtures', 'golden']) mkdirSync(join(dir, sub), { recursive: true })
    for (const file of ['login.spec.ts', 'home.test.ts', 'global-setup.ts', 'playwright.ci.config.ts']) {
      writeFileSync(join(dir, file), '')
    }
    const detail = findCheck(parseStdout(run([`--root=${root}`])), 'e2e-layout').detail
    assert.ok(detail.includes('pkg/tests/e2e/'), detail)
    for (const part of ['2 spec', 'helpers/', 'fixtures/', 'golden/', 'global-setup', 'playwright.ci.config.ts']) {
      assert.ok(detail.includes(part), `缺少 ${part}: ${detail}`)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('artifacts：根级与 e2e 目录内的产物目录都被列出', () => {
  const root = tempRoot()
  try {
    for (const name of ['test-results', 'playwright-report', 'coverage']) mkdirSync(join(root, name), { recursive: true })
    mkdirSync(join(root, 'playwright', '.auth'), { recursive: true })
    mkdirSync(join(root, 'tests', 'e2e', 'reports'), { recursive: true })
    mkdirSync(join(root, 'tests', 'e2e', 'golden'), { recursive: true })
    const detail = findCheck(parseStdout(run([`--root=${root}`])), 'artifacts').detail
    for (const part of ['test-results/（根级）', 'playwright-report/（根级）', 'coverage/（根级）', 'playwright/.auth/（根级）', 'tests/e2e/reports/', 'tests/e2e/golden/']) {
      assert.ok(detail.includes(part), `缺少 ${part}: ${detail}`)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('vitest-configs：根目录的 vitest 配置全部列出', () => {
  const root = tempRoot()
  try {
    writeFileSync(join(root, 'vitest.config.ts'), '')
    writeFileSync(join(root, 'vitest.node.config.mjs'), '')
    writeFileSync(join(root, 'vite.config.ts'), '')
    const detail = findCheck(parseStdout(run([`--root=${root}`])), 'vitest-configs').detail
    assert.ok(detail.includes('vitest.config.ts'), detail)
    assert.ok(detail.includes('vitest.node.config.mjs'), detail)
    assert.ok(!detail.includes('vite.config.ts'), detail)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
