/**
 * 多页面原型工程产物测试（不启浏览器）
 *
 * 工程是「可双击打开、可二次开发」的静态产物：这里验证页面拆分与内联规则、
 * 跳转目标闭合、文件名去重、索引信息、以及 zip 与工程文件一一对应。
 * 真实浏览器里的点击行为由 tests/e2e/prototype-project.test.mjs 覆盖。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { buildPrototypeProject, runPrototypeExport } from '../assets/editor-template/lib/prototype-project.mjs'
import { renderProtoBar } from '../assets/editor-template/lib/static.mjs'
import { listZipEntries } from '../assets/editor-template/lib/zip.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { defaultPage } from '../assets/editor-template/lib/model.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'proto-artifact' }

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-proto-artifact-'))
}

/** 四页规格：两个整页 + 弹窗 + 右抽屉，整页之间、整页与叠加页之间都有跳转 */
function fourPageSpec() {
  const home = defaultPage({ id: 'home', name: '首页' })
  const list = defaultPage({ id: 'list', name: '列表' })
  const modal = defaultPage({ id: 'modal-add', name: '新增弹窗', present: 'modal', width: 480, height: 320 })
  const drawer = defaultPage({ id: 'drawer-detail', name: '详情抽屉', present: 'drawer-right', width: 420, height: 800 })
  home.elements.push(
    { id: 'go-list', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 120, h: 36, props: { text: '去列表' }, link: { type: 'page', pageId: 'list' } },
    { id: 'open-modal', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 80, w: 120, h: 36, props: { text: '打开弹窗' }, link: { type: 'page', pageId: 'modal-add' } },
    { id: 'open-drawer', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 140, w: 120, h: 36, props: { text: '打开抽屉' }, link: { type: 'page', pageId: 'drawer-detail' } },
  )
  list.elements.push({ id: 'back', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 120, h: 36, props: { text: '返回' }, link: { type: 'back' } })
  modal.elements.push({ id: 'close-modal', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 100, h: 36, props: { text: '关闭' }, link: { type: 'close' } })
  drawer.elements.push({ id: 'close-drawer', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 100, h: 36, props: { text: '关闭' }, link: { type: 'close' } })
  return {
    meta: { title: '原型产物', version: '1.0.0' },
    sections: [],
    prototype: { startPageId: 'home', pages: [home, list, modal, drawer] },
    annotations: [],
  }
}

function contentOf(project, path) {
  const entry = project.entries.find((item) => item.path === path)
  assert.ok(entry, `缺少工程文件 ${path}`)
  return String(entry.content)
}

/** 执行 pages.js，取回页面清单（它是纯赋值脚本，没有其它依赖） */
function pagesOf(project) {
  const win = {}
  new Function('window', contentOf(project, 'assets/js/pages.js'))(win)
  return win.PROTO_PAGES
}

function pageNamesIn(html) {
  return [...html.matchAll(/data-page="([^"]+)"/g)].map((match) => match[1])
}

test('页面拆分：每份文档只含当前页 + 全部叠加页，且每个页面恰好出现一次', () => {
  const project = buildPrototypeProject({ spec: fourPageSpec(), workspace: {} })

  const home = contentOf(project, 'pages/home.html')
  assert.deepEqual(pageNamesIn(home), ['home', 'modal-add', 'drawer-detail'], '整页在前、叠加页按规格顺序')
  const list = contentOf(project, 'pages/list.html')
  assert.deepEqual(pageNamesIn(list), ['list', 'modal-add', 'drawer-detail'])
  const modal = contentOf(project, 'pages/modal-add.html')
  assert.deepEqual(pageNamesIn(modal), ['modal-add', 'drawer-detail'], '叠加页文档不含其它整页')
  const drawer = contentOf(project, 'pages/drawer-detail.html')
  assert.deepEqual(pageNamesIn(drawer), ['drawer-detail', 'modal-add'])
  for (const page of ['home', 'list', 'modal-add', 'drawer-detail']) {
    const names = pageNamesIn(contentOf(project, `pages/${page}.html`))
    assert.equal(new Set(names).size, names.length, `${page}.html 不得重复内联同一页`)
  }
})

test('跳转闭合：页面里的 data-link / data-goto 目标都能在页面清单里找到', () => {
  const project = buildPrototypeProject({ spec: fourPageSpec(), workspace: {} })
  const pages = pagesOf(project)
  const ids = new Set(pages.map((page) => page.id))
  let links = 0
  for (const page of pages) {
    const html = contentOf(project, `pages/${page.file}`)
    for (const match of html.matchAll(/data-link="page:([^"]+)"/g)) {
      links += 1
      assert.ok(ids.has(match[1]), `${page.file} 跳转到不存在的页面 ${match[1]}`)
    }
    for (const match of html.matchAll(/data-goto="([^"]+)"/g)) {
      links += 1
      assert.ok(ids.has(match[1]), `${page.file} 的控件指向不存在的页面 ${match[1]}`)
    }
  }
  assert.ok(links >= 3, '至少应有页面跳转、弹窗、抽屉三条链接')
  assert.ok(contentOf(project, 'pages/list.html').includes('data-link="back"'))
  assert.ok(contentOf(project, 'pages/modal-add.html').includes('data-link="close"'))
})

test('文件名去重：不同 id 安全化后同名时自动加序号，页面清单各自指向独立文件', () => {
  const spec = {
    meta: {},
    sections: [],
    prototype: {
      startPageId: 'a b',
      pages: [defaultPage({ id: 'a b', name: '空格' }), defaultPage({ id: 'a/b', name: '斜杠' }), defaultPage({ id: '页面/一', name: '中文' })],
    },
    annotations: [],
  }
  const project = buildPrototypeProject({ spec, workspace: {} })
  const files = pagesOf(project).map((page) => page.file)
  assert.deepEqual(files, ['a-b.html', 'a-b-2.html', 'page.html'])
  assert.equal(new Set(files).size, 3)
  for (const file of files) contentOf(project, `pages/${file}`)
})

test('索引页：呈现方式标签、分辨率、起始页标记齐全，页面名全部转义', () => {
  const spec = fourPageSpec()
  spec.prototype.pages[1].name = '<script>alert(1)</script>'
  spec.prototype.pages[0].width = 375
  spec.prototype.pages[0].height = 667
  const project = buildPrototypeProject({ spec, workspace: {} })
  const index = contentOf(project, 'index.html')
  assert.ok(index.includes('整页 · 375×667 · 起始页'))
  assert.ok(index.includes('居中弹窗 · 480×320'))
  assert.ok(index.includes('右侧抽屉 · 420×800'))
  assert.ok(index.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(!index.includes('<script>alert(1)</script>'))
  assert.ok(index.includes('pages/home.html'))
  assert.ok(index.includes('pages/list.html'))
})

test('渲染原型栏：页签带 id、文字转义、空原型也安全', () => {
  const bar = renderProtoBar([{ id: 'p1', name: '首页' }, { id: 'p2', name: 'A & <B>' }])
  assert.match(bar, /data-goto="p1"/)
  assert.match(bar, /data-goto="p2"/)
  assert.ok(bar.includes('A &amp; &lt;B&gt;'))
  assert.ok(bar.includes('2 页'))
  assert.ok(bar.includes('data-proto-back'))
  assert.ok(bar.includes('data-proto-reset'))
  assert.ok(bar.includes('data-proto-fs-exit'))

  const empty = renderProtoBar([])
  assert.ok(empty.includes('0 页'))
  assert.ok(!empty.includes('proto-tab"'))
})

test('原型页只保留页面本身：不带原型查看器的页签 / 返回 / 重置 / 页面索引 / 全屏工具栏', () => {
  const project = buildPrototypeProject({ spec: fourPageSpec(), workspace: {} })
  for (const page of pagesOf(project)) {
    const html = contentOf(project, `pages/${page.file}`)
    for (const chrome of ['proto-bar', 'data-proto-back', 'data-proto-reset', '页面索引', '全屏预览']) {
      assert.ok(!html.includes(chrome), `${page.file} 不应包含原型查看器工具栏（${chrome}）`)
    }
  }
})

test('工程 zip 与磁盘文件一一对应：条目名都在 prototype-html/ 下且顺序一致', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'logo.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
    const spec = fourPageSpec()
    spec.prototype.pages[0].elements.push({ id: 'logo', kind: 'image', x: 600, y: 20, w: 40, h: 40, src: 'assets/logo.png', alt: 'Logo' })
    writeWorkspaceSpec(workspace, spec)

    const result = await runPrototypeExport({ workspace })
    assert.equal(result.ok, true, JSON.stringify(result.render && result.render.problems))
    const names = listZipEntries(result.zip)
    assert.deepEqual(names, result.entries.map((entry) => `prototype-html/${entry.path}`))
    assert.ok(names.includes('prototype-html/assets/images/logo.png'))
    assert.equal(new Set(names).size, names.length)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
