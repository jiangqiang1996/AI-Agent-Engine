import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  buildAnnotations,
  checkConsistency,
  checkRender,
  collectImageSources,
  collectTargets,
  defaultImage,
  defaultPage,
  fileToDataUrl,
  findPage,
  inlineSpecImages,
  isDataUrl,
  makeCatalogElement,
  mimeForFile,
  normalizeLink,
  prototypePages,
  renderCatalogElement,
  renderElementInner,
  resolveAnnotation,
  sectionPageIds,
} from '../assets/editor-template/lib/model.mjs'
import { jsonForScript, renderPageMarkup, renderStaticHtml, STATIC_STYLE } from '../assets/editor-template/lib/static.mjs'
import { LINK_TRANSITIONS } from '../assets/editor-template/src/constants.js'
import { buildDesignSvg, svgDataUrl } from '../assets/editor-template/src/export-image.js'

const SIMPLE_CATALOG = new Map([[
  'comp-x',
  { id: 'comp-x', render: (props) => `<div>${props.text || 'x'}</div>` },
]])

test('checkRender：隐藏元素完全跳过（不报未知部件 / 越界 / 重叠）', () => {
  const spec = {
    prototype: {
      pages: [{
        id: 'p1',
        name: '页',
        width: 200,
        height: 120,
        elements: [
          { id: 'ok', kind: 'catalog', catalogId: 'comp-x', x: 0, y: 0, w: 80, h: 30, props: {} },
          { id: 'hidden-unknown', kind: 'catalog', catalogId: 'no-such', x: 0, y: 0, w: 80, h: 30, hidden: true },
          { id: 'hidden-oob', kind: 'catalog', catalogId: 'comp-x', x: 999, y: 999, w: 80, h: 30, hidden: true, props: {} },
        ],
      }],
    },
  }
  const report = checkRender(spec, SIMPLE_CATALOG)
  assert.deepEqual(report.problems, [])
  assert.equal(report.elements, 1, '只统计可见元素')
})

test('隐藏元素仍是批注锚点：作用域按锚点派生', () => {
  const spec = {
    sections: [],
    prototype: { pages: [{ id: 'p1', name: '页', elements: [{ id: 'hidden-1', kind: 'catalog', catalogId: 'comp-x', hidden: true }] }] },
    annotations: [{ id: 'a1', targetId: 'hidden-1', text: '隐藏元素批注' }],
  }
  const targets = collectTargets(spec)
  assert.equal(targets.get('hidden-1').kind, 'element')
  assert.equal(resolveAnnotation(spec.annotations[0], targets).scope, 'prototype')
  assert.equal(buildAnnotations(spec).counts.total, 1)
})

test('图片素材：绝对路径 / 越界 / 缺失都记为 missing，data URL 原样保留', () => {
  const root = mkdtempSync(join(tmpdir(), 'aespec-model-edge-'))
  try {
    const assets = join(root, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'a.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
    const spec = {
      prototype: {
        pages: [{
          id: 'p1',
          elements: [
            defaultImage({ id: 'ok', src: 'assets/a.png' }),
            defaultImage({ id: 'abs', src: join(root, 'assets', 'a.png') }),
            defaultImage({ id: 'up', src: '../secret.png' }),
            defaultImage({ id: 'data', src: 'data:image/png;base64,AAAA' }),
            defaultImage({ id: 'missing', src: 'assets/none.png' }),
            { ...defaultImage({ id: 'hidden', src: 'assets/hidden-missing.png' }), hidden: true },
          ],
        }],
      },
      sections: [{ id: 's', markdown: '![x](../../outside.png)' }],
    }
    assert.deepEqual(collectImageSources(spec).sort(), ['../../outside.png', '../secret.png', 'assets/a.png', 'assets/none.png', join(root, 'assets', 'a.png')].sort())

    const result = inlineSpecImages(spec, root)
    assert.equal(result.inlined, 1)
    assert.equal(result.spec.prototype.pages[0].elements[0].src.startsWith('data:image/png;base64,'), true)
    assert.equal(result.spec.prototype.pages[0].elements[3].src, 'data:image/png;base64,AAAA')
    assert.ok(result.missing.includes('../secret.png'))
    assert.ok(result.missing.includes('assets/none.png'))
    assert.ok(result.missing.includes(join(root, 'assets', 'a.png')), '绝对路径即使存在也必须拒绝')
    assert.ok(!result.missing.includes('assets/hidden-missing.png'), '隐藏元素不导出，缺图也不该报')
    assert.equal(isDataUrl('data:image/png;base64,AA'), true)
    assert.equal(isDataUrl('assets/a.png'), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('图片 mime 与 data URL：常见扩展名映射，未知类型兜底', () => {
  assert.equal(mimeForFile('a.png'), 'image/png')
  assert.equal(mimeForFile('a.JPG'), 'image/jpeg')
  assert.equal(mimeForFile('a.svg'), 'image/svg+xml')
  assert.equal(mimeForFile('a.webp'), 'image/webp')
  assert.equal(mimeForFile('a.bin'), 'application/octet-stream')

  const root = mkdtempSync(join(tmpdir(), 'aespec-mime-'))
  try {
    writeFileSync(join(root, 'a.svg'), '<svg/>')
    writeFileSync(join(root, 'a.bin'), 'abc')
    assert.equal(fileToDataUrl(join(root, 'a.svg')), `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`)
    assert.match(fileToDataUrl(join(root, 'a.bin')), /^data:application\/octet-stream;base64,/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('目录元素渲染：未知 / 抛错 / interactive 分支都有可见结果', () => {
  const unknown = renderCatalogElement({ catalogId: 'nope', props: {} }, {}, SIMPLE_CATALOG)
  assert.match(unknown, /未知目录部件/)

  const broken = new Map([['bad', { id: 'bad', render: () => { throw new Error('boom') } }]])
  assert.match(renderCatalogElement({ catalogId: 'bad', props: {} }, {}, broken), /部件渲染失败/)

  const dual = new Map([['dual', {
    id: 'dual',
    render: () => '<span class="mock">mock</span>',
    interactive: () => '<input class="native">',
  }]])
  assert.match(renderCatalogElement({ catalogId: 'dual', props: {} }, {}, dual), /mock/)
  assert.match(renderCatalogElement({ catalogId: 'dual', props: {} }, {}, dual, { interactive: true }), /native/)

  assert.equal(renderElementInner({ kind: 'unknown' }, {}, SIMPLE_CATALOG), '')
  assert.match(renderElementInner({ kind: 'image', src: 'data:image/png;base64,AA', alt: 'A' }, {}, SIMPLE_CATALOG), /<img src="data:image\/png;base64,AA"/)
})

test('页面与元素默认值：自定义尺寸 / 底色 / 主题，畸形输入安全兜底', () => {
  const page = defaultPage({ id: 'p', name: '自定义', width: 800, height: 600, bg: '  #000000  ', theme: 'dark', present: 'drawer-left' })
  assert.deepEqual([page.width, page.height, page.bg, page.theme, page.present], [800, 600, '#000000', 'dark', 'drawer-left'])
  assert.equal(defaultPage({ bg: '   ' }).bg, 'light', '空白底色回退主题')
  assert.equal(defaultPage({ present: 'nope' }).present, 'page')

  const bare = makeCatalogElement({ id: 'comp-bare' })
  assert.equal(bare.catalogId, 'comp-bare')
  assert.deepEqual([bare.w, bare.h], [200, 60])
  assert.deepEqual(bare.props, {})
  assert.equal(normalizeLink({ type: 'page', pageId: 'p', transition: 'dissolve' }).transition, 'dissolve')
  assert.equal(normalizeLink({ type: 'page', pageId: 'p', transition: '' }).transition, undefined)

  assert.deepEqual(prototypePages(null), [])
  assert.deepEqual(prototypePages({ prototype: { pages: 'x' } }), [])
  assert.equal(findPage({ prototype: { pages: [{ id: 'a' }] } }, 'a').id, 'a')
})

test('一致性：批注缺 id / id 重复 / 枚举非法都会阻断', () => {
  const spec = {
    sections: [{ id: 's1', title: '章节', markdown: '' }],
    prototype: { startPageId: 'p1', pages: [{ id: 'p1', name: '页', width: 200, height: 120, elements: [] }] },
    annotations: [
      { id: 'a1', targetId: 's1', category: 'bug', severity: 'minor', status: 'open', text: '分类非法' },
      { id: 'a1', targetId: 'p1', category: 'issue', severity: 'fatal', status: 'done', text: '重复 id + 枚举非法' },
      { targetId: 'p1', text: '缺少 id' },
      { id: 'a4', targetId: 'p1', text: '回复类型错误', replies: 'x' },
    ],
  }
  const problems = checkConsistency(spec).problems.filter((problem) => problem.kind === 'invalid-annotation')
  const details = problems.map((problem) => problem.detail).join('\n')
  assert.match(details, /category 非法：bug/)
  assert.match(details, /批注 id 重复：a1/)
  assert.match(details, /severity 非法：fatal/)
  assert.match(details, /status 非法：done/)
  assert.match(details, /缺少 id/)
  assert.match(details, /replies 必须是数组/)
})

test('渲染自检：未知元素类型与非法页面尺寸都有明确问题，不静默通过', () => {
  const spec = { prototype: { pages: [{ id: 'p1', name: '页', width: 200, height: 120, elements: [{ id: 'x', kind: 'bogus', x: 0, y: 0, w: 10, h: 10 }] }] } }
  const report = checkRender(spec, SIMPLE_CATALOG)
  assert.ok(report.problems.some((problem) => problem.kind === 'unknown-kind' && problem.elementId === 'x'))

  const badSize = checkRender({ prototype: { pages: [{ id: 'p2', name: '坏尺寸', width: 0, height: -1, elements: [] }] } }, SIMPLE_CATALOG)
  assert.ok(badSize.problems.some((problem) => problem.kind === 'invalid-page-size' && problem.pageId === 'p2'))
})

test('畸形条目：检查报问题而不是崩溃，静态渲染跳过坏页面', () => {
  const spec = {
    sections: [],
    prototype: {
      pages: [
        null,
        'x',
        { id: 'p1', name: '页', width: 100, height: 100, elements: [null, { id: 'e1', kind: 'catalog', catalogId: 'comp-x', x: 0, y: 0, w: 10, h: 10, props: {} }] },
      ],
    },
    annotations: [],
  }
  const render = checkRender(spec, SIMPLE_CATALOG)
  assert.ok(render.problems.some((problem) => problem.kind === 'invalid-element'))
  const consistency = checkConsistency(spec)
  assert.ok(consistency.problems.filter((problem) => problem.kind === 'missing-id').length >= 3, '坏页面 / 坏元素都要报')
  assert.doesNotThrow(() => renderStaticHtml(spec, { catalog: SIMPLE_CATALOG }))
})

test('批注视图：忽略非对象条目，缺省字段补齐且不改原数据', () => {
  const spec = {
    sections: [{ id: 's1', title: '章节' }],
    prototype: { pages: [] },
    annotations: [null, 'x', { id: 'a1', targetId: 's1', text: '说明' }],
  }
  const result = buildAnnotations(spec)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].category, 'issue')
  assert.equal(result.items[0].severity, 'minor')
  assert.equal(result.items[0].status, 'open')
  assert.deepEqual(result.items[0].replies, [])
  assert.equal(spec.annotations[2].scope, undefined)
})

test('静态页：元素 / 页面 / 批注文字全部转义，隐藏元素不导出', () => {
  const catalog = new Map([['comp-x', {
    id: 'comp-x',
    render: (props) => `<div data-prop="text">${String(props.text || '')}</div>`,
  }]])
  const page = {
    id: 'p1" onmouseover="x',
    name: '<b>页面名</b>',
    width: 300,
    height: 200,
    bg: 'light',
    present: 'page',
    elements: [
      { id: 'e1', kind: 'catalog', catalogId: 'comp-x', x: 0, y: 0, w: 100, h: 40, props: { text: '可见' } },
      { id: 'e2', kind: 'catalog', catalogId: 'comp-x', x: 0, y: 50, w: 100, h: 40, hidden: true, props: { text: '隐藏' } },
    ],
  }
  const html = renderPageMarkup(page, new Map([['e1', [{ severity: 'major', text: '<script>bad</script>' }]]]), catalog, [{ id: page.id, name: page.name }])
  assert.ok(html.includes('data-page="p1&quot; onmouseover=&quot;x"'), '页面 id 必须转义')
  assert.ok(!html.includes('<b>页面名</b>'))
  assert.ok(html.includes('可见'))
  assert.ok(!html.includes('隐藏'))
  assert.ok(!html.includes('<script>bad</script>'), '批注文字必须转义')
})

test('静态页：内嵌 JSON 不会提前闭合脚本标签', () => {
  const json = jsonForScript({ text: '</script><script>alert(1)</script>', line: '\u2028' })
  assert.ok(json.includes('\\u003c/script>'))
  assert.ok(!json.includes('</script>'))
  assert.ok(json.includes('\\u2028'))
})

test('设计图导出：默认尺寸、非法尺寸兜底、SVG data URL 可还原', () => {
  const fallback = buildDesignSvg({ width: 0, height: -1, innerHtml: '<p>x</p>' })
  assert.match(fallback, /width="1440" height="900"/)
  assert.match(fallback, /viewBox="0 0 1440 900"/)
  assert.match(fallback, /<foreignObject x="0" y="0" width="1440" height="900">/)
  assert.match(fallback, /xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/)

  const custom = buildDesignSvg({ width: 390.4, height: 844.6, background: '#123456', innerHtml: '<div>原型</div>' })
  assert.match(custom, /width="390" height="845"/)
  assert.match(custom, /background:#123456/)

  const url = svgDataUrl(custom)
  assert.match(url, /^data:image\/svg\+xml;charset=utf-8,/)
  assert.equal(decodeURIComponent(url.split(',')[1]), custom, 'data URL 应可无损还原')
})

test('导出样式覆盖全部登记过的转场动画', () => {
  for (const key of Object.keys(LINK_TRANSITIONS)) {
    if (!key) continue
    assert.ok(STATIC_STYLE.includes(`.proto-page.proto-enter-${key}{`), `缺少 .proto-enter-${key} 样式`)
    assert.ok(STATIC_STYLE.includes(`@keyframes proto-enter-${key}{`), `缺少 proto-enter-${key} 关键帧`)
  }
})

test('完整只读页：多页面 + 文档 + 批注 + 隐藏元素 + 转场的组合产物', () => {
  const catalog = new Map([['comp-x', { id: 'comp-x', render: (props) => `<div>${props.text || 'x'}</div>` }]])
  const spec = {
    meta: { title: '组合 <产物>', version: '1.0.0', updatedAt: '2026-01-01T00:00:00.000Z' },
    sections: [{ id: 's1', title: '章节 <一>', pageIds: ['home'], markdown: '## 正文\n\n包含 <script>alert(1)</script> 的文本。' }],
    prototype: {
      startPageId: 'home',
      pages: [
        {
          id: 'home', name: '首页 <b>', width: 400, height: 300, bg: 'light', present: 'page',
          elements: [
            { id: 'go', kind: 'catalog', catalogId: 'comp-x', x: 10, y: 10, w: 80, h: 30, props: { text: '去详情' }, link: { type: 'page', pageId: 'detail', transition: 'slide-up' } },
            { id: 'gone', kind: 'catalog', catalogId: 'comp-x', x: 10, y: 60, w: 80, h: 30, hidden: true, props: { text: '隐藏内容' } },
          ],
        },
        { id: 'detail', name: '详情', width: 400, height: 300, bg: 'dark', present: 'modal', elements: [] },
      ],
    },
    annotations: [{ id: 'a1', targetId: 'go', category: 'issue', severity: 'blocker', status: 'open', text: '批注 <script>' }],
  }
  const html = renderStaticHtml(spec, { catalog })
  assert.ok(html.includes('组合 &lt;产物&gt;'))
  assert.ok(html.includes('章节 &lt;一&gt;'))
  assert.ok(html.includes('首页 &lt;b&gt;'))
  assert.ok(html.includes('data-transition="slide-up"'))
  assert.ok(html.includes('data-present="modal"'))
  assert.ok(!html.includes('隐藏内容'))
  assert.ok(html.includes('批注 &lt;script&gt;'))
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), '正文里的原始 HTML 只作为文本')
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.equal(/https?:\/\//.test(html.replace(/xmlns(:\w+)?="https?:\/\/[^"]*"/g, '')), false)
})

test('sectionPageIds 只保留非空字符串（去空白、去重）', () => {
  assert.deepEqual(sectionPageIds({ pageIds: ['a', '', null, 0, 'b'] }), ['a', 'b'])
  assert.deepEqual(sectionPageIds({ pageIds: [' a ', 'a', 'b'] }), ['a', 'b'])
  assert.deepEqual(sectionPageIds({ pageIds: 'a' }), [])
})
