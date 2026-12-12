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

test('editor：在需求工作区内安装编辑器，不需要额外配置文件', () => {
  const root = tempRoot()
  try {
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    assert.equal(info.workspace.dir, join(root, 'ae', 'spec', '20260101', 'req-a'))
    assert.equal(info.editorDir, join(info.workspace.dir, '.editor'))
    assert.equal(info.seed.type, 'template')
    assert.ok(existsSync(info.editorDir))
    assert.ok(existsSync(info.workspace.specPath))
    assert.ok(existsSync(join(info.workspace.dir, 'docs')))
    assert.ok(readdirSync(join(info.workspace.dir, 'docs')).some((file) => file.endsWith('.md')))
    assert.equal('markdown' in JSON.parse(readFileSync(info.workspace.specPath, 'utf8')).sections[0], false)

    // 编辑器自包含：lib / catalog / src / tools 都在 .editor 内
    for (const rel of ['lib/check.mjs', 'catalog/rule.js', 'src/App.vue', 'tools/build.mjs', 'vite.config.js']) {
      assert.ok(existsSync(join(info.editorDir, rel)), `编辑器缺 ${rel}`)
    }
    // 工作区由编辑器所在位置推导，不再有指向工作区的配置文件
    assert.equal(existsSync(join(info.editorDir, '.editor.json')), false)

    // 重复执行 = 复用；--force 才重新播种
    const reused = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    assert.equal(reused.editorDir, info.editorDir)
    assert.equal(reused.seed, null)
    const forced = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a', force: true })
    assert.equal(forced.editorDir, info.editorDir)
    assert.equal(forced.seed.type, 'template')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('编辑器随需求演进：新需求继承上一需求副本并独立二次开发', () => {
  const root = tempRoot()
  try {
    const a = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    writeFileSync(join(a.editorDir, 'src', 'custom.js'), 'export const v = 1\n')
    mkdirSync(join(a.editorDir, 'node_modules', 'vue'), { recursive: true })

    const b = installEditor({ cwd: root, slug: 'spec', date: '20260102', name: 'req-b' })
    assert.notEqual(a.editorDir, b.editorDir, '每个需求一份编辑器')
    assert.deepEqual(b.seed, { type: 'workspace', dir: a.editorDir })
    assert.equal(readFileSync(join(b.editorDir, 'src', 'custom.js'), 'utf8'), 'export const v = 1\n')
    assert.equal(existsSync(join(b.editorDir, 'node_modules')), false, '依赖不随副本复制')

    // 副本独立：改 b 不影响 a
    writeFileSync(join(b.editorDir, 'src', 'custom.js'), 'export const v = 2\n')
    assert.equal(readFileSync(join(a.editorDir, 'src', 'custom.js'), 'utf8'), 'export const v = 1\n')

    // --from 显式指定继承来源
    const c = installEditor({ cwd: root, slug: 'spec', date: '20260103', name: 'req-c', from: '20260101/req-a' })
    assert.deepEqual(c.seed, { type: 'workspace', dir: a.editorDir })
    assert.equal(readFileSync(join(c.editorDir, 'src', 'custom.js'), 'utf8'), 'export const v = 1\n')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('编辑器上下文：由 <工作区>/.editor 位置推导，位置不对时给出可操作错误', () => {
  const root = tempRoot()
  try {
    assert.throws(() => editorContext(join(root, 'ae', 'spec', '.editor')), /层级/)
    assert.throws(() => editorContext(join(root, 'not-an-editor')), /编辑器目录/)
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const ctx = editorContext(info.editorDir)
    assert.equal(ctx.workspace.dir, info.workspace.dir)
    assert.equal(ctx.slug, 'spec')
    assert.equal(ctx.projectRoot, root)
    assert.equal(ctx.date, '20260101')
    assert.equal(ctx.name, 'req-a')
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

test('prototype 命令写出可双击打开的多页面 HTML 原型工程', () => {
  const root = tempRoot()
  try {
    installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const cli = runCli(['prototype', '--date', '20260101', '--name', 'req-a', '--cwd', root], root)
    assert.equal(cli.status, 0, cli.stderr)
    assert.match(cli.stdout, /多页面 HTML 原型工程导出完成/)
    const dir = join(root, 'ae', 'spec', '20260101', 'req-a', 'dist', 'prototype-html')
    assert.ok(existsSync(join(dir, 'index.html')))
    assert.ok(existsSync(join(dir, 'assets', 'js', 'runtime.js')))
    assert.ok(existsSync(join(dir, 'assets', 'css', 'prototype.css')))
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

test('编辑项目提供 dev / build / check / prototype 入口', () => {
  const pkg = JSON.parse(readFileSync(join(SKILL_DIR, 'assets', 'editor-template', 'package.json'), 'utf8'))
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['build', 'check', 'dev', 'prototype'])
  for (const legacy of ['init-editor.mjs', 'check-spec.mjs', 'build-spec.mjs', 'export-bundle.mjs', 'spec-model.mjs', 'static-page.mjs', 'cli-args.mjs', 'zip.mjs']) {
    assert.equal(existsSync(join(SCRIPTS, legacy)), false, `已删除的脚本不应残留：${legacy}`)
  }
  for (const legacy of ['workspace.mjs', 'skill-dir.mjs']) {
    assert.equal(existsSync(join(SKILL_DIR, 'assets', 'editor-template', 'tools', legacy)), false, `已删除的 tools 不应残留：${legacy}`)
  }
})

test('CLI editor：安装编辑器并打印下一步，重复执行复用', () => {
  const root = tempRoot()
  try {
    const first = runCli(['editor', '--date', '20260101', '--name', 'req-a'], root)
    assert.equal(first.status, 0, first.stderr)
    assert.match(first.stdout, /编辑器已就绪/)
    assert.match(first.stdout, /npm run dev/)
    assert.ok(existsSync(join(root, 'ae', 'spec', '20260101', 'req-a', '.editor', 'package.json')))

    const reused = runCli(['editor', '--date', '20260101', '--name', 'req-a'], root)
    assert.equal(reused.status, 0)
    assert.match(reused.stdout, /复用已有编辑器/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('CLI bundle：构建并写出交付 zip', () => {
  const root = tempRoot()
  try {
    assert.equal(runCli(['editor', '--date', '20260101', '--name', 'req-a'], root).status, 0)
    const result = runCli(['bundle', '--date', '20260101', '--name', 'req-a'], root)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /交付压缩包导出完成/)
    const dist = join(root, 'ae', 'spec', '20260101', 'req-a', 'dist')
    const zips = readdirSync(dist).filter((file) => file.endsWith('.zip'))
    assert.equal(zips.length, 1, `应产出一个 zip：${zips.join(', ')}`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('CLI 失败分支：检查不通过时 exit 1 且不写产物', async () => {
  const root = tempRoot()
  try {
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'req-a' })
    const { writeWorkspaceSpec } = await import('../assets/editor-template/lib/docs.mjs')
    const { makeSkeleton, defaultImage } = await import('../assets/editor-template/lib/model.mjs')
    const spec = makeSkeleton()
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'bad', src: 'assets/missing.png' }))
    writeWorkspaceSpec(info.workspace, spec)

    const result = runCli(['build', '--date', '20260101', '--name', 'req-a'], root)
    assert.equal(result.status, 1)
    assert.match(result.stdout, /需求规格检查/)
    assert.match(result.stderr, /检查未通过/)
    assert.equal(existsSync(info.workspace.distDir), false, '失败不得留下 dist')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('CLI catalog / component：本期层标记与可选参数', () => {
  const root = tempRoot()
  try {
    assert.equal(runCli(['editor', '--date', '20260101', '--name', 'req-a'], root).status, 0)
    const made = runCli([
      'component', '--id', 'comp-probe', '--label', '探针', '--group', '自定义分组',
      '--kind', 'chart', '--width', '180', '--height', '90',
      '--date', '20260101', '--name', 'req-a',
    ], root)
    assert.equal(made.status, 0, made.stderr)
    const file = join(root, 'ae', 'spec', '20260101', 'req-a', 'catalog', 'comp-probe.js')
    const source = readFileSync(file, 'utf8')
    assert.match(source, /group: "自定义分组"/)
    assert.match(source, /kind: "chart"/)
    assert.match(source, /size: \{ w: 180, h: 90 \}/)

    const listed = runCli(['catalog', '--date', '20260101', '--name', 'req-a'], root)
    assert.equal(listed.status, 0, listed.stderr)
    assert.match(listed.stdout, /comp-probe/)
    assert.match(listed.stdout, /本期覆盖/)

    const half = runCli(['catalog', '--date', '20260101'], root)
    assert.equal(half.status, 2, '只给 --date 或 --name 应报参数错误')
    assert.match(half.stderr, /同时提供/)
  } finally {
    rmSync(root, { recursive: true, force: true })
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

test('结构化字段默认值：按类型生成，可显式覆盖，嵌套对象用点路径落位', async () => {
  const editorModel = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'src', 'model.js')).href)
  assert.equal(editorModel.defaultForSchema({ type: 'text' }), '')
  assert.equal(editorModel.defaultForSchema({ type: 'text', default: '预设' }), '预设')
  assert.equal(editorModel.defaultForSchema({ type: 'number' }), 0)
  assert.equal(editorModel.defaultForSchema({ type: 'boolean' }), false)
  assert.equal(editorModel.defaultForSchema({ type: 'select', options: ['正常', '停用'] }), '正常')
  assert.deepEqual(editorModel.defaultForSchema({ type: 'list', item: { type: 'text' } }), [])
  assert.deepEqual(
    editorModel.defaultForSchema({
      type: 'object',
      fields: [
        { key: 'label', type: 'text' },
        { key: 'config.open', type: 'boolean' },
      ],
    }),
    { label: '', config: { open: false } },
  )
  assert.equal(editorModel.defaultForSchema(null), '')
})

test('目录内置辅助仍可直接复用（objects 归一化畸形数组）', async () => {
  const helpers = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'catalog', '_helpers.js')).href)
  assert.deepEqual(helpers.objects([null, 'x', 3, { a: 1 }]), [{}, {}, {}, { a: 1 }])
  assert.deepEqual(helpers.objects(null), [])
})
