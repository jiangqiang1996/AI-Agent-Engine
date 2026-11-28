import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  ELEMENT_KINDS,
  LINK_TYPES,
  PAGE_BACKGROUNDS,
  PAGE_PRESETS,
  assetsDir,
  checkConsistency,
  collectImageSources,
  collectTargets,
  defaultImage,
  defaultPage,
  elementLinkValue,
  findPage,
  loadCatalog,
  makeCatalogElement,
  makePrototypeSkeleton,
  makeSkeleton,
  normalizeLink,
  pageBackground,
  pageIsDark,
  pagesOfSection,
  projectCatalogDir,
  prototypePages,
  renderStaticHtml,
  resolveOwningSkillName,
  resolveSkillSlug,
  sectionPageIds,
  sectionsOfPage,
  specDir,
  distDir,
  normalizeWorkspaceDate,
  normalizeWorkspaceName,
  todayStamp,
  workspaceDirs,
} from '../scripts/spec-model.mjs'

test('页面底色：语义 token 与任意 hex 都能判定深浅', () => {
  assert.equal(pageIsDark({ bg: 'blue' }), true)
  assert.equal(pageIsDark({ bg: 'light' }), false)
  assert.equal(pageIsDark({ bg: '#0b1e33' }), true, '深色自定义底色应使用深色组件')
  assert.equal(pageIsDark({ bg: '#ffffff' }), false, '浅色自定义底色应使用浅色组件')
  assert.equal(pageIsDark({ bg: '#000' }), true)
  assert.equal(pageIsDark({ bg: 'linear-gradient(#000,#111)', theme: 'dark' }), true, '无法解析的颜色回退 theme')
  assert.equal(pageBackground({ bg: 'blue' }), PAGE_BACKGROUNDS.blue.bg)
  assert.equal(pageBackground({ bg: '#123456' }), '#123456')
  assert.equal(pageBackground({ theme: 'dark' }), PAGE_BACKGROUNDS.dark.bg)
})

test('常量：ELEMENT_KINDS / LINK_TYPES / PAGE_PRESETS', () => {
  assert.deepEqual(ELEMENT_KINDS, ['catalog', 'image'])
  assert.deepEqual(LINK_TYPES, ['page', 'back', 'close'])
  for (const key of ['desktop', 'screen', 'tablet', 'mobile', 'android']) {
    assert.ok(PAGE_PRESETS[key] && PAGE_PRESETS[key].width > 0 && PAGE_PRESETS[key].height > 0)
  }
})

test('makeCatalogElement / defaultImage 支持合法 link 并丢弃非法 link', () => {
  const def = { id: 'comp-x', size: { w: 120, h: 40 }, defaultProps: { text: 'x' } }
  const linked = makeCatalogElement(def, { link: { type: 'page', pageId: 'p2' } })
  assert.deepEqual(linked.link, { type: 'page', pageId: 'p2' })
  assert.equal(linked.type, 'catalog:comp-x')
  assert.equal(linked.props.text, 'x')
  assert.equal(makeCatalogElement(def, { link: { type: 'page' } }).link, undefined)

  const img = defaultImage({ src: 'a.png', link: { type: 'back' } })
  assert.deepEqual(img.link, { type: 'back' })
  assert.equal(img.kind, 'image')
  assert.equal(defaultImage({}).link, undefined)
  assert.deepEqual(normalizeLink({ type: 'close' }), { type: 'close' })
})

test('prototypePages / findPage 读取原型页面', () => {
  const spec = makeSkeleton()
  const extra = defaultPage({ id: 'page-2', name: '二' })
  spec.prototype.pages.push(extra)
  assert.equal(prototypePages(spec).length, 2)
  assert.equal(findPage(spec, 'page-2').name, '二')
  assert.equal(findPage(spec, 'missing'), null)
  assert.deepEqual(prototypePages({}), [])
})

test('collectTargets 覆盖章节 / 页面 / 页面元素', () => {
  const spec = makeSkeleton()
  const sec = spec.sections[0]
  const page = spec.prototype.pages[0]
  page.elements.push({ id: 'el-1', kind: 'catalog', catalogId: 'comp-kpi', x: 0, y: 0, w: 10, h: 10, props: {} })
  const targets = collectTargets(spec)
  assert.equal(targets.get(sec.id), sec.title)
  assert.equal(targets.get(page.id), '页面 · ' + page.name)
  assert.equal(targets.get('el-1'), 'comp-kpi')
})

test('collectImageSources 去重并忽略 data URL（元素 + Markdown 图片）', () => {
  const spec = makeSkeleton()
  const page = spec.prototype.pages[0]
  page.elements.push(defaultImage({ id: 'i1', src: 'assets/a.png' }))
  page.elements.push(defaultImage({ id: 'i2', src: 'assets/a.png' }))
  page.elements.push(defaultImage({ id: 'i3', src: 'data:image/png;base64,AAAA' }))
  spec.sections[0].markdown = '![图](assets/b.png)\n\n![重复](assets/a.png)\n\n![内联](data:image/png;base64,BBBB)'
  assert.deepEqual(collectImageSources(spec), ['assets/a.png', 'assets/b.png'])
})

test('技能归属与产物目录从脚本路径推导（日期 / 需求两层工作区）', () => {
  const url = pathToFileURL(join('C:', 'repo', 'skills', 'ae-spec', 'scripts', 'x.mjs')).href
  assert.equal(resolveOwningSkillName(url), 'ae-spec')
  assert.equal(resolveSkillSlug(url), 'spec')
  const root = process.cwd()
  const options = { date: '20261128', name: 'system-mgmt-v1' }
  assert.equal(specDir(root, options), join(root, 'ae', 'spec', '20261128', 'system-mgmt-v1'))
  assert.equal(assetsDir(root, options), join(root, 'ae', 'spec', '20261128', 'system-mgmt-v1', 'assets'))
  assert.equal(projectCatalogDir(root, options), join(root, 'ae', 'spec', '20261128', 'system-mgmt-v1', 'catalog'))
  assert.equal(distDir(root, options), join(root, 'ae', 'spec', '20261128', 'system-mgmt-v1', 'dist'))
})

test('工作区：日期层接受 YYYYMMDD / YYYY-MM-DD，非法日期报错；需求名保留中文', () => {
  assert.equal(normalizeWorkspaceDate('20261128'), '20261128')
  assert.equal(normalizeWorkspaceDate('2026-11-28'), '20261128')
  assert.throws(() => normalizeWorkspaceDate('2026-11'), /YYYYMMDD/)
  assert.equal(normalizeWorkspaceName('System Mgmt V1'), 'system-mgmt-v1')
  assert.equal(normalizeWorkspaceName(''), 'spec')
  assert.equal(normalizeWorkspaceName('系统管理 v1'), '系统管理-v1', '中文需求名不能被吞掉')
  assert.equal(normalizeWorkspaceName('用户管理'), '用户管理')
  assert.equal(normalizeWorkspaceName('../../etc/passwd'), 'etc-passwd', '路径分隔符必须被抹平')
  assert.equal(normalizeWorkspaceName('CON'), 'con-req', 'Windows 保留名要规避')
  assert.match(todayStamp(), /^\d{8}$/)

  const dirs = workspaceDirs(process.cwd(), { date: '20260101', name: ' req-a ' })
  assert.equal(dirs.date, '20260101')
  assert.equal(dirs.name, 'req-a')
  assert.equal(dirs.editorDir, join(dirs.dir, 'editor'))
})

test('章节 ↔ 原型页：可选绑定、反查与一致性检查', () => {
  const spec = makeSkeleton()
  spec.sections = [
    { id: 's1', title: '用户管理', pageIds: ['p1'], markdown: '内容' },
    { id: 's2', title: '概念说明', markdown: '概念' },
    { id: 's3', title: '不需要页面', pageIds: [], markdown: '说明' },
  ]
  const page = defaultPage({ id: 'p1', name: '用户管理' })
  page.elements.push({ id: 'r1', kind: 'catalog', catalogId: 'comp-rule', type: 'catalog:comp-rule', x: 0, y: 0, w: 100, h: 40, props: {} })
  const loose = defaultPage({ id: 'p2', name: '散页' })
  spec.prototype = { startPageId: 'p1', pages: [page, loose] }

  assert.deepEqual(sectionPageIds({ pageIds: ['p1', ''] }), ['p1'])
  assert.deepEqual(sectionPageIds({}), [], '没有页面就是独立需求，统一返回空数组')
  assert.deepEqual(sectionsOfPage(spec, 'p1').map((s) => s.id), ['s1'])
  assert.deepEqual(pagesOfSection(spec, 's1').map((p) => p.id), ['p1'])

  const report = checkConsistency(spec)
  const kinds = report.problems.map((p) => p.kind).sort()
  assert.deepEqual(kinds, ['page-without-rule'], '独立章节 / 独立页面都不算缺陷')
  assert.equal(report.problems.some((p) => p.kind === 'page-without-rule' && p.pageId === 'p2'), true)
  assert.equal(report.summary.linkedPages, 1)

  spec.sections[0].pageIds = ['missing']
  const broken = checkConsistency(spec)
  assert.equal(broken.problems.some((p) => p.kind === 'missing-page'), true)

  // 文档批注关联的页面不存在 → 硬错误
  spec.sections[0].pageIds = ['p1']
  spec.annotations = [{
    id: 'a1', scope: 'document', targetId: 's1', pageId: 'ghost', category: 'confirm', severity: 'major', status: 'open', text: 'x',
  }]
  const brokenPage = checkConsistency(spec)
  assert.equal(brokenPage.problems.some((p) => p.kind === 'missing-annotation-page'), true)
})

test('导出页文档章节提供「对应原型」跳转按钮', () => {
  const spec = makeSkeleton()
  spec.sections[0].pageIds = [spec.prototype.pages[0].id]
  const html = renderStaticHtml(spec)
  assert.match(html, /class="sec-pages"/)
  assert.match(html, /data-goto="[^"]+"/)
  assert.match(html, /sec-page-link/)
})

test('renderStaticHtml：Markdown 正文、文档/元素批注分组与弹层标记', async () => {
  const catalog = await loadCatalog({ projectDir: join('C:', 'none') })
  const spec = makeSkeleton()
  const sectionId = spec.sections[0].id
  spec.sections[0].markdown = '## 用户管理\n\n- 作为管理员，我希望删除用户\n\n| 字段 | 类型 |\n| --- | --- |\n| id | string |\n\n> 待确认：软删除还是物理删除？'
  const page = defaultPage({ id: 'dark', name: '大屏', theme: 'dark', preset: 'screen' })
  page.elements.push({ id: 'el-card', kind: 'catalog', catalogId: 'comp-card', x: 20, y: 20, w: 200, h: 100, props: {}, link: { type: 'page', pageId: 'dark' } })
  const overlay = defaultPage({ id: 'ov', name: '弹层', present: 'drawer-right', width: 400, height: 260 })
  spec.prototype = { startPageId: 'dark', pages: [page, overlay] }
  spec.sections[0].pageIds = ['dark']
  spec.annotations = [
    { id: 'a1', scope: 'document', targetId: sectionId, pageId: 'dark', category: 'confirm', severity: 'blocker', status: 'open', text: '文档批注', replies: [] },
    { id: 'a2', scope: 'prototype', targetId: 'el-card', category: 'suggestion', severity: 'minor', status: 'open', text: '元素批注', replies: [] },
  ]
  const html = renderStaticHtml(spec, { catalog: catalog.entries })
  assert.ok(html.includes('data-page="dark"'))
  assert.ok(html.includes('data-present="drawer-right"'))
  assert.ok(html.includes('data-link="page:dark"'))
  assert.ok(html.includes('data-w="1920"') && html.includes('data-h="1080"'))
  assert.ok(html.includes('class="proto-fit"'))
  assert.ok(html.includes('data-proto-fs-exit'))
  assert.ok(html.includes('#proto.proto-fs{'))
  assert.ok(html.includes("location.search.indexOf('preview')"))
  assert.ok(html.includes('文档批注'))
  assert.ok(html.includes('元素批注'))
  assert.ok(html.includes('pin-blocker'))
  assert.ok(html.includes('<h2>用户管理</h2>'))
  assert.ok(html.includes('<li>作为管理员，我希望删除用户</li>'))
  assert.ok(html.includes('<table>'))
  assert.ok(html.includes('<blockquote>'))
  assert.ok(html.includes('data-anno-scope="document"'))
  assert.ok(html.includes('data-anno-scope="prototype"'))
  assert.ok(html.includes('data-page-jump="dark"'), '文档批注要带页面跳转')
  assert.ok(html.includes('<svg') === false) // 未用到图表
  assert.equal(/https?:\/\//.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), false)
})

test('makePrototypeSkeleton 只含原型且为大屏', () => {
  const spec = makePrototypeSkeleton()
  assert.deepEqual(spec.sections, [])
  assert.equal(spec.prototype.pages[0].theme, 'dark')
  assert.equal(spec.prototype.startPageId, spec.prototype.pages[0].id)
  assert.equal(elementLinkValue({ link: { type: 'close' } }), 'close')
})
