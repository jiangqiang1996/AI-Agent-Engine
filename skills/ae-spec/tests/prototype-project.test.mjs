import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { defaultImage, defaultPage, loadCatalog, makeCatalogElement } from '../assets/editor-template/lib/model.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { projectPageFileName, runPrototypeExport } from '../assets/editor-template/lib/prototype-project.mjs'
import { runPrototype } from '../assets/editor-template/src/prototype-runtime.js'

const WORK = { slug: 'spec', date: '20260101', name: 'proto-case' }

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-proto-'))
}

function pngBytes() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  )
}

/** 三页规格：首页（跳列表 / 开弹窗 / 一张图）、列表（返回）、弹窗（叠加页） */
function sampleSpec() {
  const home = defaultPage({ id: 'home', name: '首页' })
  const list = defaultPage({ id: 'list', name: '列表' })
  const modal = defaultPage({ id: 'modal-add', name: '新增', present: 'modal', width: 480, height: 320 })
  home.elements.push({
    id: 'btn-list', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 120, h: 36,
    props: { text: '去列表' }, link: { type: 'page', pageId: 'list' },
  })
  home.elements.push({
    id: 'btn-modal', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 80, w: 120, h: 36,
    props: { text: '打开弹窗' }, link: { type: 'page', pageId: 'modal-add' },
  })
  home.elements.push(defaultImage({ id: 'logo', src: 'assets/logo.png', x: 20, y: 140 }))
  home.elements.push({
    id: 'field-name', kind: 'catalog', catalogId: 'comp-input', x: 20, y: 340, w: 240, h: 60,
    props: { label: '名称', placeholder: '请输入名称' },
  })
  list.elements.push({
    id: 'btn-back', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 120, h: 36,
    props: { text: '返回' }, link: { type: 'back' },
  })
  return {
    meta: { title: '原型工程示例', version: '1.0.0', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    sections: [],
    prototype: { startPageId: 'home', pages: [home, list, modal] },
    annotations: [],
  }
}

test('projectPageFileName：只保留安全字符并补 .html', () => {
  assert.equal(projectPageFileName('page-home'), 'page-home.html')
  assert.equal(projectPageFileName('../evil'), 'evil.html')
  assert.equal(projectPageFileName('页面/一'), 'page.html', '全是不安全字符时退回 page')
  assert.equal(projectPageFileName(''), 'page.html')
})

test('runPrototype：多页面 adapter 只影响文档外跳转与空历史返回', () => {
  const source = runPrototype.toString()
  assert.match(source, /adapter\.navigate/)
  assert.match(source, /adapter\.back/)
  assert.match(source, /function runPrototype\(adapter = null\)/)
})

test('runPrototypeExport：多页面工程包含索引、每页文档、公共 CSS/JS、素材与 zip', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'logo.png'), pngBytes())
    writeWorkspaceSpec(workspace, sampleSpec())

    const result = await runPrototypeExport({ workspace })
    assert.equal(result.ok, true)
    assert.equal(result.wrote, true)
    assert.equal(result.pages, 3)
    assert.equal(result.images, 1)
    assert.match(result.zipName, /原型-\d{8}\.zip$/)
    assert.ok(Buffer.isBuffer(result.zip))
    assert.equal(result.zip.slice(0, 2).toString(), 'PK', 'zip 应为真实压缩包')

    const dir = result.projectDir
    for (const rel of [
      'index.html',
      'README.md',
      'pages/home.html',
      'pages/list.html',
      'pages/modal-add.html',
      'assets/css/base.css',
      'assets/css/prototype.css',
      'assets/css/controls.css',
      'assets/js/pages.js',
      'assets/js/runtime.js',
      'assets/js/main.js',
      'assets/images/logo.png',
    ]) {
      assert.ok(existsSync(join(dir, ...rel.split('/'))), `缺少 ${rel}`)
    }

    const homeHtml = readFileSync(join(dir, 'pages', 'home.html'), 'utf8')
    assert.ok(homeHtml.includes('data-start="home"'))
    assert.ok(homeHtml.includes('data-page="home"'))
    assert.ok(homeHtml.includes('data-page="modal-add"'), '叠加页应内联进页面文档')
    assert.ok(!homeHtml.includes('data-page="list"'), '其它整页不应内联')
    assert.ok(homeHtml.includes('data-link="page:list"'))
    assert.ok(homeHtml.includes('src="../assets/images/logo.png"'), '图片应改成工程内相对路径')
    assert.ok(homeHtml.includes('<script src="../assets/js/runtime.js"></script>'), '必须是经典脚本')
    assert.ok(!homeHtml.includes('type="module"'), '双击打开不能用 ES module')
    assert.ok(homeHtml.includes('href="../assets/css/base.css"'))
    assert.ok(!homeHtml.includes('proto-bar'), '导出页只有页面本身，不带原型查看器栏')
    assert.ok(!homeHtml.includes('data-proto-back'), '导出页不带返回 / 重置按钮')
    assert.ok(homeHtml.includes('<input type="text"'), '输入框应是真实原生控件')
    assert.ok(homeHtml.includes('<button type="button"'), '按钮应是真实 button')

    const listHtml = readFileSync(join(dir, 'pages', 'list.html'), 'utf8')
    assert.ok(listHtml.includes('data-start="list"'))
    assert.ok(listHtml.includes('data-page="modal-add"'))

    const pagesJs = readFileSync(join(dir, 'assets', 'js', 'pages.js'), 'utf8')
    assert.ok(pagesJs.includes('"file": "home.html"'))
    assert.ok(pagesJs.includes('"present": "modal"'))
    const pagesData = JSON.parse(pagesJs.slice(pagesJs.indexOf('['), pagesJs.lastIndexOf(']') + 1))
    assert.ok(pagesData.find((page) => page.id === 'home').elements.includes('btn-list'), '页面清单带元素 id')

    const runtimeJs = readFileSync(join(dir, 'assets', 'js', 'runtime.js'), 'utf8')
    assert.ok(runtimeJs.includes('window.runPrototype = runPrototype'))
    assert.ok(!runtimeJs.includes('export function'), '运行时必须是经典脚本')

    const mainJs = readFileSync(join(dir, 'assets', 'js', 'main.js'), 'utf8')
    assert.ok(mainJs.includes("data.id = 'spec-data'"))
    assert.ok(mainJs.includes('window.runPrototype({'))
    assert.match(mainJs, /navigate: function \(id, hash\)/, '跨文档深链要带 hash')

    const indexHtml = readFileSync(join(dir, 'index.html'), 'utf8')
    for (const name of ['首页', '列表', '新增']) assert.ok(indexHtml.includes(name), `索引缺少 ${name}`)
    assert.ok(indexHtml.includes('pages/home.html'))

    // 生成的每个文本文件都能被 JS 解析；不得泄露本机绝对路径
    for (const entry of result.entries) {
      if (Buffer.isBuffer(entry.content)) continue
      assert.ok(!entry.content.includes(root), `${entry.path} 泄露了本机绝对路径`)
      if (entry.path.endsWith('.js')) assert.doesNotThrow(() => new Function(entry.content), `${entry.path} 语法错误`)
    }
    const paths = result.entries.map((entry) => entry.path)
    assert.deepEqual(paths, [...paths].sort(), '条目按路径排序')
    assert.equal(new Set(paths).size, paths.length, '条目路径不重复')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runPrototypeExport：新增表单组件在工程里输出真实原生控件', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'logo.png'), pngBytes())
    const spec = sampleSpec()
    const catalog = await loadCatalog({ projectDir: join(root, 'no-such-catalog') })
    const controls = defaultPage({ id: 'controls', name: '控件页', width: 1440, height: 1200 })
    const place = (id, x, y) => makeCatalogElement(catalog.entries.get(id), { id, x, y })
    controls.elements.push(
      place('comp-transfer', 20, 20),
      place('comp-cascader', 680, 20),
      place('comp-slider', 20, 380),
      place('comp-input-number', 360, 380),
      place('comp-time-picker', 600, 380),
      place('comp-color-picker', 880, 380),
    )
    spec.prototype.pages.push(controls)
    writeWorkspaceSpec(workspace, spec)

    const result = await runPrototypeExport({ workspace })
    assert.equal(
      result.ok,
      true,
      JSON.stringify({
        problems: result.render && result.render.problems,
        hard: result.hardConsistency,
        imageProblems: result.imageProblems,
        missingDocs: result.missingDocs,
      }),
    )
    const html = readFileSync(join(result.projectDir, 'pages', 'controls.html'), 'utf8')
    assert.match(html, /<input type="range"/, '滑块应输出 range')
    assert.match(html, /<input type="number"/, '数字输入框应输出 number')
    assert.match(html, /<input type="time"/, '时间选择应输出 time')
    assert.match(html, /<input type="color"/, '颜色选择应输出 color')
    assert.match(html, /<select/, '级联选择应输出 select')
    assert.match(html, /<input type="checkbox"/, '穿梭框应输出 checkbox')
    assert.ok(!html.includes('proto-bar'), '仍然只保留页面本身')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runPrototypeExport：检查未通过时不写工程', async () => {
  const root = makeTmp()
  try {
    const workspace = workspaceDirs(root, WORK)
    const spec = sampleSpec()
    spec.prototype.pages[0].elements.push(defaultImage({ id: 'missing', src: 'assets/missing.png' }))
    writeWorkspaceSpec(workspace, spec)

    const result = await runPrototypeExport({ workspace })
    assert.equal(result.ok, false)
    assert.equal(result.wrote, false)
    assert.equal(result.zip, null)
    assert.equal(existsSync(join(workspace.distDir, 'prototype-html')), false, '失败不得留下半成品')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
