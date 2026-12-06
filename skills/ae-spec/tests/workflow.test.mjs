import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { installEditor } from '../assets/editor-template/lib/editor.mjs'
import { runCheck } from '../assets/editor-template/lib/check.mjs'
import { runBuild } from '../assets/editor-template/lib/build.mjs'
import { editorContext, workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { readWorkspaceSpec, writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { makeSkeleton } from '../assets/editor-template/lib/model.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS = join(SKILL_DIR, 'scripts')
const SPEC_CLI = join(SCRIPTS, 'spec.mjs')
const WORK = { slug: 'spec', date: '20260101', name: 'req-a' }

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'spec-workflow-case-'))
}

function runCli(args, cwd) {
  return spawnSync(process.execPath, [SPEC_CLI, ...args], { cwd, encoding: 'utf8' })
}

test('editor：安装项目级编辑器并指向工作区，配置不含本机绝对路径', () => {
  const root = tempRoot()
  try {
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    assert.equal(info.workspace.dir, join(root, 'ae', 'spec', '20260101', 'req-a'))
    assert.equal(info.editorDir, join(root, 'ae', 'spec', '.editor'))
    assert.ok(existsSync(info.editorDir))
    assert.ok(existsSync(info.workspace.specPath))
    assert.ok(existsSync(join(info.workspace.dir, 'docs')))
    assert.ok(readdirSync(join(info.workspace.dir, 'docs')).some((file) => file.endsWith('.md')))
    assert.equal('markdown' in JSON.parse(readFileSync(info.workspace.specPath, 'utf8')).sections[0], false)

    // 编辑器自包含：lib / catalog / src / tools 都在 .editor 内
    for (const rel of ['lib/check.mjs', 'catalog/rule.js', 'src/App.vue', 'tools/build.mjs', 'vite.config.js']) {
      assert.ok(existsSync(join(info.editorDir, rel)), `编辑器缺 ${rel}`)
    }
    // 配置只存 date / name，不含 skillDir / slug / 绝对路径
    const config = readFileSync(info.configPath, 'utf8')
    assert.deepEqual(JSON.parse(config), { date: '20260101', name: 'req-a' })
    assert.equal(/[A-Za-z]:[\\/]/.test(config), false, '配置不得写入本机绝对路径')

    // 重复执行 = 复用编辑器、只切换工作区；--force 才重建
    const reused = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    assert.equal(reused.editorDir, info.editorDir)
    const forced = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a', force: true })
    assert.equal(forced.editorDir, info.editorDir)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('编辑器是项目级工具：一个项目一份，切换工作区只改 .editor.json', () => {
  const root = tempRoot()
  try {
    const a = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const b = installEditor({ cwd: root, slug: 'spec', date: '20260102', name: 'req-b', force: true })
    assert.equal(a.editorDir, b.editorDir, '同一项目只有一个编辑器')
    assert.notEqual(a.workspace.dir, b.workspace.dir)
    const ctx = editorContext(a.editorDir)
    assert.equal(ctx.workspace.dir, b.workspace.dir, '编辑器应指向最近一次选择的工作区')
    assert.equal(ctx.slug, 'spec')
    assert.equal(ctx.projectRoot, root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('编辑器上下文：缺少 .editor.json / 位置不对时给出可操作错误', () => {
  const root = tempRoot()
  try {
    assert.throws(() => editorContext(join(root, 'ae', 'spec', '.editor')), /缺少|editor\.json/)
    mkdirSync(join(root, 'ae', 'spec', '.editor'), { recursive: true })
    assert.throws(() => editorContext(join(root, 'ae', 'spec', '.editor')), /editor\.json/)
    assert.throws(() => editorContext(join(root, 'not-an-editor')), /编辑器目录/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工作区隔离：不同日期 / 需求名互不覆盖', () => {
  const root = tempRoot()
  try {
    const a = workspaceDirs(root, WORK)
    const b = workspaceDirs(root, { ...WORK, name: 'req-b' })
    const c = workspaceDirs(root, { ...WORK, date: '20260202' })
    assert.equal(new Set([a.dir, b.dir, c.dir]).size, 3)
    installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-b' })
    assert.ok(existsSync(a.specPath) && existsSync(b.specPath))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('check 只读：不创建 dist，也不改 spec.json', async () => {
  const root = tempRoot()
  try {
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const before = readFileSync(info.workspace.specPath, 'utf8')
    const result = await runCheck({ workspace: info.workspace })
    assert.equal(result.render.problems.length, 0)
    assert.equal(existsSync(info.workspace.distDir), false)
    assert.equal(readFileSync(info.workspace.specPath, 'utf8'), before)

    const cli = runCli(['check', '--date', '20260101', '--name', 'req-a', '--cwd', root], root)
    assert.equal(cli.status, 0, cli.stderr)
    assert.match(cli.stdout, /检查通过/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('build 产物只保留自包含页面与目录；不产出 dist/docs', async () => {
  const root = tempRoot()
  try {
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const result = await runBuild({ workspace: info.workspace })
    assert.equal(result.ok, true)
    assert.deepEqual(readdirSync(info.workspace.distDir).sort(), ['spec.html', 'spec.json'])
    const html = readFileSync(result.htmlPath, 'utf8')
    assert.ok(html.includes('在这里描述需求背景与目标'))
    assert.ok(!html.includes('data-doc='))
    assert.ok(!html.includes('PROTOTYPE_RUNTIME'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('保存只写变化的文档，并保留用户手写的 docs 文件', () => {
  const root = tempRoot()
  try {
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const workspace = info.workspace
    mkdirSync(workspace.docsDir, { recursive: true })
    writeFileSync(join(workspace.docsDir, 'notes.md'), '手写笔记')
    const loaded = readWorkspaceSpec(workspace, makeSkeleton)
    loaded.spec.sections[0].markdown = '# 改名\n\n正文'
    writeWorkspaceSpec(workspace, loaded.spec)
    assert.equal(existsSync(join(workspace.docsDir, 'notes.md')), true)
    assert.equal(readFileSync(join(workspace.docsDir, 'notes.md'), 'utf8'), '手写笔记')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('提示词约束：产物默认且只能落在会话当前目录的 ae/spec/', () => {
  const skill = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.match(skill, /## 输出位置约束/)
  assert.match(skill, /执行会话当前目录[\s\S]{0,160}ae\/spec\//)
  assert.match(skill, /生成后不得搬运/)
  assert.ok(!skill.includes('--project'), '不应提供改落点参数')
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

test('CLI：未知命令 / 未知参数退出 2，--help 退出 0', () => {
  const root = tempRoot()
  try {
    const bogus = runCli(['bogus'], root)
    assert.equal(bogus.status, 2)
    assert.match(bogus.stderr, /未知命令/)

    const badOption = runCli(['build', '--date', '20260101', '--name', 'x', '--bogus'], root)
    assert.equal(badOption.status, 2)
    assert.match(badOption.stderr, /不接受参数|未知参数/)

    const help = runCli(['--help'], root)
    assert.equal(help.status, 0)
    assert.match(help.stdout, /用法/)

    const commandHelp = runCli(['check', '--help'], root)
    assert.equal(commandHelp.status, 0)
    assert.match(commandHelp.stdout, /用法/)

    const missing = runCli(['build'], root)
    assert.equal(missing.status, 2)
    assert.match(missing.stderr, /--date/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('编辑项目只有 dev / build / check 三个入口', () => {
  const pkg = JSON.parse(readFileSync(join(SKILL_DIR, 'assets', 'editor-template', 'package.json'), 'utf8'))
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['build', 'check', 'dev'])
  for (const legacy of ['init-editor.mjs', 'check-spec.mjs', 'build-spec.mjs', 'export-bundle.mjs', 'spec-model.mjs', 'static-page.mjs', 'cli-args.mjs', 'zip.mjs']) {
    assert.equal(existsSync(join(SCRIPTS, legacy)), false, `已删除的脚本不应残留：${legacy}`)
  }
  for (const legacy of ['workspace.mjs', 'skill-dir.mjs']) {
    assert.equal(existsSync(join(SKILL_DIR, 'assets', 'editor-template', 'tools', legacy)), false, `已删除的 tools 不应残留：${legacy}`)
  }
})

test('编辑模型：点路径写入后可读回', async () => {
  const editorModel = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'src', 'model.js')).href)
  const obj = {}
  editorModel.setByPath(obj, 'config.showGrid', false)
  editorModel.setByPath(obj, 'items.0.title', '首项')
  assert.equal(editorModel.getByPath(obj, 'config.showGrid'), false)
  assert.equal(editorModel.getByPath(obj, 'items.0.title'), '首项')
})

test('目录内置辅助仍可直接复用（objects 归一化畸形数组）', async () => {
  const helpers = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'catalog', '_helpers.js')).href)
  assert.deepEqual(helpers.objects([null, 'x', 3, { a: 1 }]), [{}, {}, {}, { a: 1 }])
  assert.deepEqual(helpers.objects(null), [])
})
