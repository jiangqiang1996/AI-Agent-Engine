/**
 * 报告文本与设计图导出测试
 *
 * report.mjs 是 CLI 的唯一输出形态：数量、截断上限与结论都要稳定；
 * export-image.js 把画布 DOM 包成 SVG / PNG 同源的设计图，尺寸兜底与 data URL 往返要可逆。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { checkConclusion, formatBuildReport, formatCheckReport, formatPrototypeReport } from '../assets/editor-template/lib/report.mjs'
import { buildDesignSvg, svgDataUrl } from '../assets/editor-template/src/export-image.js'

const range = (n) => Array.from({ length: n }, (_, index) => index)

function bulkyResult() {
  return {
    workspace: { dir: 'C:/work/ae/spec/20260101/case' },
    render: {
      pages: 2,
      elements: 9,
      problems: range(35).map((i) => ({ pageId: 'p1', elementId: `e${i}`, kind: 'out-of-bounds', detail: `越界 ${i}` })),
      interactions: range(25).map((i) => ({ pageId: 'p1', elementId: `i${i}`, kind: 'control-without-target', detail: `控件 ${i}` })),
    },
    catalogErrors: range(12).map((i) => ({ layer: 'project', file: `f${i}.js`, error: `坏模块 ${i}` })),
    consistency: {
      problems: range(25).map((i) => ({ kind: 'missing-page', detail: `缺失 ${i}` })),
    },
    hardConsistency: [{ kind: 'missing-page' }, { kind: 'duplicate-id' }],
    imageProblems: range(12).map((i) => ({ src: `assets/${i}.png`, reason: '文件不存在' })),
    missingDocs: range(12).map((i) => ({ id: `s${i}`, file: `docs/${i}.md` })),
  }
}

test('检查报告：各类数量齐全，明细按上限截断', () => {
  const text = formatCheckReport(bulkyResult())
  assert.match(text, /需求规格检查/)
  assert.ok(text.includes('工作区     C:/work/ae/spec/20260101/case'))
  assert.match(text, /原型页面   2 页 \/ 9 元素/)
  assert.match(text, /目录问题   12 个/)
  assert.match(text, /渲染问题   35 个/)
  assert.match(text, /交互提醒   25 个（控件可点，但还没有跳转目标）/)
  assert.match(text, /一致性问题 25 个/)
  assert.match(text, /阻断问题   2 个/)
  assert.match(text, /图片问题   12 个/)
  assert.match(text, /缺失文档   12 个/)

  const lines = text.split('\n')
  assert.equal(lines.filter((line) => line.includes('out-of-bounds')).length, 30, '渲染问题最多列 30 条')
  assert.equal(lines.filter((line) => line.includes('control-without-target')).length, 20, '交互提醒最多列 20 条')
  assert.equal(lines.filter((line) => line.includes('[project/f')).length, 10, '目录问题最多列 10 条')
  assert.equal(lines.filter((line) => line.includes('[missing-page]')).length, 20, '一致性问题最多列 20 条')
  assert.equal(lines.filter((line) => line.includes('· assets/')).length, 10, '缺失图片最多列 10 条')
  assert.equal(lines.filter((line) => line.includes('· docs/')).length, 10, '缺失文档最多列 10 条')
})

test('检查报告：空结果只打印零计数，不出现多余明细', () => {
  const text = formatCheckReport({
    workspace: { dir: 'ws' },
    render: { pages: 0, elements: 0, problems: [], interactions: [] },
    catalogErrors: [],
    consistency: { problems: [] },
    hardConsistency: [],
    imageProblems: [],
    missingDocs: [],
  })
  assert.match(text, /渲染问题   0 个/)
  assert.match(text, /交互提醒   0 个/)
  assert.equal(text.split('\n').length, 10, '只有固定表头，没有多余明细')
})

test('检查结论：通过 / 不通过给出不同提示', () => {
  assert.match(checkConclusion({ ok: true }), /检查通过/)
  assert.match(checkConclusion({ ok: false }), /检查未通过/)
})

test('构建与原型工程报告：包含产物路径与计数', () => {
  const build = formatBuildReport({
    workspace: { dir: 'WS' },
    htmlPath: 'WS/dist/spec.html',
    specTocPath: 'WS/dist/spec.json',
    docCount: 3,
    inlinedImages: 2,
    counts: { total: 5 },
  })
  assert.ok(build.includes('需求规格静态导出完成'))
  assert.ok(build.includes('只读页面   WS/dist/spec.html'))
  assert.ok(build.includes('文档       3 篇'))
  assert.ok(build.includes('内联图片   2 张'))
  assert.ok(build.includes('批注合计   5 条'))

  const proto = formatPrototypeReport({
    workspace: { dir: 'WS' },
    projectDir: 'WS/dist/prototype-html',
    pages: 4,
    entries: range(12),
    images: 2,
    zipName: '标题-原型-20260101.zip',
  })
  assert.ok(proto.includes('多页面 HTML 原型工程导出完成'))
  assert.ok(proto.includes('工程       WS/dist/prototype-html'))
  assert.ok(proto.includes('页面       4 页'))
  assert.ok(proto.includes('文件       12 个'))
  assert.ok(!proto.includes('下载包'), '命令行只写工程目录，不应声称有下载包')
  assert.ok(!proto.includes('标题-原型-20260101.zip'))
})

test('设计图 SVG：自定义尺寸 / 底色 / 内容原样进入 foreignObject', () => {
  const svg = buildDesignSvg({ width: 375.4, height: 667, background: '#0b1e33', innerHtml: '<div class="page">内容</div>' })
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'))
  assert.ok(svg.includes('width="375" height="667" viewBox="0 0 375 667"'), '尺寸取整')
  assert.ok(svg.includes('<foreignObject x="0" y="0" width="375" height="667">'))
  assert.ok(svg.includes('background:#0b1e33'))
  assert.ok(svg.includes('width:375px;height:667px'))
  assert.ok(svg.includes('<div class="page">内容</div>'))
  assert.ok(svg.endsWith('</svg>'))

  const injected = buildDesignSvg({ background: '"><script>alert(1)</script>' })
  assert.ok(!injected.includes('<script>'), '页面底色来自用户输入，必须转义')
  assert.ok(injected.includes('&quot;&gt;&lt;script&gt;'))
})

test('设计图 SVG：非法尺寸回退默认值，空内容也是合法结构', () => {
  for (const bad of [0, -5, NaN, 'abc', null, undefined]) {
    const svg = buildDesignSvg({ width: bad, height: bad })
    assert.ok(svg.includes('width="1440" height="900"'), `尺寸 ${String(bad)} 应回退默认值`)
  }
  const svg = buildDesignSvg({ width: 800, height: 600 })
  assert.ok(svg.includes('background:#ffffff'), '缺省白底')
  assert.ok(svg.includes('<div xmlns="http://www.w3.org/1999/xhtml"'))
  assert.ok(!svg.includes('undefined'))
})

test('设计图 data URL：可逆、保留中文与特殊字符、可直接用于 img.src', () => {
  const svg = buildDesignSvg({ width: 200, height: 100, innerHtml: '<span>中文 & "引号" < 标签</span>' })
  const url = svgDataUrl(svg)
  assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'))
  assert.equal(decodeURIComponent(url.slice(url.indexOf(',') + 1)), svg)
  assert.ok(!url.includes('#'), '未转义的井号会截断 data URL')
  assert.ok(!url.includes('"'), '未转义的引号会破坏 img src 属性')
})
