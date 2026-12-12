/**
 * 产物形态与生命周期测试
 *
 * 覆盖四类产物（只读页 / 目录 / 交付包 / 原型工程）的共存、重建、失败保护与旧产物清理，
 * 重点在「多次导出之后 dist/ 里剩下什么」这类单次构建测试看不到的行为。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runBuild } from '../assets/editor-template/lib/build.mjs'
import { runExport } from '../assets/editor-template/lib/bundle.mjs'
import { runPrototypeExport } from '../assets/editor-template/lib/prototype-project.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { defaultImage, defaultPage, makeSkeleton } from '../assets/editor-template/lib/model.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'artifact-life' }

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-artifact-'))
}

/** 可交付的最小规格：首页带一条规则标注，章节与首页互相绑定 */
function readySpec() {
  const spec = makeSkeleton()
  spec.meta.title = '产物生命周期'
  spec.prototype.pages[0].elements.push({
    id: 'el-rule',
    kind: 'catalog',
    catalogId: 'comp-rule',
    x: 20,
    y: 20,
    w: 300,
    h: 60,
    props: { title: '页面规则', text: '提交前校验必填' },
  })
  return spec
}

function distList(workspace) {
  return existsSync(workspace.distDir) ? readdirSync(workspace.distDir).sort() : []
}

test('四类产物共存：build / prototype / bundle 依次导出后互不覆盖', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, readySpec())

    const built = await runBuild({ workspace })
    assert.equal(built.ok, true)
    assert.deepEqual(distList(workspace), ['spec.html', 'spec.json'])

    const proto = await runPrototypeExport({ workspace })
    assert.equal(proto.ok, true)
    assert.deepEqual(distList(workspace), ['prototype-html', 'spec.html', 'spec.json'])

    const pack = await runExport({ workspace })
    assert.deepEqual(
      distList(workspace),
      ['prototype-html', 'spec.html', 'spec.json', pack.fileName].sort(),
      '交付包不覆盖只读页与原型工程',
    )
    assert.ok(existsSync(join(workspace.distDir, 'prototype-html', 'index.html')))
    assert.ok(readFileSync(join(workspace.distDir, 'spec.html'), 'utf8').includes('在这里描述需求背景与目标'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('可重建：源变更后重新构建，页面与原型工程都反映最新内容，且不留临时文件', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = readySpec()
    writeWorkspaceSpec(workspace, spec)
    assert.equal((await runBuild({ workspace })).ok, true)
    assert.equal((await runPrototypeExport({ workspace })).ok, true)
    const beforeHtml = readFileSync(join(workspace.distDir, 'spec.html'), 'utf8')
    assert.ok(beforeHtml.includes('提交前校验必填'))

    spec.sections[0].markdown = '# 变更\n\n唯一标记：REBUILD-MARKER'
    spec.prototype.pages[0].elements[0].props.text = '重建后的规则'
    writeWorkspaceSpec(workspace, spec)

    assert.equal((await runBuild({ workspace })).ok, true)
    assert.equal((await runPrototypeExport({ workspace })).ok, true)

    const afterHtml = readFileSync(join(workspace.distDir, 'spec.html'), 'utf8')
    assert.ok(afterHtml.includes('REBUILD-MARKER'), '只读页应包含新的文档正文')
    assert.ok(!afterHtml.includes('在这里描述需求背景与目标'), '旧正文不应残留')
    assert.ok(afterHtml.includes('重建后的规则'), '只读页应包含新的原型内容')
    const protoPage = readFileSync(join(workspace.distDir, 'prototype-html', 'pages', `${spec.prototype.pages[0].id}.html`), 'utf8')
    assert.ok(protoPage.includes('重建后的规则'), '原型工程应包含新的原型内容')

    const leftovers = readdirSync(workspace.distDir).filter((name) => name.startsWith('.tmp-'))
    assert.deepEqual(leftovers, [], '原子写不得留下临时文件')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('失败保护：检查不通过时，上一次成功的只读页与原型工程原样保留', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, readySpec())
    assert.equal((await runBuild({ workspace })).ok, true)
    assert.equal((await runPrototypeExport({ workspace })).ok, true)
    const htmlBefore = readFileSync(join(workspace.distDir, 'spec.html'), 'utf8')
    const protoIndexBefore = readFileSync(join(workspace.distDir, 'prototype-html', 'index.html'), 'utf8')

    const broken = readySpec()
    broken.prototype.pages[0].elements.push(defaultImage({ id: 'missing', src: 'assets/missing.png' }))
    writeWorkspaceSpec(workspace, broken)

    const failedBuild = await runBuild({ workspace })
    assert.equal(failedBuild.ok, false)
    assert.equal(failedBuild.wrote, false)
    assert.equal(readFileSync(join(workspace.distDir, 'spec.html'), 'utf8'), htmlBefore, '失败不得破坏上一次的成品')

    const failedProto = await runPrototypeExport({ workspace })
    assert.equal(failedProto.ok, false)
    assert.equal(failedProto.wrote, false)
    assert.equal(readFileSync(join(workspace.distDir, 'prototype-html', 'index.html'), 'utf8'), protoIndexBefore)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('构建只写自己的产物，不碰 dist 下其它文件', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, readySpec())
    assert.equal((await runBuild({ workspace })).ok, true)

    mkdirSync(join(workspace.distDir, 'extra'), { recursive: true })
    writeFileSync(join(workspace.distDir, 'extra', 'note.md'), '手写内容')
    writeFileSync(join(workspace.distDir, 'keep.bin'), 'keep')

    assert.equal((await runBuild({ workspace })).ok, true)
    assert.equal(readFileSync(join(workspace.distDir, 'extra', 'note.md'), 'utf8'), '手写内容', '非本命令产物不应被改动')
    assert.equal(existsSync(join(workspace.distDir, 'keep.bin')), true, '其它产物不应被误删')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('原型工程重导出：删除页面后，旧页面文件与索引条目都不再残留', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = readySpec()
    spec.prototype.pages.push(defaultPage({ id: 'second', name: '第二页' }))
    writeWorkspaceSpec(workspace, spec)
    assert.equal((await runPrototypeExport({ workspace })).ok, true)
    const projectDir = join(workspace.distDir, 'prototype-html')
    assert.ok(existsSync(join(projectDir, 'pages', 'second.html')))

    spec.prototype.pages = spec.prototype.pages.filter((page) => page.id !== 'second')
    writeWorkspaceSpec(workspace, spec)
    assert.equal((await runPrototypeExport({ workspace })).ok, true)

    assert.equal(existsSync(join(projectDir, 'pages', 'second.html')), false, '被删页面的文件应清理')
    assert.ok(!readFileSync(join(projectDir, 'index.html'), 'utf8').includes('第二页'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工作区隔离：两个需求各自导出，产物互不覆盖', async () => {
  const root = makeTmp()
  try {
    const a = workspaceDirs(root, WORK)
    const b = workspaceDirs(root, { ...WORK, name: 'artifact-life-b' })
    writeWorkspaceSpec(a, readySpec())
    const specB = readySpec()
    specB.meta.title = '产物生命周期 B'
    specB.sections[0].markdown = '# B\n\nB 的正文'
    writeWorkspaceSpec(b, specB)

    assert.equal((await runBuild({ workspace: a })).ok, true)
    assert.equal((await runBuild({ workspace: b })).ok, true)

    assert.ok(readFileSync(join(a.distDir, 'spec.html'), 'utf8').includes('在这里描述需求背景与目标'))
    assert.ok(readFileSync(join(b.distDir, 'spec.html'), 'utf8').includes('B 的正文'))
    assert.ok(!readFileSync(join(a.distDir, 'spec.html'), 'utf8').includes('B 的正文'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
