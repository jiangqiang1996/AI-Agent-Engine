import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  checkConsistency,
  checkRender,
  defaultImage,
  defaultPage,
  makeCatalogElement,
  makeSkeleton,
  loadCatalog,
  validateCatalogDef,
  isSafeCatalogFile,
  normalizePresent,
  isStackedPage,
} from '../assets/editor-template/lib/model.mjs'
import { jsonForScript, renderStaticHtml } from '../assets/editor-template/lib/static.mjs'
import { runPrototype } from '../assets/editor-template/src/prototype-runtime.js'
import { runBuild } from '../assets/editor-template/lib/build.mjs'
import { runCheck } from '../assets/editor-template/lib/check.mjs'
import { workspaceDirs, parseSpecJson } from '../assets/editor-template/lib/paths.mjs'
import { writeWorkspaceSpec, readWorkspaceSpec, toManifest } from '../assets/editor-template/lib/docs.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'case' }

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-build-'))
}

function pngBytes() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  )
}

/** 把骨架补成「可交付」：页面有规则标注，图片素材齐全 */
function readySpec() {
  const spec = makeSkeleton()
  spec.meta.title = '示例规格'
  const page = spec.prototype.pages[0]
  page.elements.push({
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

test('makeSkeleton：一章一份 Markdown + 单页原型', () => {
  const spec = makeSkeleton()
  assert.equal(spec.sections.length, 1)
  assert.equal(typeof spec.sections[0].markdown, 'string')
  assert.equal(spec.prototype.pages.length, 1)
  assert.equal(spec.prototype.startPageId, spec.prototype.pages[0].id)
})

test('normalizePresent / isStackedPage', () => {
  assert.equal(normalizePresent('modal'), 'modal')
  assert.equal(normalizePresent('drawer-top'), 'page')
  assert.equal(isStackedPage({ present: 'modal' }), true)
  assert.equal(isStackedPage({ present: 'page' }), false)
})

test('目录契约校验与安全文件名', () => {
  assert.equal(isSafeCatalogFile('chart-line.js'), true)
  assert.equal(isSafeCatalogFile('../evil.js'), false)
  assert.equal(isSafeCatalogFile('a/b.js'), false)
  assert.equal(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '' }), null)
  assert.match(validateCatalogDef({ kind: 'chart', name: 'n', render: () => '' }), /id/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'widget', name: 'n', render: () => '' }), /kind/)
})

test('内置目录：81 个条目、14 张图表，且不再包含与 present 冲突的弹窗/抽屉占位', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog') })
  assert.deepEqual(catalog.errors, [])
  assert.equal(catalog.entries.size, 81)
  assert.equal([...catalog.entries.values()].filter((entry) => entry.kind === 'chart').length, 14)
  for (const id of ['comp-modal', 'comp-drawer', 'comp-map', 'comp-video']) {
    assert.equal(catalog.entries.has(id), false, `不应再内置 ${id}`)
  }
  for (const id of ['comp-rule', 'screen-crud', 'screen-shell', 'chart-map', 'screen-map', 'comp-table']) {
    assert.equal(catalog.entries.has(id), true, `缺少 ${id}`)
  }
  for (const helper of ['_helpers', '_geo', '_geo-data', '_cells']) {
    assert.equal(catalog.entries.has(helper), false)
  }
})

test('全部内置部件在深浅两种底色下都能渲染出非空内容', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-2') })
  for (const entry of catalog.entries.values()) {
    for (const theme of ['light', 'dark']) {
      const ctx = { width: entry.size.w, height: entry.size.h, theme }
      const out = entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), ctx)
      assert.equal(typeof out, 'string', `${entry.id} 未返回字符串`)
      assert.ok(out.trim().length > 0, `${entry.id} 渲染为空`)
    }
  }
})

test('checkRender：未知部件、越界、悬空跳转、热区越界', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-3') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.width = 400
  page.height = 300
  page.elements.push({ id: 'ok', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 100, h: 40, props: {} })
  page.elements.push({ id: 'unknown', kind: 'catalog', catalogId: 'no-such', x: 10, y: 10, w: 50, h: 20, props: {} })
  page.elements.push({ id: 'oob', kind: 'catalog', catalogId: 'comp-kpi', x: 380, y: 10, w: 100, h: 40, props: {} })
  page.elements.push({ id: 'bad', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 60, w: 80, h: 40, props: {}, link: { type: 'page', pageId: 'missing' } })
  page.elements.push({
    id: 'hot', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 120, w: 80, h: 40, props: {},
    hotspots: [{ id: 'hs', label: '按钮', x: 60, y: 0, w: 40, h: 30 }],
  })
  const report = checkRender(spec, catalog.entries)
  assert.deepEqual(
    report.problems.map((problem) => problem.kind).sort(),
    ['dangling-link', 'hotspot-out-of-bounds', 'out-of-bounds', 'unknown-catalog'],
  )
})

test('renderStaticHtml：自包含、视图切换、弹层与批注按锚点派生', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-4') })
  const def = catalog.entries.get('chart-line')
  const spec = makeSkeleton()
  const page1 = defaultPage({ id: 'page-1', name: '列表' })
  const page2 = defaultPage({ id: 'page-2', name: '详情' })
  const overlay = defaultPage({ id: 'page-3', name: '弹窗', present: 'modal', width: 480, height: 300 })
  page1.elements.push(makeCatalogElement(def, { id: 'el-chart', x: 20, y: 20, w: 400, h: 240 }))
  page1.elements.push({ id: 'el-btn', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 300, w: 100, h: 36, props: {}, link: { type: 'page', pageId: 'page-2' } })
  page2.elements.push({ id: 'el-back', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 100, h: 36, props: {}, link: { type: 'back' } })
  spec.prototype = { startPageId: 'page-1', pages: [page1, page2, overlay] }
  spec.sections[0].pageIds = ['page-1', 'page-2']
  spec.annotations = [
    { id: 'a1', targetId: 'el-chart', category: 'issue', severity: 'major', status: 'open', text: '注意数据口径' },
    { id: 'a2', targetId: spec.sections[0].id, category: 'todo', severity: 'minor', status: 'open', text: '章节批注' },
  ]

  const html = renderStaticHtml(spec, { catalog: catalog.entries })
  assert.ok(html.includes('id="proto"'))
  assert.ok(html.includes('data-start="page-1"'))
  assert.ok(html.includes('data-present="modal"'))
  assert.ok(html.includes('data-link="page:page-2"'))
  assert.ok(html.includes('<svg'))
  assert.ok(html.includes('class="sec-pages"'), '文档章节应有对应原型入口')
  assert.ok(html.includes('data-anno-kind="prototype"'))
  assert.ok(html.includes('data-anno-kind="document"'))
  assert.ok(html.includes('data-anno-target="el-chart"'))
  assert.ok(html.includes('注意数据口径'))
  assert.equal(/https?:\/\//.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), false)
  assert.ok(!html.includes('data-doc='), '不再依赖运行时读取 docs')
  assert.ok(!html.includes('data-anno-jump'), '批注锚点属性已统一为 data-anno-target')
})

test('renderStaticHtml：仅文档时无视图切换，默认文档视图', () => {
  const spec = makeSkeleton()
  spec.prototype.pages = []
  spec.prototype.startPageId = null
  const html = renderStaticHtml(spec)
  assert.ok(!html.includes('<div class="viewbar"'))
  assert.ok(!html.includes('class="layout has-viewbar"'))
  assert.ok(html.includes('class="layout" data-view="doc"'))
})

test('导出页外壳：定高 flex 布局，不写死头部高度，空批注不占列', () => {
  const html = renderStaticHtml(makeSkeleton())
  assert.ok(html.includes('<body class="has-viewbar">'), '双视图导出应有定高外壳')
  assert.ok(html.includes('body.has-viewbar{display:flex;flex-direction:column'), '外壳应是定高 flex 列')
  assert.ok(!html.includes('calc(100vh - 150px)'), '外壳高度不能写死头部像素值')
  assert.ok(html.includes('.view-doc{display:grid'), '文档视图应保持两栏网格')
  assert.ok(!html.includes('.view{display:block}'), '通用 .view 规则会覆盖 view-doc 的两栏网格')
  assert.ok(!html.includes('class="layout has-viewbar has-annos"'), '无批注时不应预留批注列')
  assert.ok(!html.includes('<aside class="annos">'), '无批注时不渲染批注面板')
})

test('导出页外壳：有批注时保留批注列', () => {
  const spec = makeSkeleton()
  spec.annotations = [{ id: 'a1', targetId: spec.sections[0].id, category: 'todo', severity: 'minor', status: 'open', text: '章节批注' }]
  const html = renderStaticHtml(spec)
  assert.ok(html.includes('class="layout has-viewbar has-annos" data-view="proto"'))
  assert.ok(html.includes('<aside class="annos">'))
})

test('导出页运行时是真实可编译函数，自动预览不触发真实全屏', () => {
  const source = runPrototype.toString()
  assert.doesNotThrow(() => new Function(`(${source})`))
  assert.match(source, /function setFullscreen\(on, gesture\)/)
  assert.match(source, /if \(!gesture\) return/)
  assert.match(source, /location\.search\.indexOf\('preview'\) >= 0/)
  assert.match(source, /data-anno-target/)
})

test('jsonForScript 转义 < 与行分隔符', () => {
  const value = jsonForScript({ a: '<script>', b: '\u2028' })
  assert.ok(value.includes('\\u003cscript>'))
  assert.ok(value.includes('\\u2028'))
})

test('runCheck 只读：不创建 dist，也不改 spec.json', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, readySpec())
    const before = readFileSync(workspace.specPath, 'utf8')
    const result = await runCheck({ workspace })
    assert.equal(result.ok, true)
    assert.equal(existsSync(workspace.distDir), false)
    assert.equal(readFileSync(workspace.specPath, 'utf8'), before)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runCheck：缺失图片与越界图片都阻断', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = readySpec()
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'img', src: 'assets/missing.png' }))
    writeWorkspaceSpec(workspace, spec)
    const result = await runCheck({ workspace })
    assert.equal(result.ok, false)
    assert.deepEqual(result.missingImages, ['assets/missing.png'])
    assert.equal(existsSync(workspace.distDir), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runCheck：坏引用是阻断项，互补提醒不阻断', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = readySpec()
    spec.sections[0].pageIds = ['missing-page']
    spec.sections[0].markdown = '按钮放在页面右上角，宽度 120px。'
    writeWorkspaceSpec(workspace, spec)
    const result = await runCheck({ workspace })
    assert.equal(result.ok, false)
    assert.deepEqual(result.hardConsistency.map((problem) => problem.kind), ['missing-page'])
    assert.ok(result.consistency.problems.some((problem) => problem.kind === 'doc-visual-overlap'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runBuild：检查通过只产出 spec.html + spec.json，正文内嵌、图片内联', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'logo.png'), pngBytes())
    const spec = readySpec()
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'el-logo', src: 'assets/logo.png' }))
    spec.annotations = [{ id: 'a1', targetId: 'el-rule', category: 'issue', severity: 'minor', status: 'open', text: '示例批注' }]
    writeWorkspaceSpec(workspace, spec)

    const result = await runBuild({ workspace })
    assert.equal(result.ok, true)
    assert.equal(result.wrote, true)
    assert.deepEqual(readdirSync(workspace.distDir).sort(), ['spec.html', 'spec.json'])
    assert.equal(result.inlinedImages, 1)

    const html = readFileSync(result.htmlPath, 'utf8')
    assert.ok(html.includes('在这里描述需求背景与目标'), '文档正文应在构建期内嵌')
    assert.ok(html.includes('data:image/png;base64,'))
    assert.ok(html.includes('示例批注'))

    const toc = JSON.parse(readFileSync(result.specTocPath, 'utf8'))
    assert.equal('markdown' in toc.sections[0], false, 'spec.json 只存目录')
    assert.equal(toc.sections[0].file, 'docs/' + toc.sections[0].id + '.md')
    assert.deepEqual(toManifest(spec).sections.map((section) => section.file), [toc.sections[0].file])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runCheck：缺失文档文件阻断构建（正文是唯一真源，丢了不能静默）', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, readySpec())
    const loaded = readWorkspaceSpec(workspace, makeSkeleton)
    const file = loaded.spec.sections[0].file
    rmSync(join(workspace.dir, file), { force: true })
    const result = await runCheck({ workspace })
    assert.equal(result.ok, false)
    assert.deepEqual(result.missingDocs.map((doc) => doc.file), [file])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runBuild：检查未通过时不写任何产物', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = readySpec()
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'img', src: 'assets/missing.png' }))
    writeWorkspaceSpec(workspace, spec)
    const result = await runBuild({ workspace })
    assert.equal(result.ok, false)
    assert.equal(result.wrote, false)
    assert.equal(existsSync(workspace.distDir), false, '失败构建不得留下 dist')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runBuild：非法项目目录模块给出提示但仍可构建（未被引用的模块不影响交付）', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.catalogDir, { recursive: true })
    writeFileSync(join(workspace.catalogDir, 'bad.js'), "export default { id: 'bad', kind: 'chart', name: 'no render' }\n")
    writeWorkspaceSpec(workspace, readySpec())
    const result = await runBuild({ workspace })
    assert.equal(result.ok, true)
    assert.ok(result.catalogErrors.length >= 1)
    assert.ok(result.warnings.some((warning) => warning.includes('目录模块问题')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runBuild：spec.json 缺失时用空骨架并提示', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const result = await runBuild({ workspace })
    assert.equal(result.ok, true)
    assert.ok(result.warnings.some((warning) => warning.includes('未找到')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('一致性：重复页面 / 缺失批注锚点也会被 checkConsistency 抓到', () => {
  const spec = makeSkeleton()
  spec.prototype.pages.push(defaultPage({ id: spec.prototype.pages[0].id, name: '重复' }))
  spec.annotations = [{ id: 'a', targetId: 'ghost', category: 'issue', severity: 'blocker', status: 'open', text: 'x' }]
  const kinds = checkConsistency(spec).problems.map((problem) => problem.kind)
  assert.ok(kinds.includes('duplicate-page'))
  assert.ok(kinds.includes('missing-annotation-target'))
})

test('parseSpecJson 容忍 UTF-8 BOM', () => {
  assert.equal(parseSpecJson('\uFEFF{"a":1}').a, 1)
  assert.throws(() => parseSpecJson('{ not json'))
})
