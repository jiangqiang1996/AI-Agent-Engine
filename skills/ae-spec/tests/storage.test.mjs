/**
 * 存储与路径契约测试
 *
 * 覆盖 spec.json + docs/*.md 的真源读写、路径安全、编辑器上下文推导与 CLI 入口，
 * 重点放在正常流程之外的边界与错误分支。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  readWorkspaceSpec,
  splitSpecDocs,
  joinSpecDocs,
  toManifest,
  writeWorkspaceSpec,
  docFileName,
  sectionDocFile,
} from '../assets/editor-template/lib/docs.mjs'
import {
  editorContext,
  normalizeWorkspaceDate,
  normalizeWorkspaceName,
  parseSpecJson,
  todayStamp,
  workspaceDirs,
} from '../assets/editor-template/lib/paths.mjs'
import { makeSkeleton } from '../assets/editor-template/lib/model.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SPEC_CLI = join(SKILL_DIR, 'scripts', 'spec.mjs')
const WORK = { slug: 'spec', date: '20260101', name: 'case' }

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'aespec-storage-'))
}

function runCli(args, cwd) {
  return spawnSync(process.execPath, [SPEC_CLI, ...args], { cwd, encoding: 'utf8' })
}

/* ----------------------------- 路径与命名 ----------------------------- */

test('需求名规范化：Unicode 保留、非法字符替换、保留设备名与长度上限', () => {
  assert.equal(normalizeWorkspaceName('System Mgmt V1'), 'system-mgmt-v1')
  assert.equal(normalizeWorkspaceName('系统管理 v1'), '系统管理-v1')
  assert.equal(normalizeWorkspaceName('  a/b\\c:d*e?f|g  '), 'a-b-c-d-e-f-g')
  assert.equal(normalizeWorkspaceName('..hidden..'), 'hidden')
  // 截断后不能留下尾部标点（Windows 目录名不允许以点 / 空格结尾）
  assert.equal(normalizeWorkspaceName(`${'a'.repeat(63)}-b`), 'a'.repeat(63))
  assert.equal(normalizeWorkspaceName(`${'a'.repeat(63)}.b`), 'a'.repeat(63))
  assert.equal(normalizeWorkspaceName('CON'), 'con-req', 'Windows 保留设备名不能直接做目录')
  assert.equal(normalizeWorkspaceName('lpt9'), 'lpt9-req')
  assert.equal(normalizeWorkspaceName(''), 'spec')
  assert.equal(normalizeWorkspaceName('   '), 'spec')
  assert.equal(normalizeWorkspaceName('ＡＢＣ'), 'abc', 'NFKC 归一化全角字符')
  assert.equal(normalizeWorkspaceName('全角ＡＢＣ'), '全角abc')
  assert.equal(normalizeWorkspaceName('x'.repeat(100)).length, 64, '目录名有长度上限')
})

test('日期层：空值取今天，8 位数字可从常见写法里提取，不足 8 位报错', () => {
  const fixed = new Date(2026, 10, 28, 12, 0, 0)
  assert.equal(todayStamp(fixed), '20261128')
  assert.equal(normalizeWorkspaceDate(undefined, fixed), '20261128')
  assert.equal(normalizeWorkspaceDate('2026-11-28'), '20261128')
  assert.equal(normalizeWorkspaceDate('2026/01/05'), '20260105')
  assert.throws(() => normalizeWorkspaceDate('2026/1/5'), /YYYYMMDD/, '位数不足不能猜补零')
  assert.throws(() => normalizeWorkspaceDate('2026-11'), /YYYYMMDD/)
  assert.throws(() => normalizeWorkspaceDate('abc'), /YYYYMMDD/)
})

test('工作区目录：slug 必填且小写连字符，缺省日期取当天', () => {
  const root = process.cwd()
  assert.throws(() => workspaceDirs(root, { date: '20260101', name: 'x' }), /slug/)
  assert.throws(() => workspaceDirs(root, { slug: 'Spec', date: '20260101', name: 'x' }), /slug/)
  const dirs = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'x' })
  assert.equal(dirs.dir, join(root, 'ae', 'spec', '20260101', 'x'))
  assert.equal(dirs.editorDir, join(dirs.dir, '.editor'))
  assert.equal(dirs.specPath, join(dirs.dir, 'spec.json'))
  assert.equal(dirs.docsDir, join(dirs.dir, 'docs'))
  assert.equal(dirs.assetsDir, join(dirs.dir, 'assets'))
  assert.equal(dirs.catalogDir, join(dirs.dir, 'catalog'))
  assert.equal(dirs.distDir, join(dirs.dir, 'dist'))

  const today = workspaceDirs(root, { slug: 'spec', name: 'x' })
  assert.equal(today.date, todayStamp())
})

test('编辑器上下文：只能从 <项目根>/ae/<slug>/<YYYYMMDD>/<需求名>/.editor 推导', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    mkdirSync(ws.editorDir, { recursive: true })
    const context = editorContext(ws.editorDir)
    assert.equal(context.projectRoot, root)
    assert.equal(context.slug, 'spec')
    assert.equal(context.date, '20260101')
    assert.equal(context.name, 'case')
    assert.equal(context.workspace.dir, ws.dir)

    assert.throws(() => editorContext(join(ws.dir, 'editor')), /\.editor/)
    assert.throws(() => editorContext(join(root, 'ae', 'spec', '2026', 'case', '.editor')), /层级/)
    assert.throws(() => editorContext(join(root, 'spec', '20260101', 'case', '.editor')), /层级/)
    const badName = join(root, 'ae', 'spec', '20260101', 'Case Name', '.editor')
    mkdirSync(badName, { recursive: true })
    assert.throws(() => editorContext(badName), /不规范/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

/* ----------------------------- 文档存储 ----------------------------- */

test('文档文件名：空 id 回退 section，显式 file 优先', () => {
  assert.equal(docFileName(''), 'section.md')
  assert.equal(docFileName('///'), 'section.md')
  assert.equal(docFileName('章节'), 'section.md', '非 ASCII 全部替换后回退')
  assert.equal(docFileName('章节 1'), '1.md', '剩下的合法字符保留')
  assert.equal(docFileName('a...b'), 'a...b.md')
  assert.equal(sectionDocFile({ id: 'x', file: 'docs/custom.md' }), 'docs/custom.md')
  assert.equal(sectionDocFile({ id: 'x', file: '   ' }), 'docs/x.md')
})

test('split / join：重复文件名（大小写不敏感）追加序号，缺正文按空串挂回', () => {
  const { manifest, docs } = splitSpecDocs({
    sections: [
      { id: 'A', title: '一', markdown: 'm1' },
      { id: 'a', title: '二', markdown: 'm2' },
      { id: 'b', title: '三' },
    ],
  })
  assert.deepEqual(manifest.sections.map((section) => section.file), ['docs/A.md', 'docs/a-2.md', 'docs/b.md'])
  assert.deepEqual(docs.map((doc) => doc.markdown), ['m1', 'm2', ''])
  assert.equal('markdown' in manifest.sections[0], false)

  const joined = joinSpecDocs(manifest, [docs[0]])
  assert.equal(joined.sections[0].markdown, 'm1')
  assert.equal(joined.sections[1].markdown, '', '文件缺失时按空正文')
  assert.equal(joined.sections[1].file, 'docs/a-2.md')

  assert.equal('markdown' in toManifest({ sections: [{ id: 'x', markdown: 'y' }] }).sections[0], false)
})

test('读取工作区：spec.json 缺失给空骨架；坏 JSON / 非对象直接报错', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    const empty = readWorkspaceSpec(ws, makeSkeleton)
    assert.equal(empty.spec.sections.length, 1)
    assert.equal(empty.missingSpec, true, '缺 spec.json 时 check / build 要能阻断')
    assert.match(empty.warnings[0], /未找到/)

    mkdirSync(ws.dir, { recursive: true })
    writeFileSync(ws.specPath, '{ not json')
    assert.throws(() => readWorkspaceSpec(ws, makeSkeleton), /不是合法 JSON/)

    writeFileSync(ws.specPath, '[1,2]')
    assert.throws(() => readWorkspaceSpec(ws, makeSkeleton), /必须是 JSON 对象/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('读取工作区：文档文件缺失被记录；越出 docs/ 的 file 不会被读取', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    mkdirSync(ws.docsDir, { recursive: true })
    writeFileSync(join(ws.dir, 'secret.md'), '越界内容')
    writeFileSync(ws.specPath, JSON.stringify({
      sections: [
        { id: 'a', title: 'A', file: 'docs/a.md' },
        { id: 'b', title: 'B', file: 'docs/b.md' },
        { id: 'evil', title: 'E', file: '../secret.md' },
      ],
    }))
    writeFileSync(join(ws.docsDir, 'b.md'), 'B 正文')

    const loaded = readWorkspaceSpec(ws, makeSkeleton)
    assert.deepEqual(loaded.missingDocs.map((doc) => doc.id).sort(), ['a', 'evil'])
    assert.equal(loaded.spec.sections[1].markdown, 'B 正文')
    assert.equal(loaded.spec.sections[2].markdown, '', '越界文件必须当成缺失')
    assert.equal(loaded.warnings.length, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('写入工作区：正文未变不重写，变化的章节重写', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    const spec = { sections: [{ id: 'keep', markdown: '同一个正文' }, { id: 'change', markdown: '旧' }] }
    writeWorkspaceSpec(ws, spec)
    const keepPath = join(ws.docsDir, 'keep.md')
    const changePath = join(ws.docsDir, 'change.md')
    const keepStamp = statSync(keepPath).mtimeMs
    const changeStamp = statSync(changePath).mtimeMs
    const wait = Date.now() + 30
    while (Date.now() < wait) { /* 拉开时间戳精度 */ }

    writeWorkspaceSpec(ws, { sections: [{ id: 'keep', markdown: '同一个正文' }, { id: 'change', markdown: '新' }] })
    assert.equal(statSync(keepPath).mtimeMs, keepStamp, '未变化的文档不应重写')
    assert.notEqual(statSync(changePath).mtimeMs, changeStamp, '变化的文档必须重写')
    assert.equal(readFileSync(changePath, 'utf8'), '新')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('写入工作区：文档路径越界或不在 docs/ 下直接拒绝', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    assert.throws(() => writeWorkspaceSpec(ws, { sections: [{ id: 'x', file: '../x.md', markdown: '' }] }), /越界/)
    assert.throws(() => writeWorkspaceSpec(ws, { sections: [{ id: 'x', file: 'x.md', markdown: '' }] }), /docs\//)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('parseSpecJson：容忍 BOM，坏 JSON 抛错', () => {
  assert.deepEqual(parseSpecJson('\uFEFF{"a":1}'), { a: 1 })
  assert.throws(() => parseSpecJson('{oops'))
})

/* ----------------------------- CLI ----------------------------- */

test('CLI catalog：无工作区时打印内置目录清单', () => {
  const root = tempRoot()
  try {
    const result = runCli(['catalog'], root)
    assert.equal(result.status, 0)
    assert.match(result.stdout, /目录条目 106 个（内置 \+ 本期）/)
    assert.match(result.stdout, /comp-button/)
    assert.match(result.stdout, /comp-transfer/)
    assert.match(result.stdout, /comp-anchor/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('CLI component：在本期 catalog/ 生成模块并打印引用', () => {
  const root = tempRoot()
  try {
    const result = runCli(['component', '--id', 'comp-probe', '--label', '探针', '--date', '20260101', '--name', 'case'], root)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /自定义组件已生成/)
    assert.match(result.stdout, /catalog:comp-probe/)
    const file = join(root, 'ae', 'spec', '20260101', 'case', 'catalog', 'comp-probe.js')
    assert.equal(existsSync(file), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
