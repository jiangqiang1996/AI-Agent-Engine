/**
 * 设计与数据完整性回归
 *
 * 覆盖：日期层严格校验、Windows 保留设备名、Unicode 截断、文档路径归一化、
 * 批注默认值隔离与回复结构校验、页面 present 校验、按名接线的页面重名、
 * 图片源的离线契约、目录 propSchema 契约、继承真实编辑器目录、产物命名稳定性。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  ANNOTATION_DEFAULTS,
  HARD_CONSISTENCY,
  checkConsistency,
  checkRender,
  classifyImageSource,
  collectTargets,
  defaultPage,
  isImageFile,
  loadCatalog,
  makeSkeleton,
  resolveAnnotation,
  validateCatalogDef,
} from '../assets/editor-template/lib/model.mjs'
import { docFileName, readWorkspaceSpec, sectionDocFile, writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { artifactName, normalizeWorkspaceDate, normalizeWorkspaceName, workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { installEditor } from '../assets/editor-template/lib/editor.mjs'
import { buildPrototypeProject, projectPageFileName, runPrototypeExport } from '../assets/editor-template/lib/prototype-project.mjs'
import { runExport } from '../assets/editor-template/lib/bundle.mjs'
import { runCheck } from '../assets/editor-template/lib/check.mjs'
import { scaffoldComponent } from '../assets/editor-template/lib/scaffold.mjs'
import { renderPageMarkup } from '../assets/editor-template/lib/static.mjs'
import { createZip } from '../assets/editor-template/lib/zip.mjs'
import { nudgePatches } from '../assets/editor-template/src/geometry.js'
import { isSafePageBackground, pageBackground } from '../assets/editor-template/src/constants.js'
import { wireControls } from '../assets/editor-template/src/interaction.js'
import { findElement } from '../assets/editor-template/src/model.js'
import { reorderElement } from '../assets/editor-template/src/clipboard.js'
import { ACTIONS, isMacPlatform, modLabel, resolveShortcut } from '../assets/editor-template/src/shortcuts.js'

const WORK = { slug: 'spec', date: '20260101', name: 'integrity' }

function makeTmp(prefix = 'aespec-integrity-') {
  return mkdtempSync(join(tmpdir(), prefix))
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)

test('日期层：只接受真实日历日期，不再从任意字符串里抠数字', () => {
  assert.equal(normalizeWorkspaceDate('20261128'), '20261128')
  assert.equal(normalizeWorkspaceDate('2026.11.28'), '20261128')
  assert.equal(normalizeWorkspaceDate('2026/01/05'), '20260105')
  assert.throws(() => normalizeWorkspaceDate('20261332'), /日期不存在/)
  assert.throws(() => normalizeWorkspaceDate('20260230'), /日期不存在/)
  assert.throws(() => normalizeWorkspaceDate('abc20261128'), /YYYYMMDD/)
  assert.throws(() => normalizeWorkspaceDate('2026-1-5'), /YYYYMMDD/)
})

test('需求名：保留设备名按扩展名处理，截断按码点不切开代理对', () => {
  assert.equal(normalizeWorkspaceName('CON'), 'con-req')
  assert.equal(normalizeWorkspaceName('CON.txt'), 'con-req.txt')
  assert.equal(normalizeWorkspaceName('aux.1'), 'aux-req.1')

  const name = normalizeWorkspaceName('😀'.repeat(70))
  assert.equal(Array.from(name).length, 64, '按码点截断到 64')
  for (const ch of name) {
    const code = ch.codePointAt(0)
    assert.ok(!(code >= 0xd800 && code <= 0xdfff), '不能留下半个代理对')
  }

  assert.equal(artifactName(' 导出/测试 规格 ', 'x'), '导出-测试-规格')
  assert.equal(artifactName('', 'fallback'), 'fallback')
  assert.equal(artifactName('CON', 'x'), 'CON-spec', '产物名同样避开 Windows 设备名')
  assert.equal(Array.from(artifactName('😀'.repeat(60), 'x')).length, 48, '产物名同样按码点截断')
})

test('生成文件名：Windows 设备名统一加后缀，组件 id 直接拒绝', async () => {
  assert.equal(docFileName('con'), 'con-doc.md')
  assert.equal(docFileName('LPT1.report'), 'LPT1-doc.report.md')
  assert.equal(projectPageFileName('aux'), 'aux-page.html')

  const dir = makeTmp()
  try {
    assert.throws(() => scaffoldComponent({ dir, id: 'con' }), /保留设备名/)
    assert.throws(() => scaffoldComponent({ dir, id: 'a'.repeat(65) }), /64/)
    assert.throws(() => scaffoldComponent({ dir, id: 'comp-bad-kind', kind: 'widget' }), /kind/)
    assert.throws(() => scaffoldComponent({ dir, id: 'comp-bad-size', width: -1 }), /width/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('文档路径：显式 file 统一正斜杠，重复文件按归一化路径判重', () => {
  assert.equal(sectionDocFile({ id: 'x', file: 'docs\\custom.md' }), 'docs/custom.md')
  const report = checkConsistency({
    sections: [
      { id: 's1', title: '甲', file: 'docs/a.md' },
      { id: 's2', title: '乙', file: 'docs\\a.md' },
    ],
  })
  assert.ok(report.problems.some((problem) => problem.kind === 'duplicate-section-file'))
})

test('批注视图：每条批注拿到独立的 replies 数组，不污染默认值', () => {
  const targets = new Map([['s1', { id: 's1', kind: 'section', label: '章节' }]])
  const first = resolveAnnotation({ id: 'a1', targetId: 's1' }, targets)
  const second = resolveAnnotation({ id: 'a2', targetId: 's1' }, targets)
  first.replies.push({ id: 'r1', text: 'x' })
  assert.deepEqual(second.replies, [])
  assert.deepEqual(ANNOTATION_DEFAULTS.replies, [])

  const raw = [{ id: 'r1', text: 'ok' }]
  const copied = resolveAnnotation({ id: 'a3', targetId: 's1', replies: raw }, targets)
  copied.replies[0].text = 'changed'
  assert.equal(raw[0].text, 'ok', '视图对象不能改到源数据')
})

test('批注校验：缺锚点也占用 id，回复结构逐项检查', () => {
  const spec = {
    sections: [{ id: 's1', title: '章节' }],
    prototype: { pages: [] },
    annotations: [
      { id: 'dup', targetId: '', text: '缺锚点' },
      { id: 'dup', targetId: 's1', text: '重复 id' },
      {
        id: 'a3',
        targetId: 's1',
        text: '回复',
        replies: [null, { id: 'r1', text: 'ok' }, { id: 'r1', text: '' }, { id: 'r2', author: 1, text: 'x' }],
      },
    ],
  }
  const details = checkConsistency(spec).problems
    .filter((problem) => problem.kind === 'invalid-annotation')
    .map((problem) => problem.detail)
    .join('\n')
  assert.match(details, /批注 id 重复：dup/)
  assert.match(details, /回复 #1 必须是对象/)
  assert.match(details, /回复 #3 的 id 重复：r1/)
  assert.match(details, /回复 #3 缺少正文 text/)
  assert.match(details, /回复 #4 的 author 必须是字符串/)
})

test('文档保存：自动文件名避让用户手写文件，不覆盖也不删除', () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.docsDir, { recursive: true })
    writeFileSync(join(workspace.docsDir, 'notes.md'), '手写内容')

    writeWorkspaceSpec(workspace, { sections: [{ id: 'notes', title: '笔记', markdown: '生成内容' }] })
    const manifest = JSON.parse(readFileSync(workspace.specPath, 'utf8'))
    assert.equal(manifest.sections[0].file, 'docs/notes-2.md')
    assert.equal(readFileSync(join(workspace.docsDir, 'notes.md'), 'utf8'), '手写内容')
    assert.equal(readFileSync(join(workspace.docsDir, 'notes-2.md'), 'utf8'), '生成内容')

    // 再保存一次保持稳定：已登记的文件属于本规格，不再被当成保留文件
    writeWorkspaceSpec(workspace, readWorkspaceSpec(workspace, makeSkeleton).spec)
    const again = JSON.parse(readFileSync(workspace.specPath, 'utf8'))
    assert.equal(again.sections[0].file, 'docs/notes-2.md')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('页面底色：会发请求 / 逃出声明块的写法回退，并作为问题报出', () => {
  assert.equal(pageBackground({ bg: 'url(https://x/y.png)' }), '#ffffff')
  assert.equal(pageBackground({ bg: 'red; background:url(x)' }), '#ffffff')
  assert.equal(pageBackground({ bg: 'linear-gradient(160deg,#0a2440,#061427)' }), 'linear-gradient(160deg,#0a2440,#061427)')
  assert.equal(isSafePageBackground('#0f172a'), true)
  assert.equal(isSafePageBackground('dark'), true)
  assert.equal(isSafePageBackground('url(x)'), false)

  const report = checkConsistency({
    prototype: { pages: [{ id: 'p', name: '页', bg: 'url(https://x/y.png)', elements: [] }] },
  })
  assert.ok(report.problems.some((problem) => problem.kind === 'invalid-page-bg'))
})

test('规格结构：sections / annotations / prototype.pages 类型错误是阻断项', () => {
  const report = checkConsistency({ sections: 'x', annotations: {}, prototype: { pages: 'y' } })
  const details = report.problems.filter((problem) => problem.kind === 'invalid-spec').map((problem) => problem.detail)
  assert.deepEqual(details.sort(), ['annotations 必须是数组', 'prototype.pages 必须是数组', 'sections 必须是数组'].sort())
  assert.ok(HARD_CONSISTENCY.has('invalid-spec'))
})

test('页面 present：非法枚举是阻断项，合法值不报', () => {
  const bad = checkConsistency({
    prototype: { pages: [{ id: 'p1', name: '页', width: 100, height: 100, present: 'modle', elements: [] }] },
  })
  assert.ok(bad.problems.some((problem) => problem.kind === 'invalid-present'))
  assert.ok(HARD_CONSISTENCY.has('invalid-present'))

  const good = checkConsistency({
    prototype: { pages: [{ id: 'p1', name: '页', width: 100, height: 100, present: 'drawer-left', elements: [] }] },
  })
  assert.ok(!good.problems.some((problem) => problem.kind === 'invalid-present'))
})

test('页面重名：用与按名接线相同的归一化规则判定', () => {
  const spec = makeSkeleton()
  spec.prototype.pages = [
    defaultPage({ id: 'p1', name: '用户管理' }),
    defaultPage({ id: 'p2', name: '用户管理页' }),
  ]
  assert.ok(checkConsistency(spec).problems.some((problem) => problem.kind === 'duplicate-page-name'))
})

test('元素尺寸与热区尺寸：非正数不能被“不越界”掩盖', () => {
  const spec = {
    prototype: {
      pages: [{
        id: 'p',
        name: '页',
        width: 100,
        height: 100,
        elements: [
          { id: 'e1', kind: 'image', src: 'data:image/png;base64,AA', x: 0, y: 0, w: 0, h: 10 },
          { id: 'e2', kind: 'image', src: 'data:image/png;base64,AA', x: 0, y: 0, w: 50, h: 50, hotspots: [{ id: 'h', x: 0, y: 0, w: -5, h: 10 }] },
        ],
      }],
    },
  }
  const kinds = checkRender(spec, new Map()).problems.map((problem) => problem.kind)
  assert.ok(kinds.includes('invalid-element-size'))
  assert.ok(kinds.includes('invalid-hotspot-size'))
})

test('渲染自检：目录输出脚本、内联事件或外部资源会被拦下，正文同名字样不误伤', () => {
  const catalog = new Map([
    ['bad', { id: 'bad', render: () => '<img src="x" onerror="alert(1)"><script>alert(1)</script>' }],
    ['text', { id: 'text', render: () => '<div> onerror= 只是正文</div>' }],
    ['ext', { id: 'ext', render: () => '<link href="https://x/y.css"><img src="https://x/y.png">' }],
    ['local', { id: 'local', render: () => '<a href="https://x/y">链接</a><img src="data:image/png;base64,AA"><use href="#icon"></use>' }],
  ])
  const report = checkRender({
    prototype: {
      pages: [{
        id: 'p',
        name: '页',
        width: 100,
        height: 100,
        elements: [
          { id: 'e1', kind: 'catalog', catalogId: 'bad', x: 0, y: 0, w: 10, h: 10, props: {} },
          { id: 'e2', kind: 'catalog', catalogId: 'text', x: 0, y: 20, w: 10, h: 10, props: {} },
          { id: 'e3', kind: 'catalog', catalogId: 'ext', x: 0, y: 40, w: 10, h: 10, props: {} },
          { id: 'e4', kind: 'catalog', catalogId: 'local', x: 0, y: 60, w: 10, h: 10, props: {} },
        ],
      }],
    },
  }, catalog)
  const unsafe = report.problems.filter((problem) => problem.kind === 'unsafe-render')
  assert.equal(unsafe.filter((problem) => problem.elementId === 'e1').length, 2)
  assert.ok(unsafe.some((problem) => problem.elementId === 'e3'))
  assert.ok(!unsafe.some((problem) => problem.elementId === 'e2'))
  assert.ok(!unsafe.some((problem) => problem.elementId === 'e4'), '普通链接 / data:image / 片段引用不算外部资源')
})

test('控件接线：显式目标悬空时不算已接线，检查报 control-dangling-target', () => {
  const out = wireControls('<span data-ctrl="button" data-label="X" data-goto="ghost">x</span>', [{ id: 'home' }])
  assert.equal(out.controls[0].wired, false)
  assert.match(out.controls[0].invalid, /不存在/)
  const badLink = wireControls('<span data-ctrl="button" data-label="Y" data-link="bogus">y</span>', [])
  assert.match(badLink.controls[0].invalid, /无法识别/)

  const catalog = new Map([['bad', { id: 'bad', render: () => '<span data-ctrl="button" data-label="X" data-goto="ghost">x</span>' }]])
  const report = checkRender({
    prototype: { pages: [{ id: 'home', name: '首页', width: 100, height: 100, elements: [{ id: 'e', kind: 'catalog', catalogId: 'bad', x: 0, y: 0, w: 50, h: 20, props: {} }] }] },
  }, catalog)
  assert.ok(report.problems.some((problem) => problem.kind === 'control-dangling-target'))
})

test('锚点标签：图层改名后批注显示用户起的名字', () => {
  const spec = {
    sections: [],
    prototype: { pages: [{ id: 'p', name: '页', elements: [{ id: 'e', kind: 'catalog', catalogId: 'comp-x', name: '自定义图层名' }] }] },
  }
  assert.equal(collectTargets(spec).get('e').label, '自定义图层名')
})

test('方向键微调：整组包围盒受页面限制，组内相对间距不变', () => {
  const els = [
    { id: 'a', x: 10, y: 10, w: 20, h: 20 },
    { id: 'b', x: 50, y: 10, w: 20, h: 20 },
  ]
  const page = { width: 100, height: 100 }
  assert.deepEqual(nudgePatches(els, 100, 0, page), [
    { id: 'a', x: 40, y: 10 },
    { id: 'b', x: 80, y: 10 },
  ])
  assert.deepEqual(nudgePatches(els, -100, 0, page), [
    { id: 'a', x: 0, y: 10 },
    { id: 'b', x: 40, y: 10 },
  ])
  assert.deepEqual(nudgePatches(els, 5, 3, null), [
    { id: 'a', x: 15, y: 13 },
    { id: 'b', x: 55, y: 13 },
  ])
  assert.deepEqual(nudgePatches([], 1, 1, page), [])
})

test('图片源：只允许 assets/ 下的真实图片文件，其余给出具体原因', () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'a.png'), PNG)
    writeFileSync(join(workspace.assetsDir, 'note.txt'), 'x')
    mkdirSync(join(workspace.assetsDir, 'folder.png'))

    assert.equal(classifyImageSource('assets/a.png', workspace.dir).ok, true)
    assert.equal(classifyImageSource('data:image/png;base64,AA', workspace.dir).ok, true)
    assert.match(classifyImageSource('https://x/y.png', workspace.dir).reason, /外链/)
    assert.match(classifyImageSource('C:/x.png', workspace.dir).reason, /绝对路径/)
    assert.match(classifyImageSource('../../secret.png', workspace.dir).reason, /越出工作区/)
    assert.match(classifyImageSource('docs/other.png', workspace.dir).reason, /assets/)
    assert.match(classifyImageSource('assets/missing.png', workspace.dir).reason, /不存在/)
    assert.match(classifyImageSource('assets/note.txt', workspace.dir).reason, /图片类型/)
    assert.match(classifyImageSource('assets/folder.png', workspace.dir).reason, /不是文件/)
    assert.match(classifyImageSource('data:text/html;base64,AA', workspace.dir).reason, /data:image/)
    assert.equal(isImageFile('a.SVG'), true)
    assert.equal(isImageFile('a.exe'), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('静态页图片元素：只渲染 assets/ 与 data:image，外链退化为占位说明', () => {
  const page = {
    id: 'p',
    name: '页',
    width: 100,
    height: 100,
    elements: [
      { id: 'i1', kind: 'image', src: 'https://x/y.png', alt: '外链', x: 0, y: 0, w: 10, h: 10 },
      { id: 'i2', kind: 'image', src: 'assets/ok.png', alt: '本地', x: 0, y: 20, w: 10, h: 10 },
      { id: 'i3', kind: 'image', src: 'data:image/png;base64,AA', alt: '内嵌', x: 0, y: 40, w: 10, h: 10 },
    ],
  }
  const html = renderPageMarkup(page, new Map(), new Map(), [{ id: 'p', name: '页' }])
  assert.ok(!html.includes('https://x/y.png'), '外链不能出现在导出页面里')
  assert.ok(html.includes('src="assets/ok.png"'))
  assert.ok(html.includes('src="data:image/png;base64,AA"'))
  assert.ok(html.includes('外链'), '被拒绝的图片仍显示说明文字')
})

test('检查报告：外链图片给出原因而不是笼统的“缺失”', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = makeSkeleton()
    spec.sections[0].markdown = '![外链](https://example.com/x.png)'
    writeWorkspaceSpec(workspace, spec)

    const result = await runCheck({ workspace })
    assert.equal(result.ok, false)
    assert.deepEqual(result.imageProblems.map((problem) => problem.src), ['https://example.com/x.png'])
    assert.match(result.imageProblems[0].reason, /外链/)
    assert.ok(result.warnings.some((warning) => /外链/.test(warning)))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('目录契约：结构化 propSchema 必须带子结构，select 选项非空且为字符串', () => {
  const base = {
    id: 'comp-x',
    kind: 'component',
    name: 'X',
    render: () => 'x',
    defaultProps: { items: [], obj: {}, tree: [] },
  }
  assert.match(validateCatalogDef({ ...base, propSchema: [{ key: 'items', type: 'list' }] }), /item 字段/)
  assert.match(validateCatalogDef({ ...base, propSchema: [{ key: 'obj', type: 'object' }] }), /fields 数组/)
  assert.match(validateCatalogDef({ ...base, propSchema: [{ key: 'tree', type: 'tree' }] }), /nodeFields 数组/)
  assert.match(validateCatalogDef({ ...base, propSchema: [{ key: 'items', type: 'select', options: [] }] }), /非空 options/)
  assert.match(validateCatalogDef({ ...base, propSchema: [{ key: 'items', type: 'select', options: [1] }] }), /必须是字符串/)
  assert.match(
    validateCatalogDef({ ...base, propSchema: [{ key: 'items', type: 'text' }, { key: 'items', type: 'text' }] }),
    /重复声明/,
  )
  assert.match(
    validateCatalogDef({ ...base, propSchema: [{ key: 'items', type: 'select', options: ['a'] }] }),
    /默认值不在 options/,
  )
  assert.match(
    validateCatalogDef({ ...base, defaultProps: { items: {}, obj: {}, tree: [] }, propSchema: [{ key: 'items', type: 'list', item: { type: 'text' } }] }),
    /默认值必须是数组/,
  )
  assert.match(
    validateCatalogDef({ ...base, defaultProps: { items: [], obj: [], tree: [] }, propSchema: [{ key: 'obj', type: 'object', fields: [] }] }),
    /默认值必须是对象/,
  )
  assert.match(validateCatalogDef({ ...base, size: { w: 0, h: 10 } }), /size/)
  assert.match(validateCatalogDef({ ...base, render: async () => 'x' }), /同步/)
  assert.match(validateCatalogDef({ ...base, itemLayout: 'diagonal' }), /itemLayout/)
  assert.equal(validateCatalogDef({ ...base, itemLayout: 'column' }), null)

  const circular = {}
  circular.self = circular
  assert.match(validateCatalogDef({ ...base, defaultProps: circular }), /JSON 序列化/)
  const circularSize = { w: 10, h: 10 }
  circularSize.self = circularSize
  assert.match(validateCatalogDef({ ...base, size: circularSize }), /JSON 序列化/)
})

test('脚手架：生成的结构化字段符合目录规范，模块可直接加载', async () => {
  const dir = makeTmp()
  try {
    const result = scaffoldComponent({ dir, id: 'comp-demo', name: '演示卡片' })
    assert.match(result.source, /type: 'list'/)
    assert.doesNotMatch(result.source, /操作项 JSON/)
    const mod = await import(pathToFileURL(result.file).href)
    assert.equal(validateCatalogDef(mod.default), null)
    const itemsField = mod.default.propSchema.find((field) => field.key === 'items')
    assert.equal(itemsField.type, 'list')
    assert.ok(Array.isArray(itemsField.item.fields))
    const rendered = mod.default.render(JSON.parse(JSON.stringify(mod.default.defaultProps)), { width: 320, height: 200, theme: 'light' })
    assert.equal(rendered.includes('演示卡片'), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('编辑器继承：历史目录名不规范时也复制真实存在的 .editor', () => {
  const root = makeTmp()
  try {
    const legacyEditor = join(root, 'ae', 'spec', '20260101', 'My Spec', '.editor')
    mkdirSync(legacyEditor, { recursive: true })
    writeFileSync(join(legacyEditor, 'marker.txt'), 'legacy')

    const info = installEditor({ cwd: root, slug: 'spec', date: '20260202', name: 'next' })
    assert.equal(info.seed.type, 'workspace')
    assert.equal(info.seed.dir, legacyEditor)
    assert.equal(readFileSync(join(info.editorDir, 'marker.txt'), 'utf8'), 'legacy')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工作区 catalog/ 带 ESM 标记：用户项目是 CommonJS 也能加载自定义组件', async () => {
  const root = makeTmp()
  try {
    writeFileSync(join(root, 'package.json'), '{"type":"commonjs"}')
    const catalogDir = join(root, 'ae', 'spec', '20260101', 'cjs', 'catalog')
    mkdirSync(catalogDir, { recursive: true })
    writeFileSync(join(catalogDir, 'package.json'), '{"name":"mine"}')
    const info = installEditor({ cwd: root, slug: 'spec', date: '20260101', name: 'cjs' })
    const marker = JSON.parse(readFileSync(join(info.workspace.catalogDir, 'package.json'), 'utf8'))
    assert.equal(marker.type, 'module')
    assert.equal(marker.name, 'mine', '已有 package.json 只补 type，不丢其它字段')

    scaffoldComponent({ dir: info.workspace.catalogDir, id: 'comp-cjs', name: 'CJS 组件' })
    const catalog = await loadCatalog({ projectDir: info.workspace.catalogDir })
    assert.deepEqual(catalog.errors, [])
    assert.ok(catalog.entries.has('comp-cjs'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('原型工程：页面文件名大小写不敏感去重', () => {
  const spec = { meta: {}, prototype: { pages: [defaultPage({ id: 'Page' }), defaultPage({ id: 'page' })] } }
  const project = buildPrototypeProject({ spec, catalog: new Map() })
  const pagePaths = project.entries.map((entry) => entry.path).filter((path) => path.startsWith('pages/'))
  assert.deepEqual(pagePaths, ['pages/Page.html', 'pages/page-2.html'])
})

test('读取工作区：顶层结构类型错误直接报错，不静默清空', () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.dir, { recursive: true })
    for (const [json, pattern] of [
      ['{"sections":{}}', /sections 必须是数组/],
      ['{"annotations":"x"}', /annotations 必须是数组/],
      ['{"prototype":{"pages":"x"}}', /prototype\.pages 必须是数组/],
      ['{"prototype":"x"}', /prototype 必须是对象/],
    ]) {
      writeFileSync(workspace.specPath, json)
      assert.throws(() => readWorkspaceSpec(workspace, makeSkeleton), pattern)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('macOS 平台识别：MacIntel 也用 ⌘，而不是退回 Ctrl', () => {
  assert.equal(isMacPlatform('MacIntel'), true)
  assert.equal(isMacPlatform('darwin'), true)
  assert.equal(isMacPlatform('Win32'), false)
  assert.equal(modLabel('MacIntel'), '⌘')
  assert.equal(resolveShortcut({ key: 'z', metaKey: true, platform: 'MacIntel' }), ACTIONS.UNDO)
  assert.equal(resolveShortcut({ key: 'z', ctrlKey: true, platform: 'Win32' }), ACTIONS.UNDO)
})

test('畸形条目：元素查找与层级调整跳过 null，不崩溃', () => {
  const spec = { prototype: { pages: [null, { elements: [null, { id: 'e1' }] }] } }
  assert.equal(findElement(spec, 'e1').id, 'e1')
  assert.equal(findElement(spec, 'missing'), null)
  const reordered = reorderElement([null, { id: 'a' }, { id: 'b' }], 'b', 'back')
  assert.equal(reordered[0].id, 'b')
})

test('zip：重复条目直接报错，避免解包时互相覆盖', () => {
  assert.throws(() => createZip([
    { name: 'docs/a.md', data: '1' },
    { name: 'docs/a.md', data: '2' },
  ]), /重复/)
})

test('符号链接不能把文档 / 素材读写带到工作区外', (t) => {
  const root = makeTmp()
  const outside = makeTmp('aespec-outside-')
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.docsDir, { recursive: true })
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(outside, 'secret.md'), '工作区外内容')
    writeFileSync(join(outside, 'secret.png'), PNG)
    try {
      symlinkSync(outside, join(workspace.docsDir, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
      symlinkSync(outside, join(workspace.assetsDir, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
    } catch (error) {
      t.skip(`当前环境不允许创建链接：${error.message}`)
      return
    }

    const loaded = readWorkspaceSpec(workspace, makeSkeleton)
    // 没有 spec.json 时是骨架；直接验证越界读取用 write + read 的显式 file
    writeWorkspaceSpec(workspace, { sections: [{ id: 'safe', title: '安全', markdown: 'ok' }] })
    const manifest = JSON.parse(readFileSync(workspace.specPath, 'utf8'))
    manifest.sections.push({ id: 'leak', title: '越界', file: 'docs/linked/secret.md' })
    writeFileSync(workspace.specPath, JSON.stringify(manifest, null, 2))

    const result = readWorkspaceSpec(workspace, makeSkeleton)
    assert.equal(result.spec.sections.find((section) => section.id === 'leak').markdown, '', '越界文件不能被读取')
    assert.ok(result.missingDocs.some((doc) => doc.id === 'leak' && doc.reason === 'outside'))
    assert.throws(
      () => writeWorkspaceSpec(workspace, result.spec),
      /符号链接|越界/,
      '越界路径不能被写入',
    )

    const image = classifyImageSource('assets/linked/secret.png', workspace.dir)
    assert.equal(image.ok, false)
    assert.match(image.reason, /符号链接/)
    assert.equal(loaded.missingSpec, true)
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('assets 整目录是指向工作区外的链接时，打包直接拒绝', async (t) => {
  const root = makeTmp()
  const outside = makeTmp('aespec-outside-')
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.dir, { recursive: true })
    writeFileSync(join(outside, 'secret.png'), PNG)
    try {
      symlinkSync(outside, workspace.assetsDir, process.platform === 'win32' ? 'junction' : 'dir')
    } catch (error) {
      t.skip(`当前环境不允许创建链接：${error.message}`)
      return
    }
    writeWorkspaceSpec(workspace, makeSkeleton())
    await assert.rejects(() => runExport({ workspace }), /指向工作区外/)
    await assert.rejects(() => runPrototypeExport({ workspace }), /指向工作区外/)
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('产物命名：交付包与原型工程都用工作区日期层，而不是当天日期', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, makeSkeleton())

    const bundle = await runExport({ workspace })
    assert.match(bundle.fileName, /-20260101\.zip$/)

    const prototype = await runPrototypeExport({ workspace })
    assert.equal(prototype.ok, true)
    assert.match(prototype.zipName, /-原型-20260101\.zip$/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
