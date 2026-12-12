import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  PAGE_BACKGROUNDS,
  PAGE_PRESETS,
  buildAnnotations,
  checkConsistency,
  collectImageSources,
  collectTargets,
  defaultImage,
  defaultPage,
  elementLinkValue,
  findPage,
  inlineSpecImages,
  isDataUrl,
  makeCatalogElement,
  makeSkeleton,
  normalizeLink,
  pageBackground,
  pageTheme,
  prototypePages,
  resolveAnnotation,
  sectionPageIds,
} from '../assets/editor-template/lib/model.mjs'
import {
  docFileName,
  joinSpecDocs,
  readWorkspaceSpec,
  sectionDocFile,
  splitSpecDocs,
  writeWorkspaceSpec,
} from '../assets/editor-template/lib/docs.mjs'
import {
  isInside,
  normalizeWorkspaceDate,
  normalizeWorkspaceName,
  skillSlugOf,
  todayStamp,
  workspaceDirs,
} from '../assets/editor-template/lib/paths.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'case' }

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'aespec-model-'))
}

test('页面底色：语义 token 与任意 hex 都能判定深浅', () => {
  assert.equal(pageTheme({ bg: 'blue' }), 'dark')
  assert.equal(pageTheme({ bg: 'light' }), 'light')
  assert.equal(pageTheme({ bg: '#0b1e33' }), 'dark')
  assert.equal(pageTheme({ bg: '#ffffff' }), 'light')
  assert.equal(pageTheme({ bg: 'linear-gradient(#000,#111)', theme: 'dark' }), 'dark')
  assert.equal(pageBackground({ bg: 'blue' }), PAGE_BACKGROUNDS.blue.bg)
  assert.equal(pageBackground({ bg: '#123456' }), '#123456')
  assert.equal(pageBackground({ theme: 'dark' }), PAGE_BACKGROUNDS.dark.bg)
})

test('页面预设与呈现方式', () => {
  for (const key of ['desktop', 'screen', 'tablet', 'mobile', 'android']) {
    assert.ok(PAGE_PRESETS[key] && PAGE_PRESETS[key].width > 0)
  }
  const page = defaultPage({ preset: 'mobile', name: '登录', present: 'modal', theme: 'dark' })
  assert.deepEqual([page.width, page.height], [PAGE_PRESETS.mobile.width, PAGE_PRESETS.mobile.height])
  assert.equal(page.present, 'modal')
  assert.equal(defaultPage({ present: 'bogus' }).present, 'page')
})

test('元素：catalog 元素只认 catalogId，不再冗余 type 字段', () => {
  const def = { id: 'comp-x', size: { w: 120, h: 40 }, defaultProps: { text: 'x' } }
  const linked = makeCatalogElement(def, { link: { type: 'page', pageId: 'p2' } })
  assert.deepEqual(linked.link, { type: 'page', pageId: 'p2' })
  assert.equal('type' in linked, false)
  assert.equal(linked.props.text, 'x')
  assert.equal(makeCatalogElement(def, { link: { type: 'page' } }).link, undefined)

  const image = defaultImage({ src: 'assets/a.png', link: { type: 'back' } })
  assert.deepEqual(image.link, { type: 'back' })
  assert.deepEqual(normalizeLink({ type: 'close' }), { type: 'close' })
  assert.equal(elementLinkValue({ link: { type: 'close' } }), 'close')
})

test('prototypePages / findPage', () => {
  const spec = makeSkeleton()
  spec.prototype.pages.push(defaultPage({ id: 'page-2', name: '二' }))
  assert.equal(prototypePages(spec).length, 2)
  assert.equal(findPage(spec, 'page-2').name, '二')
  assert.equal(findPage(spec, 'missing'), null)
})

test('批注：单一 targetId 派生作用域、所属页面与锚点标签', () => {
  const spec = makeSkeleton()
  const section = spec.sections[0]
  const page = spec.prototype.pages[0]
  page.elements.push({ id: 'el-1', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 10, h: 10, props: {} })
  spec.annotations = [
    { id: 'a1', targetId: 'el-1', category: 'issue', severity: 'blocker', status: 'open', text: '元素' },
    { id: 'a2', targetId: section.id, category: 'todo', severity: 'minor', status: 'open', text: '章节' },
    { id: 'a3', targetId: page.id, category: 'todo', severity: 'minor', status: 'open', text: '页面' },
    { id: 'a4', targetId: 'ghost', category: 'todo', severity: 'minor', status: 'open', text: '失效' },
  ]
  const targets = collectTargets(spec)
  assert.deepEqual(targets.get(section.id), { id: section.id, kind: 'section', label: section.title })
  assert.equal(targets.get('el-1').kind, 'element')

  const el = resolveAnnotation(spec.annotations[0], targets)
  assert.equal(el.scope, 'prototype')
  assert.equal(el.pageId, page.id)
  assert.equal(el.targetLabel, 'comp-kpi')

  const doc = resolveAnnotation(spec.annotations[1], targets)
  assert.equal(doc.scope, 'document')
  assert.equal(doc.pageId, '')

  const result = buildAnnotations(spec)
  assert.equal(result.items.length, 4)
  assert.equal(result.counts.total, 4)
  assert.deepEqual(result.counts.byScope, { prototype: 3, document: 1 })
})

test('批注视图：未知锚点与各类计数都派生正确，原始批注不被改写', () => {
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.elements.push(
    { id: 'el-1', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 10, h: 10, props: {} },
    { id: 'img-1', kind: 'image', x: 20, y: 0, w: 10, h: 10, src: 'assets/a.png', alt: 'Logo' },
  )
  spec.annotations = [
    { id: 'a1', targetId: 'el-1', category: 'issue', severity: 'blocker', status: 'open', text: '一' },
    { id: 'a2', targetId: 'img-1', category: 'suggestion', severity: 'major', status: 'resolved', text: '二' },
    { id: 'a3', targetId: spec.sections[0].id, category: 'todo', severity: 'major', status: 'open', text: '三' },
  ]
  const ghost = resolveAnnotation({ id: 'g', targetId: 'ghost' }, collectTargets(spec))
  assert.equal(ghost.scope, 'prototype')
  assert.equal(ghost.pageId, '')
  assert.equal(ghost.targetKind, 'unknown')
  assert.equal(resolveAnnotation({ id: 'i', targetId: 'img-1' }, collectTargets(spec)).targetLabel, '图片 · Logo')

  const { counts, items } = buildAnnotations(spec)
  assert.deepEqual(counts.byScope, { prototype: 2, document: 1 })
  assert.deepEqual(counts.bySeverity, { blocker: 1, major: 2 })
  assert.deepEqual(counts.byCategory, { issue: 1, suggestion: 1, todo: 1 })
  assert.deepEqual(counts.byStatus, { open: 2, resolved: 1 })
  assert.equal(items[0].category, 'issue')
  assert.equal(spec.annotations[0].scope, undefined, '派生字段不写回原数据')
})

test('元素构造：显式尺寸 / 属性覆盖并深拷贝，热区互不共享引用', () => {
  const def = { id: 'comp-x', size: { w: 120, h: 40 }, defaultProps: { text: 'x', config: { grid: true } } }
  const hotspots = [{ id: 'hs', x: 0, y: 0, w: 10, h: 10 }]
  const element = makeCatalogElement(def, { x: 5, y: 6, w: 70, h: 8, props: { text: 'y' }, hotspots })
  assert.deepEqual([element.x, element.y, element.w, element.h], [5, 6, 70, 8])
  assert.deepEqual(element.props, { text: 'y', config: { grid: true } })
  element.props.config.grid = false
  assert.equal(def.defaultProps.config.grid, true, 'props 是深拷贝')
  element.hotspots[0].x = 99
  assert.equal(hotspots[0].x, 0, 'hotspots 是深拷贝')

  assert.equal(normalizeLink({ type: 'page', pageId: '' }), null)
  assert.equal(normalizeLink({ type: 'bogus' }), null)
  assert.equal(normalizeLink(null), null)
  const image = defaultImage({})
  assert.deepEqual([image.w, image.h, image.fit, image.style.radius], [260, 180, 'cover', 8])
})

test('一致性：坏引用 / 重复 id / 缺失锚点都是阻断项，页面缺规则是提醒', () => {
  const spec = makeSkeleton()
  const page = defaultPage({ id: 'p1', name: '列表' })
  page.elements.push({ id: 'r1', kind: 'catalog', catalogId: 'comp-rule', x: 0, y: 0, w: 10, h: 10, props: {} })
  const loose = defaultPage({ id: 'p2', name: '散页' })
  spec.sections = [
    { id: 's1', title: '用户管理', pageIds: ['p1'], markdown: '内容' },
    { id: 's2', title: '概念说明', markdown: '概念' },
  ]
  spec.prototype = { startPageId: 'p1', pages: [page, loose] }
  spec.annotations = []

  let report = checkConsistency(spec)
  assert.deepEqual(report.problems.map((p) => p.kind), ['page-without-rule'])
  assert.equal(report.summary.linkedPages, 1)

  spec.sections[0].pageIds = ['missing']
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'missing-page'))

  spec.sections[0].pageIds = ['p1']
  spec.annotations = [{ id: 'a1', targetId: 'ghost', category: 'confirm', severity: 'major', status: 'open', text: 'x' }]
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'missing-annotation-target'))

  spec.annotations = []
  spec.prototype.pages.push(defaultPage({ id: 'p1', name: '重复' }))
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'duplicate-id' && p.id === 'p1'))

  // 章节与页面撞名同样要报：批注锚点是全局 id 空间
  spec.prototype.pages.pop()
  spec.sections.push({ id: 'p1', title: '与页面撞名', markdown: '' })
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'duplicate-id' && p.id === 'p1' && /章节 \/ 页面/.test(p.detail)))

  spec.sections.pop()
  spec.sections.push({ id: 's1', title: '重复章节', markdown: '' })
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'duplicate-id' && p.id === 's1'))

  spec.sections.pop()
  spec.prototype.startPageId = 'ghost'
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'missing-start-page' && p.pageId === 'ghost'))

  spec.prototype.startPageId = 'p1'
  spec.sections = [
    { id: 's1', title: '甲', file: 'docs/shared.md', markdown: '' },
    { id: 's2', title: '乙', file: 'docs/shared.md', markdown: '' },
  ]
  report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'duplicate-section-file'))
})

test('页面名重复只提醒，不阻断（id 仍是唯一身份）', () => {
  const spec = makeSkeleton()
  spec.prototype.pages.push(defaultPage({ id: 'p2', name: spec.prototype.pages[0].name }))
  const report = checkConsistency(spec)
  assert.ok(report.problems.some((p) => p.kind === 'duplicate-page-name'))
})

test('互补原则：已关联原型的章节重复描述视觉细节会被提示', () => {
  const spec = makeSkeleton()
  const page = defaultPage({ id: 'p1', name: '列表页' })
  spec.prototype = { startPageId: 'p1', pages: [page] }
  spec.sections = [
    { id: 's-visual', title: '列表布局', pageIds: ['p1'], markdown: '按钮放在页面右上角，宽度 120px，主色 #3b6ef5。' },
    { id: 's-rule', title: '业务规则', pageIds: ['p1'], markdown: '删除后保留 30 天可恢复。' },
    { id: 's-alone', title: '术语', markdown: 'SKU 指最小库存单位，宽度 120px 只是示例。' },
  ]
  const overlaps = checkConsistency(spec).problems.filter((p) => p.kind === 'doc-visual-overlap')
  assert.equal(overlaps.length, 1)
  assert.equal(overlaps[0].sectionId, 's-visual')
})

test('文档存储：一章一份 Markdown，spec.json 只存目录，file 两侧都保留', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    const spec = makeSkeleton()
    spec.sections = [
      { id: 'sec-a', title: '概述', pageIds: [spec.prototype.pages[0].id], markdown: '# 概述\n\n目标。' },
      { id: 'sec-b', title: '流程', file: 'docs/custom.md', markdown: '## 流程\n\n1. 第一步' },
    ]
    writeWorkspaceSpec(ws, spec)
    const manifest = JSON.parse(readFileSync(ws.specPath, 'utf8'))
    assert.equal(manifest.sections[0].file, 'docs/sec-a.md')
    assert.equal(manifest.sections[1].file, 'docs/custom.md')
    assert.equal('markdown' in manifest.sections[0], false)
    assert.equal(readFileSync(join(ws.dir, 'docs', 'sec-a.md'), 'utf8'), '# 概述\n\n目标。')

    const loaded = readWorkspaceSpec(ws, makeSkeleton)
    assert.deepEqual(loaded.warnings, [])
    assert.equal(loaded.spec.sections[0].markdown, '# 概述\n\n目标。')
    assert.equal(loaded.spec.sections[1].file, 'docs/custom.md')

    // 再保存不会把自定义 file 冲掉，也不会把正文丢掉
    writeWorkspaceSpec(ws, loaded.spec)
    const again = readWorkspaceSpec(ws, makeSkeleton)
    assert.equal(again.spec.sections[1].file, 'docs/custom.md')
    assert.equal(again.spec.sections[1].markdown, '## 流程\n\n1. 第一步')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('文档存储：只清理上一次被引用、本次不再引用的文件，不误删用户手写文档', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    const spec = makeSkeleton()
    spec.sections = [
      { id: 'keep', title: '保留', markdown: 'A' },
      { id: 'drop', title: '删除', markdown: 'B' },
    ]
    writeWorkspaceSpec(ws, spec)
    mkdirSync(ws.docsDir, { recursive: true })
    writeFileSync(join(ws.docsDir, 'notes.md'), '用户手写')

    writeWorkspaceSpec(ws, { ...spec, sections: [spec.sections[0]] })
    assert.equal(existsSync(join(ws.docsDir, 'keep.md')), true)
    assert.equal(existsSync(join(ws.docsDir, 'drop.md')), false, '被移除的章节文档应清理')
    assert.equal(existsSync(join(ws.docsDir, 'notes.md')), true, '未登记的手写文档不能被误删')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('文档文件名安全化与显式 file', () => {
  assert.equal(docFileName('sec-1'), 'sec-1.md')
  assert.equal(docFileName('a/b c'), 'a-b-c.md')
  assert.equal(docFileName('章节'), 'section.md')
  assert.equal(sectionDocFile({ id: 'x', file: 'docs/custom.md' }), 'docs/custom.md')
  assert.equal(sectionDocFile({ id: 'a/b c' }), 'docs/a-b-c.md')
})

test('split / join 往返：markdown 与 file 都保持稳定', () => {
  const spec = {
    sections: [
      { id: 'a', title: 'A', markdown: 'mA' },
      { id: 'a', title: 'A2', markdown: 'mA2' },
    ],
  }
  const { manifest, docs } = splitSpecDocs(spec)
  assert.equal(manifest.sections[0].file, 'docs/a.md')
  assert.equal(manifest.sections[1].file, 'docs/a-2.md')
  assert.deepEqual(docs.map((doc) => doc.markdown), ['mA', 'mA2'])
  const joined = joinSpecDocs(manifest, docs)
  assert.equal(joined.sections[1].file, 'docs/a-2.md')
  assert.equal(joined.sections[1].markdown, 'mA2')
})

test('图片源：去重、忽略 data URL，并限制在工作区内', () => {
  const root = tempRoot()
  try {
    const ws = workspaceDirs(root, WORK)
    mkdirSync(ws.assetsDir, { recursive: true })
    writeFileSync(join(ws.assetsDir, 'a.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
    const spec = makeSkeleton()
    const page = spec.prototype.pages[0]
    page.elements.push(defaultImage({ id: 'i1', src: 'assets/a.png' }))
    page.elements.push(defaultImage({ id: 'i2', src: 'assets/a.png' }))
    page.elements.push(defaultImage({ id: 'i3', src: 'data:image/png;base64,AAAA' }))
    spec.sections[0].markdown = '![图](assets/a.png)\n\n![外](https://example.com/x.png)\n\n![越界](../../secret.png)'
    assert.deepEqual(collectImageSources(spec).sort(), ['../../secret.png', 'assets/a.png', 'https://example.com/x.png'])

    const inlined = inlineSpecImages(spec, ws.dir)
    assert.equal(inlined.inlined, 3, '两个元素 + 文档正文各内联一次')
    assert.ok(inlined.missing.includes('../../secret.png'), '越界路径不得被读取')
    assert.ok(inlined.missing.includes('https://example.com/x.png'), '外部 URL 不是本地素材')
    assert.equal(inlined.spec.prototype.pages[0].elements[0].src.startsWith('data:image/png;base64,'), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('路径与工作区：slug 从技能目录推导，工作区隔日期 / 需求名', () => {
  assert.equal(skillSlugOf(join('repo', 'skills', 'ae-spec')), 'spec')
  assert.throws(() => skillSlugOf(join('repo', 'skills', 'not-a-skill')), /技能名/)
  const root = process.cwd()
  const dirs = workspaceDirs(root, { slug: 'spec', date: '2026-11-28', name: '系统管理 v1' })
  assert.equal(dirs.date, '20261128')
  assert.equal(dirs.name, '系统管理-v1')
  assert.equal(dirs.dir, join(root, 'ae', 'spec', '20261128', '系统管理-v1'))
  assert.equal(dirs.editorDir, join(dirs.dir, '.editor'))
  assert.throws(() => workspaceDirs(root, { slug: 'SPEC', date: '20260101', name: 'x' }), /slug/)
})

test('日期 / 需求名规范化', () => {
  assert.equal(normalizeWorkspaceDate('20261128'), '20261128')
  assert.throws(() => normalizeWorkspaceDate('2026-11'), /YYYYMMDD/)
  assert.equal(normalizeWorkspaceName('System Mgmt V1'), 'system-mgmt-v1')
  assert.equal(normalizeWorkspaceName(''), 'spec')
  assert.equal(normalizeWorkspaceName('../../etc/passwd'), 'etc-passwd')
  assert.equal(normalizeWorkspaceName('CON'), 'con-req')
  assert.match(todayStamp(), /^\d{8}$/)
})

test('isInside：目录自身与其子路径为真，兄弟前缀为假', () => {
  assert.equal(isInside('/a/b', '/a/b'), true)
  assert.equal(isInside('/a/b', '/a/b/c'), true)
  assert.equal(isInside('/a/b', '/a/bc'), false)
  assert.equal(isInside('/a/b', '/a'), false)
  if (process.platform === 'win32') {
    assert.equal(isInside('C:\\WS', 'c:\\ws\\a.png'), true, 'Windows 路径大小写不敏感')
    assert.equal(isInside('C:\\WS', 'C:\\WSX\\a.png'), false)
  }
})

test('isDataUrl', () => {
  assert.equal(isDataUrl('data:image/png;base64,AAAA'), true)
  assert.equal(isDataUrl('assets/a.png'), false)
})

test('sectionPageIds 过滤空值', () => {
  assert.deepEqual(sectionPageIds({ pageIds: ['p1', '', null] }), ['p1'])
  assert.deepEqual(sectionPageIds({}), [])
})
