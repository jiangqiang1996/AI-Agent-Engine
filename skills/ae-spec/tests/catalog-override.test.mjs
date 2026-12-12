/**
 * 本期目录层测试：覆盖、筛选、多定义、错误隔离与缓存失效。
 *
 * 目录是「产物形态」的一部分：spec.json 只存 catalogId，真正的渲染来自
 * 内置层 + 工作区 catalog/ 的合并结果，同名 id 由本期层覆盖。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { listCatalogFiles, loadCatalog } from '../assets/editor-template/lib/model.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-catalog-layer-'))
}

const CTX = { width: 120, height: 40, theme: 'light', bg: '#ffffff' }

test('本期层覆盖同名内置条目：layer / file 指向本期，渲染用覆盖后的实现', async () => {
  const root = makeTmp()
  try {
    const projectDir = join(root, 'catalog')
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(join(projectDir, 'button.js'), [
      'export default {',
      "  id: 'comp-button',",
      "  kind: 'component',",
      "  name: '本期按钮',",
      '  render() { return \'<div class="override">覆盖按钮</div>\' },',
      '}',
      '',
    ].join('\n'))

    const catalog = await loadCatalog({ projectDir })
    assert.deepEqual(catalog.errors, [])
    const entry = catalog.entries.get('comp-button')
    assert.equal(entry.layer, 'project')
    assert.equal(entry.file, 'button.js')
    assert.equal(entry.name, '本期按钮')
    assert.match(entry.render({}, CTX), /覆盖按钮/)
    assert.equal(catalog.list.filter((item) => item.id === 'comp-button').length, 1, '合并后只有一个条目')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('目录文件筛选：只收 .js 普通文件，跳过 _ 前缀 / . 前缀 / 非 js / 子目录', () => {
  const root = makeTmp()
  try {
    mkdirSync(join(root, 'nested.js'), { recursive: true })
    writeFileSync(join(root, 'nested.js', 'inner.js'), 'export default {}')
    for (const name of ['a.js', '_helper.js', '.hidden.js', 'notes.txt', 'noext']) {
      writeFileSync(join(root, name), 'export default {}')
    }
    assert.deepEqual(listCatalogFiles(root), ['a.js'])
    assert.deepEqual(listCatalogFiles(join(root, 'missing')), [])
    assert.deepEqual(listCatalogFiles(null), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('组合模板的 parts 指向不存在的条目时记录错误', async () => {
  const root = makeTmp()
  try {
    const projectDir = join(root, 'catalog')
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(join(projectDir, 'template.js'), [
      'export default {',
      "  id: 'screen-x',",
      "  kind: 'component',",
      "  name: '模板',",
      "  parts: { menu: 'comp-nope' },",
      "  render() { return '<div>x</div>' },",
      '}',
      '',
    ].join('\n'))
    const catalog = await loadCatalog({ projectDir })
    assert.ok(catalog.errors.some((item) => item.file === 'template.js' && /parts\.menu/.test(item.error)))
    assert.ok(catalog.entries.has('screen-x'), '条目本身仍可用，只是组合声明有错')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('一个模块可导出多个定义；同 id 后者胜出，非法定义只记录自己', async () => {
  const root = makeTmp()
  try {
    const projectDir = join(root, 'catalog')
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(join(projectDir, 'multi.js'), [
      'export default [',
      "  { id: 'comp-multi', kind: 'component', name: '第一版', render() { return 'v1' } },",
      "  { id: 'comp-multi', kind: 'component', name: '第二版', render() { return 'v2' } },",
      "  { id: 'comp-bad', kind: 'chart', name: '缺渲染' },",
      ']',
      '',
    ].join('\n'))

    const catalog = await loadCatalog({ projectDir })
    assert.equal(catalog.entries.get('comp-multi').name, '第二版')
    assert.equal(catalog.entries.get('comp-multi').render({}, CTX), 'v2')
    assert.equal(catalog.entries.has('comp-bad'), false)
    assert.equal(catalog.errors.length, 1)
    assert.match(catalog.errors[0].error, /render/)
    assert.match(catalog.errors[0].error, /comp-bad/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('导入失败的模块被跳过并记录，其它模块照常加载', async () => {
  const root = makeTmp()
  try {
    const projectDir = join(root, 'catalog')
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(join(projectDir, 'broken.js'), 'export default {')
    writeFileSync(join(projectDir, 'good.js'), "export default { id: 'comp-good', kind: 'component', name: '好', render() { return 'ok' } }\n")

    const catalog = await loadCatalog({ projectDir })
    assert.equal(catalog.entries.has('comp-good'), true)
    const broken = catalog.errors.find((problem) => problem.file === 'broken.js')
    assert.ok(broken)
    assert.equal(broken.layer, 'project')
    assert.match(broken.error, /模块导入失败/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('文件修改后重新加载：按 mtime 失效 ESM 缓存，拿到新实现', async () => {
  const root = makeTmp()
  try {
    const projectDir = join(root, 'catalog')
    mkdirSync(projectDir, { recursive: true })
    const file = join(projectDir, 'cache.js')
    const source = (version) => `export default { id: 'comp-cache', kind: 'component', name: '缓存', render() { return '${version}' } }\n`

    writeFileSync(file, source('v1'))
    assert.equal((await loadCatalog({ projectDir })).entries.get('comp-cache').render({}, CTX), 'v1')

    writeFileSync(file, source('v2'))
    const future = new Date(Date.now() + 5000)
    utimesSync(file, future, future)
    assert.equal((await loadCatalog({ projectDir })).entries.get('comp-cache').render({}, CTX), 'v2')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('目录与工作区绑定：同一组件的本期覆盖只在自己的工作区生效', async () => {
  const root = makeTmp()
  try {
    const a = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-a' })
    const b = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-b' })
    mkdirSync(a.catalogDir, { recursive: true })
    writeFileSync(join(a.catalogDir, 'kpi.js'), "export default { id: 'comp-kpi', kind: 'component', name: 'A 的 KPI', render() { return 'A' } }\n")

    const catalogA = await loadCatalog({ projectDir: a.catalogDir })
    const catalogB = await loadCatalog({ projectDir: b.catalogDir })
    assert.equal(catalogA.entries.get('comp-kpi').layer, 'project')
    assert.equal(catalogB.entries.get('comp-kpi').layer, 'builtin', '另一个工作区不受影响')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('同一层重复 id：记录错误并保留先加载的条目', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-dup' })
    mkdirSync(workspace.catalogDir, { recursive: true })
    writeFileSync(join(workspace.catalogDir, 'a.js'), "export default { id: 'comp-dup', kind: 'component', name: 'A', render() { return 'A' } }\n")
    writeFileSync(join(workspace.catalogDir, 'b.js'), "export default { id: 'comp-dup', kind: 'component', name: 'B', render() { return 'B' } }\n")
    writeFileSync(join(workspace.catalogDir, 'c.js'), "export default { id: 'comp-cycle-a', kind: 'component', name: 'CA', parts: { b: 'comp-cycle-b' }, render() { return 'CA' } }\n")
    writeFileSync(join(workspace.catalogDir, 'd.js'), "export default { id: 'comp-cycle-b', kind: 'component', name: 'CB', parts: { a: 'comp-cycle-a' }, render() { return 'CB' } }\n")

    const catalog = await loadCatalog({ projectDir: workspace.catalogDir })
    assert.ok(catalog.errors.some((error) => /目录 id 重复：comp-dup/.test(error.error)))
    assert.ok(catalog.errors.some((error) => /parts 循环引用/.test(error.error)))
    assert.equal(catalog.entries.get('comp-dup').name, 'A', '先加载的条目不被同层重复项覆盖')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
