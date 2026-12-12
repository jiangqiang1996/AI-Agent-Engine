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
  assert.match(validateCatalogDef({ id: 'Bad Id', kind: 'chart', name: 'n', render: () => '' }), /kebab-case/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '', propSchema: [{ key: 'x', type: 'bogus' }] }), /类型不支持/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '', propSchema: [{ type: 'text' }] }), /字符串 key/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '', propSchema: [{ key: 'x', type: 'select' }] }), /options/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '', defaultProps: { x: 1 }, propSchema: [{ key: 'y', type: 'text' }] }), /defaultProps/)
  assert.equal(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '', defaultProps: { config: { show: true } }, propSchema: [{ key: 'config.show', type: 'boolean' }] }), null)
})

test('内置目录：106 个条目、14 张图表，且不再包含与 present 冲突的弹窗/抽屉占位', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog') })
  assert.deepEqual(catalog.errors, [])
  assert.equal(catalog.entries.size, 106)
  assert.equal([...catalog.entries.values()].filter((entry) => entry.kind === 'chart').length, 14)
  for (const id of ['comp-modal', 'comp-drawer', 'comp-map', 'comp-video']) {
    assert.equal(catalog.entries.has(id), false, `不应再内置 ${id}`)
  }
  for (const id of ['comp-rule', 'screen-crud', 'screen-shell', 'chart-map', 'screen-map', 'comp-table']) {
    assert.equal(catalog.entries.has(id), true, `缺少 ${id}`)
  }
  // Element Plus 风格补齐：表单、反馈、导航各取代表
  for (const id of ['comp-transfer', 'comp-cascader', 'comp-slider', 'comp-input-number', 'comp-time-picker', 'comp-color-picker', 'comp-skeleton', 'comp-result', 'comp-tag', 'comp-dropdown', 'comp-popover', 'comp-tooltip', 'comp-popconfirm', 'comp-notification', 'comp-loading', 'comp-splitter', 'comp-segmented', 'comp-anchor', 'comp-tour', 'comp-watermark', 'comp-dialog']) {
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
    hotspots: [
      { id: 'hs', label: '按钮', x: 60, y: 0, w: 40, h: 30 },
      { id: 'hs-bad', label: '坏热区', x: 0, y: 0, w: 10, h: 10, link: { type: 'wat' } },
    ],
  })
  page.elements.push({ id: 'bad-link', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 180, w: 80, h: 40, props: {}, link: { type: 'page' } })
  const report = checkRender(spec, catalog.entries)
  assert.deepEqual(
    report.problems.map((problem) => problem.kind).sort(),
    ['dangling-link', 'hotspot-out-of-bounds', 'invalid-hotspot-link', 'invalid-link', 'out-of-bounds', 'unknown-catalog'],
  )
})

test('checkRender：文字元素互相遮挡报 element-overlap，同组 / 无文字 / 整页框架不算', async () => {  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-overlap') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.width = 600
  page.height = 400
  page.elements.push({ id: 'a', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 120, h: 50, props: { label: 'A', value: '1' } })
  page.elements.push({ id: 'b', kind: 'catalog', catalogId: 'comp-kpi', x: 20, y: 20, w: 120, h: 50, props: { label: 'B', value: '2' } })
  // 同一 groupId：有意叠放的组合件
  page.elements.push({ id: 'g1', kind: 'catalog', catalogId: 'comp-kpi', x: 300, y: 0, w: 100, h: 40, props: { label: 'G1', value: '1' }, groupId: 'grp' })
  page.elements.push({ id: 'g2', kind: 'catalog', catalogId: 'comp-kpi', x: 320, y: 10, w: 100, h: 40, props: { label: 'G2', value: '2' }, groupId: 'grp' })
  // 整页框架（后台外壳）允许被内容叠放
  page.elements.push({ id: 'shell', kind: 'catalog', catalogId: 'screen-shell', x: 0, y: 0, w: 600, h: 400, props: {} })
  // 无文字装饰只做底衬
  page.elements.push({ id: 'bg', kind: 'catalog', catalogId: 'comp-divider', x: 0, y: 200, w: 200, h: 100, props: {} })
  page.elements.push({ id: 'txt', kind: 'catalog', catalogId: 'comp-kpi', x: 10, y: 210, w: 100, h: 40, props: { label: 'T', value: '3' } })

  const overlaps = checkRender(spec, catalog.entries).problems.filter((problem) => problem.kind === 'element-overlap')
  assert.equal(overlaps.length, 1)
  assert.match(overlaps[0].detail, /a\(comp-kpi\) 与 b\(comp-kpi\)/)
})

test('checkRender：控件没有跳转目标时给出交互提醒，不阻断渲染', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-ctrl') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.elements.push({ id: 'btn', kind: 'catalog', catalogId: 'comp-button', x: 0, y: 0, w: 100, h: 36, props: { text: '新增' } })
  const report = checkRender(spec, catalog.entries)
  assert.equal(report.problems.length, 0, '无目标只是提醒，不是渲染错误')
  assert.ok(report.interactions.some((item) => item.kind === 'control-without-target' && item.detail.includes('新增')))

  // 有同名页面时自动接线，提醒消失
  spec.prototype.pages.push(defaultPage({ id: 'create', name: '新增' }))
  const wired = checkRender(spec, catalog.entries)
  assert.equal(wired.interactions.length, 0, '页面名可匹配时不应再提醒')
})

test('renderStaticHtml：组件内控件按页面名自动接线，显式目标优先', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-static-ctrl') })
  const spec = makeSkeleton()
  const home = spec.prototype.pages[0]
  spec.prototype.pages.push(defaultPage({ id: 'users', name: '用户管理' }))
  home.elements.push({
    id: 'nav', kind: 'catalog', catalogId: 'comp-sidenav', x: 0, y: 0, w: 190, h: 280,
    props: { title: '菜单', items: [{ label: '用户管理' }, { label: '角色管理', page: 'users' }] },
  })
  const html = renderStaticHtml(spec, { catalog: catalog.entries })
  assert.match(html, /data-ctrl="menu" data-label="用户管理"[^>]*data-goto="users"/)
  assert.match(html, /data-ctrl="menu" data-label="角色管理"[^>]*data-goto="users"/, '显式 page 不被按名匹配覆盖')
})

test('runCheck：控件无目标只在 warnings 里提醒，不阻断构建', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = readySpec()
    spec.prototype.pages[0].elements.push({ id: 'btn', kind: 'catalog', catalogId: 'comp-button', x: 340, y: 20, w: 100, h: 36, props: { text: '未配置按钮' } })
    writeWorkspaceSpec(workspace, spec)
    const result = await runCheck({ workspace })
    assert.equal(result.ok, true)
    assert.ok(result.warnings.some((warning) => warning.includes('交互提醒') && warning.includes('未配置按钮')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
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
  assert.ok(html.includes('"name":"列表"'), '内嵌页面名供原型内按名跳转')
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

test('renderStaticHtml：批注按作用域独立统计（原型视图不算文档批注）', () => {
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  const other = defaultPage({ id: 'page-2', name: '第二页' })
  page.elements.push({ id: 'el-1', kind: 'catalog', catalogId: 'comp-button', x: 0, y: 0, w: 100, h: 40, props: {} })
  other.elements.push({ id: 'el-2', kind: 'catalog', catalogId: 'comp-button', x: 0, y: 0, w: 100, h: 40, props: {} })
  spec.prototype.pages.push(other)
  spec.annotations = [
    { id: 'p1', targetId: 'el-1', category: 'issue', severity: 'major', status: 'open', text: '原型批注 1' },
    { id: 'p2', targetId: 'el-2', category: 'issue', severity: 'minor', status: 'open', text: '原型批注 2' },
    { id: 'd1', targetId: spec.sections[0].id, category: 'todo', severity: 'minor', status: 'open', text: '文档批注' },
  ]
  const html = renderStaticHtml(spec)
  assert.ok(html.includes('data-proto-total="2" data-doc-total="1"'), '批注列应带分作用域总数')
  assert.ok(html.includes('<span class="anno-visible">1</span> / <span class="anno-total">2</span>'), '起始页可见原型批注 1 / 原型总数 2')
  assert.ok(html.includes('class="outline"'), '文档大纲应始终渲染')
})

test('renderStaticHtml：批注图钉按严重度取首条、计数正确，卡片带作用域 / 状态 / 回复', () => {
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.elements.push({ id: 'el-1', kind: 'catalog', catalogId: 'comp-button', x: 0, y: 0, w: 100, h: 40, props: {} })
  spec.annotations = [
    { id: 'a1', targetId: spec.sections[0].id, category: 'todo', severity: 'blocker', status: 'resolved', text: '章节问题', author: '产品' },
    { id: 'a2', targetId: 'el-1', category: 'issue', severity: 'minor', status: 'open', text: '次要问题' },
    { id: 'a3', targetId: 'el-1', category: 'issue', severity: 'major', status: 'open', text: '主要问题', replies: [{ id: 'r1', author: '开发', createdAt: '2026-01-02T03:04', text: '已确认' }] },
    { id: 'a4', targetId: page.id, category: 'confirm', severity: 'major', status: 'wontfix', text: '页面问题' },
  ]
  const html = renderStaticHtml(spec)
  // 元素上两条批注：图钉数字 2，颜色按最高严重度 major，title 取 major 那条
  assert.match(html, /<span class="pin pin-major" title="主要问题">2<\/span>/)
  // 页面图钉与章节图钉各自 1 条
  assert.match(html, /<span class="pin pin-blocker" title="章节问题">1<\/span>/)
  assert.match(html, /<span class="pin pin-major" title="页面问题">1<\/span>/)
  // 卡片：作用域派生、状态样式、锚点标签、回复
  assert.match(html, /class="anno anno-blocker" data-anno-kind="document"/)
  assert.equal((html.match(/class="anno anno-(major|minor)" data-anno-kind="prototype"/g) || []).length, 3)
  assert.ok(html.includes('<span class="scope">文档</span>'))
  assert.ok(html.includes('<span class="scope">原型</span>'))
  assert.ok(html.includes('class="status status-resolved"'))
  assert.ok(html.includes('class="status status-wontfix"'))
  assert.ok(html.includes('锚点：概述'))
  assert.ok(html.includes('<li class="reply"><span class="reply-meta">开发 · 2026-01-02T03:04</span>已确认</li>'))
})

test('renderStaticHtml：弹窗 / 抽屉页带叠加标记与设计尺寸，章节只链接存在的原型页', () => {
  const spec = makeSkeleton()
  const base = spec.prototype.pages[0]
  const modal = defaultPage({ id: 'p-modal', name: '弹窗', present: 'modal', width: 480, height: 320 })
  const drawer = defaultPage({ id: 'p-drawer', name: '抽屉', present: 'drawer-right', width: 420, height: 800 })
  spec.prototype.pages.push(modal, drawer)
  spec.sections[0].pageIds = [base.id, 'p-missing']
  const html = renderStaticHtml(spec)
  assert.ok(html.includes('data-present="modal" data-theme="light" data-overlay="true" data-w="480" data-h="320"'))
  assert.ok(html.includes('data-present="drawer-right" data-theme="light" data-overlay="true" data-w="420" data-h="800"'))
  assert.ok(html.includes('width:480px;height:320px;'), '弹窗按设计尺寸')
  assert.ok(html.includes('width:420px;'), '抽屉只锁宽度')
  assert.equal((html.match(/class="sec-page-link"/g) || []).length, 1, '不存在的页面不渲染入口')
  assert.ok(html.includes(`data-goto="${base.id}"`))
  assert.ok(!html.includes('data-goto="p-missing"'))
})

test('renderStaticHtml：空规格不渲染视图切换、批注列与运行时', () => {
  const html = renderStaticHtml({})
  assert.ok(!html.includes('<div class="viewbar"'))
  assert.ok(!html.includes('<aside'))
  assert.ok(html.includes('data-view="doc"'))
  assert.ok(!html.includes('runPrototype'), '没有原型也没有章节时不需要运行时')
  assert.ok(html.includes('id="spec-data"'))
})

test('renderStaticHtml：只有文档时仍带运行时（目录高亮），且没有视图切换', () => {
  const spec = makeSkeleton()
  spec.prototype.pages = []
  spec.prototype.startPageId = null
  const html = renderStaticHtml(spec)
  assert.ok(!html.includes('<div class="viewbar"'))
  assert.ok(html.includes('function runPrototype'), '文档目录需要运行时做高亮')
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
  assert.ok(html.includes('<aside class="annos"'), '有批注时应渲染批注面板')
})

test('导出页运行时是真实可编译函数，自动预览不触发真实全屏', () => {
  const source = runPrototype.toString()
  assert.doesNotThrow(() => new Function(`(${source})`))
  assert.match(source, /function setFullscreen\(on, gesture\)/)
  assert.match(source, /if \(!gesture\) return/)
  assert.match(source, /location\.search\.indexOf\('preview'\) >= 0/)
  assert.match(source, /data-anno-target/)
  assert.match(source, /data-proto-total/, '批注计数应读分作用域总数')
  assert.match(source, /function scrollToSection/, '章节跳转应定位标题并高亮目录')
  assert.match(source, /setActiveSection/, '文档目录应跟随滚动高亮')
  assert.match(source, /function autoPageId/, '原型内同名文字应可直接跳转')
  assert.match(source, /pageByName/, '按页面名索引跳转目标')
  assert.match(source, /function linkBelowPoint/, '热区被点击时应先看它下面真正盖着的语义目标')
  assert.match(source, /elementsFromPoint/, '用命中测试判断热区下方的元素')
  assert.match(source, /function hotspotByText/, '热区错位时按点击处的文字找回对应热区')
  assert.match(source, /function textBelowPoint/, '读取点击点下方最内层的直接文字')
  assert.match(source, /function activateControl/, '菜单 / 按钮 / 页签应统一走 activateControl')
  assert.match(source, /data-ctrl/, '控件由 data-ctrl 标记')
  assert.match(source, /data-ctrl-panel/, '展开 / 互斥控件应能切换受控面板')
  assert.match(source, /ctrl-hint/, '没有目标的控件点击时应有可见提示')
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
    assert.deepEqual(result.imageProblems.map((problem) => problem.src), ['assets/missing.png'])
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

test('runBuild：spec.json 缺失时阻断，不写占位产物', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const result = await runBuild({ workspace })
    assert.equal(result.ok, false)
    assert.equal(result.missingSpec, true)
    assert.equal(result.wrote, false)
    assert.ok(result.warnings.some((warning) => warning.includes('未找到')))
    assert.equal(existsSync(join(workspace.distDir, 'spec.html')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('一致性：重复页面 / 缺失批注锚点也会被 checkConsistency 抓到', () => {
  const spec = makeSkeleton()
  spec.prototype.pages.push(defaultPage({ id: spec.prototype.pages[0].id, name: '重复' }))
  spec.annotations = [{ id: 'a', targetId: 'ghost', category: 'issue', severity: 'blocker', status: 'open', text: 'x' }]
  const kinds = checkConsistency(spec).problems.map((problem) => problem.kind)
  assert.ok(kinds.includes('duplicate-id'))
  assert.ok(kinds.includes('missing-annotation-target'))
})

test('parseSpecJson 容忍 UTF-8 BOM', () => {
  assert.equal(parseSpecJson('\uFEFF{"a":1}').a, 1)
  assert.throws(() => parseSpecJson('{ not json'))
})
