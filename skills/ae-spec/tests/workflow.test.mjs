import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS = join(SKILL_DIR, 'scripts')

const initEditorModule = await import(pathToFileURL(join(SCRIPTS, 'init-editor.mjs')).href)
const previewModule = await import(pathToFileURL(join(SCRIPTS, 'preview.mjs')).href)
const editorModel = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'src', 'model.js')).href)
const model = await import(pathToFileURL(join(SCRIPTS, 'spec-model.mjs')).href)
const skillDirModule = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'tools', 'skill-dir.mjs')).href)
const resolveSkillDir = skillDirModule.resolveSkillDir
const helpers = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'catalog', '_helpers.js')).href)

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'spec-workflow-case-'))
}

test('initEditor 生成编辑项目、规格真源与配置，重复初始化需 --force', () => {
  const root = tempRoot()
  try {
    const info = initEditorModule.initEditor({ cwd: root, date: '20260101', name: 'req-a' })
    assert.equal(info.workspace.dir, join(root, 'ae', 'spec', '20260101', 'req-a'))
    assert.equal(info.specPath, join(info.workspace.dir, 'spec.json'))
    assert.equal(info.editorDir, join(info.workspace.dir, 'editor'))
    assert.ok(existsSync(info.editorDir))
    assert.ok(existsSync(info.specPath))
    assert.ok(existsSync(join(info.editorDir, 'package.json')))
    assert.ok(existsSync(join(info.editorDir, 'src', 'main.js')))
    assert.ok(existsSync(join(info.editorDir, 'src', 'App.vue')))
    const config = JSON.parse(readFileSync(info.configPath, 'utf8'))
    assert.equal(config.slug, 'spec')
    assert.equal(config.date, '20260101')
    assert.equal(config.name, 'req-a')
    const resolved = resolveSkillDir({ editorDir: info.editorDir, skillDir: config.skillDir, env: {} })
    assert.equal(resolved, SKILL_DIR, '相对 skillDir / 向上搜索应解析到技能目录')
    assert.throws(() => initEditorModule.initEditor({ cwd: root, date: '20260101', name: 'req-a' }), /已存在/)
    const forced = initEditorModule.initEditor({ cwd: root, date: '20260101', name: 'req-a', force: true })
    assert.equal(forced.editorDir, info.editorDir)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('多期需求 / 多版本：不同日期或需求名生成独立工作区，互不覆盖', () => {
  const root = tempRoot()
  try {
    const a = initEditorModule.initEditor({ cwd: root, date: '20260101', name: 'req-a' })
    const b = initEditorModule.initEditor({ cwd: root, date: '20260101', name: 'req-b' })
    const c = initEditorModule.initEditor({ cwd: root, date: '20260202', name: 'req-a' })
    assert.notEqual(a.workspace.dir, b.workspace.dir)
    assert.notEqual(a.workspace.dir, c.workspace.dir)
    assert.ok(existsSync(a.specPath) && existsSync(b.specPath) && existsSync(c.specPath))

    // 写一处不影响另一处
    writeFileSync(a.specPath, JSON.stringify({ marker: 'a' }))
    assert.notEqual(readFileSync(b.specPath, 'utf8'), readFileSync(a.specPath, 'utf8'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('提示词约束：产物默认且只能落在会话当前目录的 ae/spec/', () => {
  const skill = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.match(skill, /## 输出位置约束/)
  assert.match(skill, /执行会话当前目录[\s\S]{0,160}ae\/spec\//)
  assert.match(skill, /生成后不得搬运/)
  const init = readFileSync(join(SCRIPTS, 'init-editor.mjs'), 'utf8')
  assert.ok(!init.includes("'--project'"), '初始化入口不应提供改落点参数')
})

test('可分发性：技能内容不含用户本机绝对路径', () => {
  const forbidden = /[A-Za-z]:[\\/](?:Users|Documents|home|Temp[\\/][^\\/]+)|\/(?:Users|home)\/[^/\s]+|jq125|IdeaProjects|ctis-forum|ai-agent-engine/i
  const bad = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(md|mjs|js|json|jsx|css|html)$/.test(entry.name) && forbidden.test(readFileSync(full, 'utf8'))) bad.push(full)
    }
  }
  for (const dir of ['scripts', 'references', 'assets']) walk(join(SKILL_DIR, dir))
  if (forbidden.test(readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8'))) bad.push('SKILL.md')
  assert.deepEqual(bad, [], '技能文件不得写死任何用户本机路径')
})

test('CLI：init-editor / preview 未知参数退出码为 2', () => {
  for (const script of ['init-editor.mjs', 'preview.mjs']) {
    const proc = spawnSync(process.execPath, [join(SCRIPTS, script), '--bogus'], { encoding: 'utf8' })
    assert.equal(proc.status, 2, `${script} 未知参数应退出 2`)
    assert.match(proc.stderr, /未知参数/)
  }
})

test('CLI：init-editor --help 与 preview --help 退出码为 0', () => {
  for (const script of ['init-editor.mjs', 'preview.mjs']) {
    const proc = spawnSync(process.execPath, [join(SCRIPTS, script), '--help'], { encoding: 'utf8' })
    assert.equal(proc.status, 0, `${script} --help 应退出 0`)
    assert.match(proc.stdout, /用法/)
  }
})

test('preview.mjs 默认不打开浏览器，只做自检（避免标签页越堆越多）', () => {
  const source = readFileSync(join(SCRIPTS, 'preview.mjs'), 'utf8')
  assert.match(source, /open: false/, '默认 open 必须是 false')
  assert.match(source, /--open/, '需要弹窗时显式加 --open')
  assert.ok(!/open: true/.test(source), '不应存在默认弹窗的路径')
})

test('预览是唯一浏览器入口：不再有系统默认打开方式的兜底', () => {
  const source = readFileSync(join(SCRIPTS, 'open-browser.mjs'), 'utf8')
  assert.ok(!/cmd.*\/c.*start/.test(source), '不得再用 cmd /c start 兜底开浏览器')
  assert.ok(!/xdg-open/.test(source), '不得再用 xdg-open 兜底')
  assert.ok(!/'--app='/.test(source), '不得再开无标签栏的 --app 窗口')
  assert.ok(!/args\.push\('--start-fullscreen'\)/.test(source), '不得强制全屏启动')
  assert.match(source, /devtools-unavailable/, '拿不到调试端口时应如实失败')
  assert.ok(!/return openBrowser\(/.test(source), '不再有第二次打开浏览器的回退路径')
})


test('previewUrl 生成带 preview=1 的 file URL', () => {
  const url = previewModule.previewUrl(join('C:', 'tmp', 'spec.html'))
  assert.ok(url.startsWith('file:///'))
  assert.match(url, /spec\.html\?preview=1$/)
})

test('编辑模型：点路径写入后可读回', () => {
  const obj = {}
  editorModel.setByPath(obj, 'config.showGrid', false)
  editorModel.setByPath(obj, 'items.0.title', '首项')
  assert.equal(editorModel.getByPath(obj, 'config.showGrid'), false)
  assert.equal(editorModel.getByPath(obj, 'items.0.title'), '首项')
})

test('spec-model 辅助导出：isDataUrl / jsonForScript / 标签生成', () => {
  assert.equal(model.isDataUrl('data:image/png;base64,AA'), true)
  assert.equal(model.isDataUrl('assets/a.png'), false)
  assert.ok(model.jsonForScript({ a: '<script>' }).includes('\\u003cscript>'))
  assert.equal(model.elementLabel({ kind: 'image', alt: '架构图' }), '图片 · 架构图')
  assert.equal(model.elementLabel({ kind: 'catalog', catalogId: 'comp-x' }), 'comp-x')
})

test('catalog helpers：objects 归一化畸形数组', () => {
  assert.deepEqual(helpers.objects([null, 'x', 3, { a: 1 }]), [{}, {}, {}, { a: 1 }])
  assert.deepEqual(helpers.objects(null), [])
  assert.deepEqual(helpers.objects({ length: 2 }), [])
})
