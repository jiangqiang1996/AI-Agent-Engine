/**
 * 编辑器继承测试：新需求默认继承「最近一个需求」的编辑器副本。
 *
 * 覆盖日期倒序、同日期按修改时间 / 名称、--from 显式来源与校验、--force 只重播编辑器
 * 而不动内容产物，以及复制时跳过依赖 / 构建产物 / 缓存。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { installEditor } from '../assets/editor-template/lib/editor.mjs'
import { readWorkspaceSpec, writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { makeSkeleton } from '../assets/editor-template/lib/model.mjs'

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-inherit-'))
}

function install(root, date, name, extra = {}) {
  return installEditor({ cwd: root, slug: 'spec', date, name, ...extra })
}

function setEditorTime(info, date) {
  utimesSync(info.editorDir, date, date)
}

test('缺省继承：按日期倒序选最近的工作区，而不是最近创建的那个', () => {
  const root = makeTmp()
  try {
    const a = install(root, '20260101', 'req-a')
    const b = install(root, '20260102', 'req-b')
    const c = install(root, '20260103', 'req-c')
    assert.deepEqual(c.seed, { type: 'workspace', dir: b.editorDir })
    assert.notEqual(c.seed.dir, a.editorDir)

    const d = install(root, '20260104', 'req-d')
    assert.deepEqual(d.seed, { type: 'workspace', dir: c.editorDir })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('同日期：按编辑器修改时间倒序；时间相同按需求名倒序', () => {
  const root = makeTmp()
  try {
    const a = install(root, '20260101', 'req-a')
    const b = install(root, '20260101', 'req-b')
    const base = Date.now() - 60_000
    setEditorTime(a, new Date(base))
    setEditorTime(b, new Date(base + 30_000))
    assert.deepEqual(install(root, '20260101', 'req-c').seed, { type: 'workspace', dir: b.editorDir })

    // 另一个项目里把时间调成相反顺序，验证确实是按 mtime 而不是按名字
    const root2 = makeTmp()
    try {
      const a2 = install(root2, '20260101', 'req-a')
      const b2 = install(root2, '20260101', 'req-b')
      setEditorTime(a2, new Date(base + 30_000))
      setEditorTime(b2, new Date(base))
      assert.deepEqual(install(root2, '20260101', 'req-c').seed, { type: 'workspace', dir: a2.editorDir })
    } finally {
      rmSync(root2, { recursive: true, force: true })
    }

    // 时间完全相同时按名称倒序
    const root3 = makeTmp()
    try {
      const a3 = install(root3, '20260101', 'req-a')
      const b3 = install(root3, '20260101', 'req-b')
      const same = new Date(base)
      setEditorTime(a3, same)
      setEditorTime(b3, same)
      assert.deepEqual(install(root3, '20260101', 'req-c').seed, { type: 'workspace', dir: b3.editorDir })
    } finally {
      rmSync(root3, { recursive: true, force: true })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('候选筛选：非 8 位日期目录与没有 .editor 的工作区都不参与继承', () => {
  const root = makeTmp()
  try {
    const real = install(root, '20260101', 'req-a')
    const stray = join(root, 'ae', 'spec', '2026-01-20', 'req-x', '.editor')
    mkdirSync(stray, { recursive: true })
    const noEditor = join(root, 'ae', 'spec', '20260201', 'req-y')
    mkdirSync(noEditor, { recursive: true })

    const next = install(root, '20260301', 'req-z')
    assert.deepEqual(next.seed, { type: 'workspace', dir: real.editorDir })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--from 校验：格式、当前工作区、没有编辑器的工作区都给出明确错误', () => {
  const root = makeTmp()
  try {
    install(root, '20260101', 'req-a')
    assert.throws(() => install(root, '20260102', 'req-b', { from: '20260101' }), /--from 需要/)
    assert.throws(() => install(root, '20260102', 'req-b', { from: '20260101/req-missing' }), /没有编辑器/)

    const ok = install(root, '20260102', 'req-b', { from: '20260101/req-a' })
    assert.equal(ok.seed.type, 'workspace')
    assert.match(ok.seed.dir, /req-a/)

    // --force 会先删掉当前编辑器，所以这条放最后：它必然抛错且不留编辑器
    assert.throws(() => install(root, '20260101', 'req-a', { from: '20260101/req-a', force: true }), /不能指向当前工作区/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--force：只重新播种编辑器，spec.json 与 docs 正文原样保留', () => {
  const root = makeTmp()
  try {
    const info = install(root, '20260101', 'req-a')
    const spec = readWorkspaceSpec(info.workspace, makeSkeleton).spec
    spec.meta.title = '自定义标题'
    spec.sections[0].markdown = '# 自定义正文\n\n不能丢。'
    writeWorkspaceSpec(info.workspace, spec)
    writeFileSync(join(info.editorDir, 'src', 'custom.js'), 'export const custom = 1\n')

    const forced = install(root, '20260101', 'req-a', { force: true })
    assert.equal(forced.seed.type, 'template', '强制重新播种时不再继承旧副本')
    assert.equal(existsSync(join(info.editorDir, 'src', 'custom.js')), false, '编辑器恢复成模板')
    const reloaded = readWorkspaceSpec(info.workspace, makeSkeleton).spec
    assert.equal(reloaded.meta.title, '自定义标题')
    assert.equal(reloaded.sections[0].markdown, '# 自定义正文\n\n不能丢。')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('复制编辑器时跳过 node_modules / dist / .vite，只带源码', () => {
  const root = makeTmp()
  try {
    const a = install(root, '20260101', 'req-a')
    for (const dir of ['node_modules', 'dist', '.vite']) {
      mkdirSync(join(a.editorDir, dir), { recursive: true })
      writeFileSync(join(a.editorDir, dir, 'marker.txt'), dir)
    }
    writeFileSync(join(a.editorDir, 'src', 'kept.js'), 'export const kept = 1\n')

    const b = install(root, '20260102', 'req-b')
    assert.deepEqual(b.seed, { type: 'workspace', dir: a.editorDir })
    for (const dir of ['node_modules', 'dist', '.vite']) {
      assert.equal(existsSync(join(b.editorDir, dir)), false, `${dir} 不应随副本复制`)
    }
    assert.equal(existsSync(join(b.editorDir, 'src', 'kept.js')), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
