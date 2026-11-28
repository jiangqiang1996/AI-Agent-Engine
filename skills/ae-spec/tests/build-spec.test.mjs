import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')

import {
  atomicWriteFile,
  buildAnnotationRules,
  buildAnnotations,
  checkRender,
  collectImageSources,
  defaultImage,
  defaultPage,
  elementLinkValue,
  ensureUniqueId,
  inlineSpecImages,
  isSafeCatalogFile,
  loadCatalog,
  makeCatalogElement,
  makePrototypeSkeleton,
  makeSkeleton,
  normalizeId,
  normalizeLink,
  PAGE_PRESETS,
  renderStaticHtml,
  runBuild,
  validateCatalogDef,
} from '../scripts/build-spec.mjs'
import { mimeForFile, normalizePresent, isStackedPage, PAGE_BACKGROUNDS, pageBackground, pageIsDark, parseSpecJson, PROTOTYPE_RUNTIME } from '../scripts/spec-model.mjs'

const BUILD_URL = new URL('../scripts/build-spec.mjs', import.meta.url).href

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'spec-cases-'))
}

const WORK = { date: '20260101', name: 'case' }

function writeSpec(root, spec) {
  const dir = join(root, 'ae', 'spec', WORK.date, WORK.name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'spec.json'), JSON.stringify(spec))
  return dir
}

/** 1×1 PNG 字节 */
function pngBytes() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  )
}

test('normalizeId / ensureUniqueId', () => {
  assert.equal(normalizeId('  Hello, World!  '), 'hello-world')
  assert.equal(normalizeId(''), 'untitled')
  const used = new Set()
  assert.equal(ensureUniqueId('a', used), 'a')
  assert.equal(ensureUniqueId('a', used), 'a-2')
})

test('makeSkeleton 含 Markdown 章节与单页原型，makePrototypeSkeleton 为纯大屏原型', () => {
  const doc = makeSkeleton()
  assert.ok(Array.isArray(doc.sections) && doc.sections.length === 1)
  assert.equal(typeof doc.sections[0].markdown, 'string')
  assert.equal('blocks' in doc.sections[0], false, '文档不再有区块模型')
  assert.equal(doc.prototype.pages.length, 1)
  assert.equal(doc.prototype.startPageId, doc.prototype.pages[0].id)
  const proto = makePrototypeSkeleton()
  assert.deepEqual(proto.sections, [])
  assert.equal(proto.prototype.pages.length, 1)
  assert.equal(proto.prototype.pages[0].theme, 'dark')
  assert.deepEqual([proto.prototype.pages[0].width, proto.prototype.pages[0].height], [PAGE_PRESETS.screen.width, PAGE_PRESETS.screen.height])
})

test('defaultPage 支持尺寸预设与弹层标记', () => {
  const page = defaultPage({ preset: 'mobile', name: '登录', present: 'modal', theme: 'dark' })
  assert.deepEqual([page.width, page.height], [PAGE_PRESETS.mobile.width, PAGE_PRESETS.mobile.height])
  assert.equal(page.present, 'modal')
  assert.equal(page.theme, 'dark')
  assert.ok(page.id)
  assert.deepEqual(page.elements, [])
})

test('normalizeLink / elementLinkValue 只接受合法跳转', () => {
  assert.deepEqual(normalizeLink({ type: 'page', pageId: 'p2' }), { type: 'page', pageId: 'p2' })
  assert.equal(normalizeLink({ type: 'page' }), null)
  assert.deepEqual(normalizeLink({ type: 'back' }), { type: 'back' })
  assert.deepEqual(normalizeLink({ type: 'close' }), { type: 'close' })
  assert.equal(normalizeLink({ type: 'bogus' }), null)
  assert.equal(normalizeLink(null), null)
  assert.equal(elementLinkValue({ link: { type: 'page', pageId: 'p2' } }), 'page:p2')
  assert.equal(elementLinkValue({ link: { type: 'back' } }), 'back')
  assert.equal(elementLinkValue({}), '')
})

test('isSafeCatalogFile 阻止目录穿越', () => {
  assert.equal(isSafeCatalogFile('chart-line.js'), true)
  assert.equal(isSafeCatalogFile('_helpers.js'), true)
  assert.equal(isSafeCatalogFile('../evil.js'), false)
  assert.equal(isSafeCatalogFile('a/b.js'), false)
  assert.equal(isSafeCatalogFile('a\\b.js'), false)
  assert.equal(isSafeCatalogFile('..'), false)
  assert.equal(isSafeCatalogFile('notes.txt'), false)
})

test('validateCatalogDef 校验模块契约', () => {
  assert.equal(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n', render: () => '' }), null)
  assert.match(validateCatalogDef(null), /对象/)
  assert.match(validateCatalogDef({ kind: 'chart', name: 'n', render: () => '' }), /id/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'widget', name: 'n', render: () => '' }), /kind/)
  assert.match(validateCatalogDef({ id: 'a', kind: 'chart', name: 'n' }), /render/)
})

test('loadCatalog 加载内置目录：图表与组件齐全，且不含辅助文件', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir') })
  assert.equal(catalog.errors.length, 0)
  const charts = [...catalog.entries.values()].filter((e) => e.kind === 'chart')
  assert.ok(charts.length >= 14, `图表数量应不少于 14，实际 ${charts.length}`)
  assert.ok(catalog.entries.has('chart-line'))
  assert.ok(catalog.entries.has('chart-map'), '应内置地图图表')
  assert.ok(catalog.entries.has('comp-kpi'))
  assert.ok(catalog.entries.has('screen-map'), '应内置大屏地图')
  assert.ok(catalog.entries.has('comp-form'), '应内置表单区块')
  assert.ok(catalog.entries.has('comp-tree'), '应内置树')
  assert.ok(catalog.entries.has('screen-crud'), '应内置列表页脚手架')
  assert.equal(catalog.entries.has('comp-dialog'), false, '弹窗/抽屉由页面 present 承载，不再是独立组件')
  assert.equal(catalog.entries.has('_helpers'), false)
  assert.equal(catalog.entries.has('_geo'), false)
  assert.equal(catalog.entries.has('_geo-data'), false)
  for (const entry of catalog.entries.values()) {
    assert.equal(typeof entry.render, 'function')
    assert.ok(entry.moduleUrl.startsWith('/catalog/builtin/'))
  }
})

test('每个内置目录部件都能渲染出非空内容（全组件真实渲染）', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-c') })
  for (const entry of catalog.entries.values()) {
    const ctx = { width: entry.size && entry.size.w ? entry.size.w : 320, height: entry.size && entry.size.h ? entry.size.h : 200, theme: 'light' }
    let out
    assert.doesNotThrow(() => { out = entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), ctx) }, `render 抛错：${entry.id}`)
    assert.equal(typeof out, 'string', `render 未返回字符串：${entry.id}`)
    assert.ok(out.trim().length > 0, `render 返回空内容：${entry.id}`)
    assert.ok(!/unknown|undefined function/i.test(out), `render 输出异常：${entry.id}`)
  }
})

test('内置「规则标注」组件渲染规则文字或规则列表', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-rule') })
  const rule = catalog.entries.get('comp-rule')
  assert.ok(rule, '缺少 comp-rule')
  assert.equal(rule.group, '需求标注')
  const single = rule.render({ title: '登录页规则', text: '提交前校验手机号', tone: 'accent' }, { width: 300, height: 72 })
  assert.ok(single.includes('◆ 规则'))
  assert.ok(single.includes('登录页规则'))
  assert.ok(single.includes('提交前校验手机号'))
  const listed = rule.render({ title: '列表页规则', items: ['超过 10 条分页', '无数据时展示空态'], tone: 'warn' }, { width: 300, height: 72 })
  assert.ok(listed.includes('<li'))
  assert.ok(listed.includes('超过 10 条分页') && listed.includes('无数据时展示空态'))
})

test('loadCatalog 项目层同名 id 覆盖内置层，非法模块记入 errors', async () => {
  const root = makeTmp()
  try {
    const catalogDir = join(root, 'ae', 'spec', WORK.date, WORK.name, 'catalog')
    mkdirSync(catalogDir, { recursive: true })
    writeFileSync(
      join(catalogDir, 'chart-line.js'),
      "export default { id: 'chart-line', kind: 'chart', name: '我的折线', render: () => '<svg data-custom=\"1\"></svg>' }\n",
    )
    writeFileSync(join(catalogDir, 'broken.js'), "export default { id: 'broken', kind: 'chart', name: '缺 render' }\n")
    writeFileSync(join(catalogDir, 'throws.js'), "throw new Error('boom')\nexport default {}\n")
    writeFileSync(join(catalogDir, '_ignored.js'), "export default { id: 'ignored' }\n")
    const catalog = await loadCatalog({ projectRoot: root, date: WORK.date, name: WORK.name })
    const line = catalog.entries.get('chart-line')
    assert.equal(line.name, '我的折线')
    assert.equal(line.layer, 'project')
    assert.match(line.render({}, { width: 10, height: 10 }), /data-custom/)
    assert.equal(catalog.entries.has('ignored'), false)
    assert.ok(catalog.errors.some((e) => e.file === 'broken.js'))
    assert.ok(catalog.errors.some((e) => e.file === 'throws.js'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('renderStaticHtml 预渲染多页原型：页面、跳转、图表 SVG 与弹层', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-2') })
  const def = catalog.entries.get('chart-line')
  const spec = makeSkeleton()
  const page1 = defaultPage({ id: 'page-1', name: '列表' })
  const page2 = defaultPage({ id: 'page-2', name: '详情' })
  const overlay = defaultPage({ id: 'page-3', name: '弹窗', present: 'modal', width: 480, height: 300 })
  page1.elements.push(makeCatalogElement(def, { id: 'el-chart', x: 20, y: 20, w: 400, h: 240 }))
  page1.elements.push({ id: 'el-btn', kind: 'catalog', catalogId: 'comp-button', type: 'catalog:comp-button', x: 20, y: 300, w: 100, h: 36, props: {}, link: { type: 'page', pageId: 'page-2' } })
  page2.elements.push({ id: 'el-back', kind: 'catalog', catalogId: 'comp-button', type: 'catalog:comp-button', x: 20, y: 20, w: 100, h: 36, props: {}, link: { type: 'back' } })
  spec.prototype = { startPageId: 'page-1', pages: [page1, page2, overlay] }
  spec.annotations = [{ id: 'a1', scope: 'prototype', targetId: 'el-chart', category: 'issue', severity: 'major', status: 'open', text: '注意数据口径', replies: [] }]

  const html = renderStaticHtml(spec, { catalog: catalog.entries })
  assert.ok(html.includes('id="proto"'))
  assert.ok(html.includes('data-start="page-1"'))
  assert.ok(html.includes('data-page="page-2"'))
  assert.ok(html.includes('data-present="modal"'))
  assert.ok(html.includes('data-link="page:page-2"'))
  assert.ok(html.includes('data-link="back"'))
  assert.ok(html.includes('<svg'))
  assert.ok(html.includes('id="el-chart"'))
  assert.ok(html.includes('注意数据口径'))
  assert.ok(html.includes('列表') && html.includes('详情'))
  // 离线：除 SVG 命名空间外不得有外部请求
  assert.equal(/https?:\/\//.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), false)
})

test('页面呈现方式：整页 / 弹窗 / 左右抽屉都由 present 决定', () => {
  const spec = makeSkeleton()
  spec.prototype.pages = [
    defaultPage({ id: 'p-page', name: '列表', present: 'page' }),
    defaultPage({ id: 'p-modal', name: '新增', present: 'modal', width: 600, height: 420 }),
    defaultPage({ id: 'p-right', name: '详情', present: 'drawer-right', width: 480, height: 900 }),
    defaultPage({ id: 'p-left', name: '筛选', present: 'drawer-left', width: 360, height: 900 }),
  ]
  spec.prototype.startPageId = 'p-page'

  const html = renderStaticHtml(spec)
  assert.ok(html.includes('data-present="page"'))
  assert.ok(html.includes('data-present="modal"'))
  assert.ok(html.includes('data-present="drawer-right"'))
  assert.ok(html.includes('data-present="drawer-left"'))
  assert.ok(html.includes('data-overlay="false"'), '整页不应标记为叠加')
  assert.ok(html.includes('data-overlay="true"'), '弹窗与抽屉应标记为叠加')
  // 三种叠加形态都要有对应样式
  assert.ok(html.includes('[data-present="modal"] .page-inner'))
  assert.ok(html.includes('[data-present="drawer-right"] .page-inner'))
  assert.ok(html.includes('[data-present="drawer-left"] .page-inner'))
})

test('present 规范化：非法值回退整页', () => {
  assert.equal(normalizePresent('modal'), 'modal')
  assert.equal(normalizePresent('drawer-right'), 'drawer-right')
  assert.equal(normalizePresent('drawer-left'), 'drawer-left')
  assert.equal(normalizePresent('drawer-top'), 'page', '未知形态回退整页')
  assert.equal(normalizePresent(undefined), 'page')

  assert.equal(defaultPage({ present: 'drawer-left' }).present, 'drawer-left')
  assert.equal(defaultPage({}).present, 'page')
  assert.equal(isStackedPage({ present: 'modal' }), true)
  assert.equal(isStackedPage({ present: 'page' }), false)
})

test('所有交互都走 link：跳页 + 目标页 present 决定换页还是弹窗/抽屉', () => {
  const spec = makeSkeleton()
  const list = defaultPage({ id: 'p-list', name: '列表' })
  const editModal = defaultPage({ id: 'p-edit', name: '新增', present: 'modal', width: 600, height: 420 })
  const detailDrawer = defaultPage({ id: 'p-detail', name: '详情', present: 'drawer-right', width: 480, height: 900 })

  list.elements.push(
    { id: 'btn-add', kind: 'catalog', catalogId: 'comp-button', type: 'catalog:comp-button', x: 10, y: 10, w: 80, h: 32, props: {}, link: { type: 'page', pageId: 'p-edit' } },
    { id: 'btn-detail', kind: 'catalog', catalogId: 'comp-button', type: 'catalog:comp-button', x: 100, y: 10, w: 80, h: 32, props: {}, link: { type: 'page', pageId: 'p-detail' } },
    {
      id: 'row-actions', kind: 'catalog', catalogId: 'comp-table', type: 'catalog:comp-table', x: 10, y: 60, w: 600, h: 240, props: {},
      hotspots: [
        { id: 'hs-edit', label: '编辑', x: 380, y: 6, w: 60, h: 24, link: { type: 'page', pageId: 'p-edit' } },
        { id: 'hs-view', label: '详情', x: 446, y: 6, w: 60, h: 24, link: { type: 'page', pageId: 'p-detail' } },
      ],
    },
  )
  editModal.elements.push({ id: 'btn-cancel', kind: 'catalog', catalogId: 'comp-button', type: 'catalog:comp-button', x: 10, y: 10, w: 80, h: 32, props: {}, link: { type: 'close' } })
  detailDrawer.elements.push({ id: 'btn-close', kind: 'catalog', catalogId: 'comp-button', type: 'catalog:comp-button', x: 10, y: 10, w: 80, h: 32, props: {}, link: { type: 'close' } })
  spec.prototype = { startPageId: 'p-list', pages: [list, editModal, detailDrawer] }

  const html = renderStaticHtml(spec)
  // 弹窗与抽屉都用同一种 link: page，靠目标页 present 区分
  assert.equal((html.match(/data-link="page:p-edit"/g) || []).length, 2, '按钮与热区都应指向弹窗页')
  assert.equal((html.match(/data-link="page:p-detail"/g) || []).length, 2, '按钮与热区都应指向抽屉页')
  assert.ok(html.includes('data-link="close"'), '弹窗/抽屉内应有关闭交互')
  assert.equal(/data-link="modal:/.test(html), false, '不应引入额外的交互类型')
  assert.equal(/data-link="drawer:/.test(html), false, '不应引入额外的交互类型')
})

test('地图：内置全国/省/市三级边界，可下钻与区域跳转', async () => {
  const geo = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'catalog', '_geo.js')).href)
  const { GEO_MAPS } = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'catalog', '_geo-data.js')).href)
  const chartMap = (await import(pathToFileURL(join(SKILL_DIR, 'assets', 'catalog', 'chart-map.js')).href)).default

  // 三级地图都在
  assert.equal(GEO_MAPS.china.level, 'country')
  assert.equal(GEO_MAPS.guangdong.level, 'province')
  assert.equal(GEO_MAPS.guangzhou.level, 'city')
  assert.ok(Object.keys(GEO_MAPS).length >= 34, '应覆盖全部省级行政区')

  // 区域名解析：带不带「省/市」都能命中
  assert.equal(geo.mapForRegion('广东省').key, 'guangdong')
  assert.equal(geo.mapForRegion('广东').key, 'guangdong')
  assert.equal(geo.mapForRegion('北京市').key, 'beijing')
  assert.equal(geo.mapForRegion('重庆市').key, 'chongqing')

  // 中国地图可下钻到省
  assert.ok(geo.childMapsOf('china').length >= 30)

  // 下钻：内嵌模板 + 可点区域
  const drilled = chartMap.render({ ...chartMap.defaultProps, map: 'guangdong', drill: ['guangzhou'] }, { theme: 'light' })
  assert.ok(drilled.includes('data-map-template="guangzhou"'), '应内嵌下钻模板')
  assert.ok(drilled.includes('data-drill="guangzhou"'), '广州区域应可点击下钻')
  assert.ok(drilled.includes('data-map-parent="china"'), '当前地图应记录自己的上级')
  assert.ok(drilled.includes('data-drill-back="1"'), '省份地图应提供返回上级按钮')

  const chinaDrill = chartMap.render({ ...chartMap.defaultProps, drill: ['guangdong'] }, { theme: 'light' })
  assert.ok(chinaDrill.includes('data-drill="guangdong"'), '中国地图上广东应可下钻')

  // 区域跳转：同一份 link 表达弹窗/关闭
  const linked = chartMap.render(
    { ...chartMap.defaultProps, regionLinks: { 江苏省: { type: 'page', pageId: 'p-js' }, 浙江省: { type: 'close' } } },
    { theme: 'light' },
  )
  assert.ok(linked.includes('data-link="page:p-js"'), '区域应可跳转页面')
  assert.ok(linked.includes('data-link="close"'), '区域应可关闭弹层')

  // 未嵌入的地图不下钻，避免体积失控
  const plain = chartMap.render(chartMap.defaultProps, { theme: 'light' })
  assert.equal(plain.includes('data-drill='), false, '未声明 drill 时不应可下钻')
  assert.ok(plain.length < 80 * 1024, '默认地图体积应可控')
})

test('页面底色决定组件配色：同一组件在大屏蓝底与普通白底自动适配', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-bg') })

  // 页面底色预设与解析
  assert.equal(pageBackground(defaultPage({ bg: 'blue' })), PAGE_BACKGROUNDS.blue.bg)
  assert.equal(pageBackground(defaultPage({ bg: 'light' })), '#ffffff')
  assert.equal(pageBackground(defaultPage({ bg: '#123456' })), '#123456', '支持任意 CSS 颜色')
  assert.equal(pageBackground(defaultPage({ theme: 'dark' })), PAGE_BACKGROUNDS.dark.bg, '未设 bg 时按 theme 推导')

  assert.equal(pageIsDark(defaultPage({ bg: 'blue' })), true)
  assert.equal(pageIsDark(defaultPage({ bg: 'light' })), false)
  assert.equal(pageIsDark(defaultPage({ bg: '#0b1e33' })), true, '自定义深色应按深色处理')
  assert.equal(pageIsDark(defaultPage({ bg: '#ffffff' })), false)
  assert.equal(pageIsDark(defaultPage({ bg: 'slate' })), true)

  // 同一个组件在两种底色下渲染结果必须不同（配色跟随页面）
  const stat = catalog.entries.get('comp-stat')
  const light = stat.render(stat.defaultProps, { width: 900, height: 128, theme: 'light' })
  const dark = stat.render(stat.defaultProps, { width: 900, height: 128, theme: 'dark' })
  assert.notEqual(light, dark, '深浅底色下组件配色应有差异')

  const card = catalog.entries.get('comp-card')
  const cardLight = card.render(card.defaultProps, { theme: 'light' })
  const cardDark = card.render(card.defaultProps, { theme: 'dark' })
  assert.ok(/background:(#ffffff|#fff)/.test(cardLight), '白底页卡片为白底')
  assert.equal(/background:(#ffffff|#fff)/.test(cardDark), false, '深底页卡片不应为白底')
})

test('导出页把页面底色写进 DOM，弹窗/抽屉内层也带底色', () => {
  const spec = makeSkeleton()
  spec.prototype.pages = [
    defaultPage({ id: 'p-blue', name: '大屏', bg: 'blue' }),
    defaultPage({ id: 'p-white', name: '普通', bg: 'light' }),
    defaultPage({ id: 'p-modal', name: '弹窗', bg: 'light', present: 'modal', width: 600, height: 420 }),
  ]
  spec.prototype.startPageId = 'p-blue'

  const html = renderStaticHtml(spec)
  assert.ok(html.includes(`background:${PAGE_BACKGROUNDS.blue.bg}`), '大屏页应写入蓝底')
  assert.ok(html.includes('background:#ffffff'), '普通页应写入白底')
  assert.ok(html.includes('data-theme="dark"'), '蓝底页应标记为深色主题')
  assert.ok(html.includes('data-theme="light"'), '白底页应标记为浅色主题')
  // 弹窗的内容层按设计尺寸显示并带底色；抽屉由 CSS 撑满高度
  assert.match(
    html,
    /class="page-inner" style="width:600px;height:420px;background:#ffffff"/,
    '弹窗内层应带设计尺寸与底色',
  )
  // 叠加页外层只做遮罩，底色写在内容层：外层不得带页面底色（否则会盖住遮罩与底层页）
  assert.match(
    html,
    /data-overlay="true" data-w="600" data-h="420" style="width:600px;height:420px;"><div class="page-inner"/,
    '弹窗外层不应带页面底色',
  )
})

test('renderStaticHtml 无目录时对 catalog 元素给出占位', () => {
  const spec = makeSkeleton()
  spec.prototype.pages[0].elements.push({ id: 'el-x', kind: 'catalog', catalogId: 'chart-line', x: 0, y: 0, w: 100, h: 60, props: {} })
  const html = renderStaticHtml(spec)
  assert.ok(html.includes('未知目录部件'))
})

test('inlineSpecImages 内联原型页面里的本地图片并报告缺失', () => {
  const root = makeTmp()
  try {
    mkdirSync(join(root, 'assets'), { recursive: true })
    writeFileSync(join(root, 'assets', 'logo.png'), pngBytes())
    const spec = makeSkeleton()
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'el-img', src: 'assets/logo.png' }))
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'el-miss', src: 'assets/missing.png' }))
    const { spec: out, inlined, missing } = inlineSpecImages(spec, root)
    assert.equal(inlined, 1)
    assert.deepEqual(missing, ['assets/missing.png'])
    assert.ok(out.prototype.pages[0].elements[0].src.startsWith('data:image/png;base64,'))
    assert.equal(out.prototype.pages[0].elements[1].src, 'assets/missing.png')
    assert.deepEqual(collectImageSources(spec).sort(), ['assets/logo.png', 'assets/missing.png'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('buildAnnotations 覆盖文档/原型锚点，并区分孤立锚点', () => {
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.elements.push({ id: 'el-1', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 100, h: 60, props: {} })
  spec.annotations = [
    { id: 'a1', scope: 'prototype', targetId: 'el-1', category: 'issue', severity: 'blocker', status: 'open', text: 'x', replies: [] },
    { id: 'a2', scope: 'document', targetId: spec.sections[0].id, pageId: page.id, category: 'todo', severity: 'minor', status: 'open', text: 'y', replies: [] },
    { id: 'a3', scope: 'prototype', targetId: 'ghost', category: 'todo', severity: 'minor', status: 'open', text: 'z', replies: [] },
  ]
  const r = buildAnnotations(spec)
  assert.equal(r.items.length, 2)
  assert.equal(r.orphans.length, 1)
  assert.equal(r.counts.total, 3)
  assert.equal(r.counts.orphans, 1)
  assert.deepEqual(r.counts.byScope, { prototype: 2, document: 1 })
  assert.equal(r.items.find((a) => a.id === 'a1').targetLabel, 'comp-kpi')
  const doc = r.items.find((a) => a.id === 'a2')
  assert.equal(doc.scope, 'document')
  assert.equal(doc.pageJump, page.id)
  assert.equal(doc.pageLabel, page.name)
})

test('buildAnnotationRules 导出的枚举、作用域与必闭项', () => {
  const rules = buildAnnotationRules()
  assert.deepEqual(rules.fields.properties.severity.enum, ['blocker', 'major', 'minor'])
  assert.deepEqual(rules.fields.properties.scope.enum, ['document', 'prototype'])
  assert.deepEqual(rules.aiConsumption.mustResolve, ['blocker', 'major'])
  assert.equal(rules.anchorSemantics.binding, 'id')
  assert.deepEqual(rules.anchorSemantics.targetIdSpace, ['section', 'prototype-page', 'prototype-element'])
})

test('atomicWriteFile 落盘可读回', () => {
  const dir = makeTmp()
  try {
    const file = join(dir, 'nested', 'out.json')
    atomicWriteFile(file, '{"ok":true}\n')
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runBuild 预渲染原型页面、内联图片并导出三份产物', async () => {
  const root = makeTmp()
  try {
    mkdirSync(join(root, 'assets'), { recursive: true })
    writeFileSync(join(root, 'assets', 'logo.png'), pngBytes())
    const spec = makeSkeleton()
    spec.meta.title = '示例规格'
    const page = spec.prototype.pages[0]
    page.elements.push({ id: 'el-chart', kind: 'catalog', catalogId: 'chart-bar', type: 'catalog:chart-bar', x: 20, y: 20, w: 420, h: 260, props: {} })
    page.elements.push(defaultImage({ id: 'el-logo', src: 'assets/logo.png' }))
    spec.annotations = [
      { id: 'a1', scope: 'prototype', targetId: 'el-chart', category: 'issue', severity: 'major', status: 'open', text: '示例批注', replies: [] },
    ]
    writeSpec(root, spec)

    const result = await runBuild({ cwd: root, date: WORK.date, name: WORK.name, scriptUrl: BUILD_URL })
    assert.ok(existsSync(result.htmlPath))
    assert.ok(existsSync(result.annotationsPath))
    assert.ok(existsSync(result.rulesPath))
    assert.ok(result.catalogCount >= 14, `目录条目应不少于 14，实际 ${result.catalogCount}`)
    assert.equal(result.inlinedImages, 1)
    assert.deepEqual(result.missingImages, [])
    assert.equal(result.counts.total, 1)
    assert.equal(result.renderCheck.problems.length, 0)

    const html = readFileSync(result.htmlPath, 'utf8')
    assert.ok(html.includes('<svg'))
    assert.ok(html.includes('data:image/png;base64,'))
    assert.ok(html.includes('示例批注'))
    assert.ok(html.includes('id="proto"'))
    const annotations = JSON.parse(readFileSync(result.annotationsPath, 'utf8'))
    assert.equal(annotations.items.length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runBuild 对非法项目目录模块给出提示但不中断导出', async () => {
  const root = makeTmp()
  try {
    const catalogDir = join(root, 'ae', 'spec', WORK.date, WORK.name, 'catalog')
    mkdirSync(catalogDir, { recursive: true })
    writeFileSync(join(catalogDir, 'bad.js'), "export default { id: 'bad', kind: 'chart', name: 'no render' }\n")
    writeSpec(root, makeSkeleton())
    const result = await runBuild({ cwd: root, date: WORK.date, name: WORK.name, scriptUrl: BUILD_URL })
    assert.ok(existsSync(result.htmlPath))
    assert.ok(result.catalogErrors.length >= 1)
    assert.ok(result.warnings.some((w) => w.includes('目录模块问题')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runBuild 在 spec.json 缺失时用空骨架并提示', async () => {
  const root = makeTmp()
  try {
    const result = await runBuild({ cwd: root, date: WORK.date, name: WORK.name, scriptUrl: BUILD_URL })
    assert.ok(existsSync(result.htmlPath))
    assert.ok(result.warnings.some((w) => w.includes('未找到')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkRender 检测未知部件与越界元素', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-r') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.width = 400
  page.height = 300
  page.elements.push({ id: 'ok', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 100, h: 40, props: {} })
  page.elements.push({ id: 'unknown', kind: 'catalog', catalogId: 'no-such-comp', x: 10, y: 10, w: 50, h: 20, props: {} })
  page.elements.push({ id: 'oob', kind: 'catalog', catalogId: 'comp-kpi', x: 380, y: 10, w: 100, h: 40, props: {} })
  const report = checkRender(spec, catalog.entries)
  assert.equal(report.pages, 1)
  assert.equal(report.elements, 3)
  assert.equal(report.problems.length, 2)
  assert.deepEqual(report.problems.map((p) => p.kind).sort(), ['out-of-bounds', 'unknown-catalog'])
})

test('checkRender 用与画布一致的深/浅主题（按 bg 预设判定）', () => {
  const seen = []
  const catalog = new Map([['probe', {
    id: 'probe',
    render(props, ctx) {
      seen.push(ctx.theme)
      return '<b>ok</b>'
    },
  }]])
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.bg = 'blue'
  page.theme = 'light'
  page.elements.push({ id: 'e1', kind: 'catalog', catalogId: 'probe', x: 0, y: 0, w: 20, h: 20, props: {} })
  const report = checkRender(spec, catalog)
  assert.equal(report.problems.length, 0)
  assert.deepEqual(seen, ['dark'], 'bg=blue 时自检必须按深色渲染，否则与实际导出一致性失真')
})

test('checkRender 对全部内置部件零问题（绘制后验收的自检基线）', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-r2') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.width = 8000
  page.height = 8000
  let index = 0
  for (const entry of catalog.entries.values()) {
    const el = makeCatalogElement(entry, { id: 'e' + index, x: 0, y: 0, w: entry.size.w, h: entry.size.h })
    page.elements.push(el)
    index += 1
  }
  const report = checkRender(spec, catalog.entries)
  assert.equal(report.problems.length, 0)
  assert.equal(report.elements, catalog.entries.size)
})

test('renderStaticHtml 文档 Markdown 图片渲染真实图片，缺失时保留原地址', () => {
  const spec = makeSkeleton()
  spec.sections[0].markdown = '# 架构\n\n![架构图](data:image/png;base64,AAAA)\n\n![待补图](assets/missing.png)'
  const html = renderStaticHtml(spec)
  assert.ok(html.includes('<img class="md-img" src="data:image/png;base64,AAAA" alt="架构图">'))
  assert.ok(html.includes('<img class="md-img" src="assets/missing.png" alt="待补图">'))
})

test('renderStaticHtml 导出页提供「原型 / 文档」视图切换，二者不同时堆叠', () => {
  const spec = makeSkeleton()
  const html = renderStaticHtml(spec)
  assert.ok(html.includes('data-view-btn="proto"') && html.includes('data-view-btn="doc"'))
  assert.ok(html.includes('class="layout has-viewbar" data-view="proto"'))
  assert.ok(html.includes('<div class="view view-proto">'))
  assert.ok(html.includes('<div class="view view-doc">'))
  assert.ok(html.includes('.layout[data-view="proto"] .view-doc{display:none}'))
  assert.ok(html.includes('.layout[data-view="doc"] .view-proto{display:none}'))
  assert.ok(html.includes('data-view-link="doc"'))
  assert.ok(!html.includes('data-goto-page=')) // 原型页签只在顶部出现，左侧目录不重复
  assert.ok(!html.includes('ol-proto'))
  assert.ok(html.includes('class="anno-visible"')) // 批注清单按当前页面过滤
  assert.ok(html.includes('max-height:none;flex:1 1 auto')) // 中间画布占满可用高度
  assert.ok(PROTOTYPE_RUNTIME.includes('filterAnnotations'))
  assert.ok(PROTOTYPE_RUNTIME.includes('s=Math.min(s,2)') && !PROTOTYPE_RUNTIME.includes('Math.min(s,1)'))
})

test('renderStaticHtml 仅文档时无视图切换，默认文档视图', () => {
  const spec = makeSkeleton()
  spec.prototype.pages = []
  spec.prototype.startPageId = null
  const html = renderStaticHtml(spec)
  assert.ok(!html.includes('<div class="viewbar"'))
  assert.ok(!html.includes('class="layout has-viewbar"'))
  assert.ok(html.includes('class="layout" data-view="doc"'))
  assert.ok(html.includes('<div class="view view-doc">'))
})

test('PROTOTYPE_RUNTIME 视图切换脚本为合法可编译 JS', () => {
  assert.doesNotThrow(() => new Function(PROTOTYPE_RUNTIME))
  assert.ok(PROTOTYPE_RUNTIME.includes("setView(vb.getAttribute('data-view-btn'))"))
  assert.ok(PROTOTYPE_RUNTIME.includes('applyHash'))
})

test('renderStaticHtml 文档 Markdown 图片可用 resolveSrc 解析相对路径', () => {
  const spec = makeSkeleton()
  spec.sections[0].markdown = '![图](ae/spec/assets/a.png)'
  const html = renderStaticHtml(spec, { resolveSrc: (src) => '/resolved/' + src })
  assert.ok(html.includes('src="/resolved/ae/spec/assets/a.png"'))
})

test('checkRender 标记悬空跳转链接（dangling-link）', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-dl') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.elements.push({ id: 'bad', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 80, h: 40, props: {}, link: { type: 'page', pageId: 'missing' } })
  page.elements.push({ id: 'ok', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 60, w: 80, h: 40, props: {}, link: { type: 'back' } })
  const report = checkRender(spec, catalog.entries)
  const dangling = report.problems.filter((problem) => problem.kind === 'dangling-link')
  assert.equal(dangling.length, 1)
  assert.equal(dangling[0].elementId, 'bad')
})

test('热区交互：导出可点击热区，自检拦截越界与悬空目标', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-dir-hs') })
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  const el = { id: 'hs-el', kind: 'catalog', catalogId: 'comp-button', x: 0, y: 0, w: 120, h: 80, props: {} }
  page.elements.push(el)
  el.hotspots = [
    { id: 'hs-ok', label: '首页', x: 4, y: 4, w: 60, h: 30, link: { type: 'page', pageId: page.id } },
    { id: 'hs-bad', label: '问答', x: 4, y: 999, w: 60, h: 30, link: { type: 'page', pageId: 'missing' } },
  ]
  const html = renderStaticHtml(spec, { catalog: catalog.entries })
  assert.match(html, /class="hotspot"[^>]*data-link="page:/)
  const report = checkRender(spec, catalog.entries)
  assert.ok(report.problems.some((p) => p.kind === 'hotspot-out-of-bounds'))
  assert.ok(report.problems.some((p) => p.kind === 'hotspot-dangling-link'))
})

test('renderStaticHtml 批注卡片可点击跳转到锚点并高亮', () => {
  const spec = makeSkeleton()
  spec.annotations = [{ id: 'a1', scope: 'document', targetId: spec.sections[0].id, pageId: '', category: 'issue', severity: 'major', status: 'open', text: '批注' }]
  const html = renderStaticHtml(spec)
  assert.match(html, /data-anno-jump="[^"]+"/)
  assert.match(html, /data-anno-scope="document"/)
  assert.match(html, /\.el\.anno-hl\{/)
  assert.match(PROTOTYPE_RUNTIME, /function jumpTo\(id\)/)
  assert.match(PROTOTYPE_RUNTIME, /data-anno-jump/)
})

test('mimeForFile 覆盖 avif 与大小写扩展名', () => {
  assert.equal(mimeForFile('a.avif'), 'image/avif')
  assert.equal(mimeForFile('LOGO.PNG'), 'image/png')
  assert.equal(mimeForFile('notes.txt'), 'application/octet-stream')
})

test('parseSpecJson 容忍 UTF-8 BOM', () => {
  assert.equal(parseSpecJson('\uFEFF{"a":1}').a, 1)
  assert.equal(parseSpecJson('{"a":1}').a, 1)
  assert.throws(() => parseSpecJson('{ not json'))
})

test('runBuild 容忍带 BOM 的 spec.json', async () => {
  const root = makeTmp()
  try {
    const dir = join(root, 'ae', 'spec', WORK.date, WORK.name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'spec.json'), '\uFEFF' + JSON.stringify(makeSkeleton()))
    const result = await runBuild({ cwd: root, date: WORK.date, name: WORK.name, scriptUrl: BUILD_URL })
    assert.ok(existsSync(result.htmlPath))
    assert.equal(result.renderCheck.problems.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('全部目录部件对 null 数组元素具备健壮性', async () => {
  const catalog = await loadCatalog({ projectDir: join(tmpdir(), 'no-such-catalog-null') })
  function nully(value) {
    if (Array.isArray(value)) return value.map(() => null)
    if (value && typeof value === 'object') {
      const out = {}
      for (const key of Object.keys(value)) out[key] = nully(value[key])
      return out
    }
    return value
  }
  for (const entry of catalog.entries.values()) {
    const props = nully(JSON.parse(JSON.stringify(entry.defaultProps || {})))
    let out
    assert.doesNotThrow(
      () => { out = entry.render(props, { width: 440, height: 300, theme: 'light' }) },
      `${entry.id} 遇到 null 数组元素时渲染崩溃`,
    )
    assert.ok(String(out).trim().length > 0, `${entry.id} 渲染结果为空`)
  }
})
