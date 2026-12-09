import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { defaultImage, defaultPage } from '../assets/editor-template/lib/model.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { readWorkspaceSpec, toManifest, writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { runCheck } from '../assets/editor-template/lib/check.mjs'
import { runBuild } from '../assets/editor-template/lib/build.mjs'
import { runExport } from '../assets/editor-template/lib/bundle.mjs'
import { runPrototypeExport } from '../assets/editor-template/lib/prototype-project.mjs'
import { listZipEntries } from '../assets/editor-template/lib/zip.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'product-validation' }

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'aespec-product-'))
}

function pngBytes() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  )
}

/** 本期自定义组件：自包含、主题适配、可编辑文字 + 语义控件 */
const CUSTOM_COMPONENT = `function esc(value) {
  return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export default {
  id: 'comp-biz-card',
  kind: 'component',
  group: '本期自定义',
  name: '业务卡片',
  size: { w: 360, h: 180 },
  defaultProps: { title: '订单概览', amount: '¥ 12,800', status: '待审批' },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'amount', label: '金额', type: 'text' },
    { key: 'status', label: '状态', type: 'text' },
  ],
  render(props, ctx) {
    const dark = Boolean(ctx && ctx.theme === 'dark')
    const bg = dark ? 'rgba(12,32,54,.72)' : '#ffffff'
    const border = dark ? 'rgba(120,160,220,.3)' : '#e3e6ec'
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'
    return '<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:10px;background:' + bg + ';border:1px solid ' + border + '">' +
      '<div style="font-size:15px;font-weight:600;color:' + ink + '">' + esc(props.title) + '</div>' +
      '<div style="font-size:22px;font-weight:700;color:' + ink + '">' + esc(props.amount) + '</div>' +
      '<div style="font-size:12px;color:' + muted + '">状态：' + esc(props.status) + '</div>' +
      '<span data-ctrl="button" data-label="查看明细" data-act="local" style="margin-top:auto;align-self:flex-start;padding:3px 10px;border:1px solid ' + border + ';border-radius:6px;font-size:12px;color:' + ink + ';cursor:pointer">查看明细</span>' +
      '</div>'
  },
}
`

/** 一份「像真实需求」的完整规格：多章节、多页面、弹层、图片、隐藏元素、转场、批注 */
function sampleSpec() {
  const home = defaultPage({ id: 'home', name: '商品列表' })
  const detail = defaultPage({ id: 'detail', name: '商品详情' })
  const modal = defaultPage({ id: 'modal-edit', name: '编辑商品', present: 'modal', width: 520, height: 360 })

  home.elements.push({
    id: 'biz-card',
    kind: 'catalog',
    catalogId: 'comp-biz-card',
    x: 40,
    y: 40,
    w: 360,
    h: 180,
    props: { title: '订单概览', amount: '¥ 12,800', status: '待审批' },
  })
  home.elements.push({
    id: 'btn-detail',
    kind: 'catalog',
    catalogId: 'comp-button',
    x: 420,
    y: 40,
    w: 120,
    h: 36,
    props: { text: '查看详情', tone: 'primary' },
    link: { type: 'page', pageId: 'detail', transition: 'slide-left' },
  })
  home.elements.push(defaultImage({ id: 'logo', src: 'assets/logo.png', x: 40, y: 260, w: 120, h: 80 }))
  home.elements.push({
    id: 'hidden-note',
    kind: 'catalog',
    catalogId: 'comp-button',
    x: 420,
    y: 100,
    w: 160,
    h: 36,
    hidden: true,
    props: { text: '隐藏元素不应导出' },
  })

  detail.elements.push({
    id: 'detail-rule',
    kind: 'catalog',
    catalogId: 'comp-rule',
    x: 40,
    y: 40,
    w: 420,
    h: 80,
    props: { title: '页面规则', text: '库存不足时禁止下单' },
  })
  detail.elements.push({
    id: 'btn-back',
    kind: 'catalog',
    catalogId: 'comp-button',
    x: 40,
    y: 140,
    w: 120,
    h: 36,
    props: { text: '返回' },
    link: { type: 'back' },
  })
  detail.elements.push({
    id: 'btn-edit',
    kind: 'catalog',
    catalogId: 'comp-button',
    x: 180,
    y: 140,
    w: 120,
    h: 36,
    props: { text: '编辑' },
    link: { type: 'page', pageId: 'modal-edit' },
  })

  modal.elements.push({
    id: 'modal-title',
    kind: 'catalog',
    catalogId: 'comp-title',
    x: 20,
    y: 20,
    w: 300,
    h: 40,
    props: { text: '编辑商品', size: 'h3' },
  })

  return {
    meta: { title: '商品中心 <规格> & 交付', version: '1.2.0', author: '产品', updatedAt: '2026-01-01T00:00:00.000Z' },
    sections: [
      {
        id: 's1',
        title: '概述',
        pageIds: ['home', 'detail'],
        markdown: [
          '## 背景',
          '',
          '商品中心统一维护商品资料。',
          '',
          '| 字段 | 说明 |',
          '| --- | --- |',
          '| sku | 商品编码 |',
          '',
          '![logo](assets/logo.png)',
          '',
          '```mermaid',
          'flowchart LR',
          '  A[列表] --> B[详情]',
          '  B --> C[编辑]',
          '```',
        ].join('\n'),
      },
      {
        id: 's2',
        title: '接口说明',
        markdown: [
          '## 查询商品',
          '',
          '```json',
          '{ "sku": "A-001", "stock": 12 }',
          '```',
          '',
          '字符边界：<script> 只是正文，不是可执行脚本。',
        ].join('\n'),
      },
    ],
    prototype: { startPageId: 'home', pages: [home, detail, modal] },
    annotations: [
      { id: 'a1', targetId: 's1', category: 'todo', severity: 'major', status: 'open', text: '章节批注：补充数据口径' },
      { id: 'a2', targetId: 'home', category: 'issue', severity: 'minor', status: 'open', text: '页面批注：列表需要空态' },
      { id: 'a3', targetId: 'btn-detail', category: 'issue', severity: 'blocker', status: 'open', text: '按钮批注：缺少权限校验' },
    ],
  }
}

test('产品验证：真源 → 检查 → 构建 → 交付包 → 原型工程 全链路', async () => {
  const root = tempRoot()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.assetsDir, { recursive: true })
    mkdirSync(workspace.catalogDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'logo.png'), pngBytes())
    writeFileSync(join(workspace.catalogDir, 'comp-biz-card.js'), CUSTOM_COMPONENT)

    const spec = sampleSpec()
    writeWorkspaceSpec(workspace, spec)

    // ---- 1. 真源落盘：spec.json 只存目录，正文一章一份 ----
    const stored = JSON.parse(readFileSync(workspace.specPath, 'utf8'))
    assert.equal(stored.sections.length, 2)
    for (const section of stored.sections) {
      assert.equal('markdown' in section, false, 'spec.json 不得内嵌正文')
      assert.equal(section.file, `docs/${section.id}.md`)
      assert.ok(existsSync(join(workspace.dir, section.file)), `缺少文档 ${section.file}`)
    }
    assert.deepEqual(readdirSync(workspace.docsDir).sort(), ['s1.md', 's2.md'])
    assert.equal(readFileSync(join(workspace.docsDir, 's2.md'), 'utf8'), spec.sections[1].markdown)
    assert.deepEqual(
      toManifest(stored).sections.map((section) => section.file),
      stored.sections.map((section) => section.file),
    )
    const loaded = readWorkspaceSpec(workspace)
    assert.equal(loaded.spec.sections[1].markdown, spec.sections[1].markdown, '读回正文应与文件一致')

    // ---- 2. check 只读 ----
    const checked = await runCheck({ workspace })
    assert.equal(checked.ok, true, JSON.stringify(checked.problems || checked.hardConsistency || []))
    assert.equal(existsSync(workspace.distDir), false, 'check 不得写产物')

    // ---- 3. build：自包含只读页 + 目录 ----
    const built = await runBuild({ workspace })
    assert.equal(built.ok, true)
    assert.equal(built.wrote, true)
    assert.deepEqual(readdirSync(workspace.distDir).sort(), ['spec.html', 'spec.json'])

    const html = readFileSync(built.htmlPath, 'utf8')
    assert.ok(html.includes('商品中心统一维护商品资料'), '文档正文应内嵌')
    assert.ok(html.includes('查询商品'), '独立章节也应内嵌')
    assert.ok(html.includes('订单概览'), '本期自定义组件应被真实渲染')
    assert.ok(html.includes('查看明细'))
    assert.ok(html.includes('data-ctrl="button" data-label="查看明细"'), '自定义组件的控件应带语义标记')
    assert.ok(html.includes('data:image/png;base64,'), '图片应内联为 data URL')
    assert.ok(html.includes('data-transition="slide-left"'), '跳转转场应写入导出页')
    assert.ok(html.includes('md-mermaid'), 'Mermaid 图应渲染为内联 SVG')
    assert.ok(html.includes('章节批注：补充数据口径'))
    assert.ok(html.includes('按钮批注：缺少权限校验'))
    assert.ok(html.includes('data-anno-kind="document"'))
    assert.ok(html.includes('data-anno-kind="prototype"'))
    assert.ok(!html.includes('隐藏元素不应导出'), '隐藏元素不得导出')
    assert.ok(html.includes('&lt;规格&gt;'), '标题里的尖括号必须转义')
    assert.ok(!html.includes('<规格>'), '标题不得原样输出尖括号')
    assert.ok(!html.includes(root), '产物不得出现本机绝对路径')
    assert.equal(/https?:\/\//.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), false, '不得引用外部资源')
    assert.ok(!html.includes('src="assets/logo.png"'), '图片不应保留工作区相对路径')

    const toc = JSON.parse(readFileSync(built.specTocPath, 'utf8'))
    assert.equal(toc.sections.some((section) => 'markdown' in section), false)
    assert.deepEqual(toc.prototype.pages.map((page) => page.id), ['home', 'detail', 'modal-edit'])
    assert.equal(toc.annotations.length, 3)

    // ---- 4. 构建确定性：同一真源两次构建产物一致 ----
    const first = readFileSync(built.htmlPath, 'utf8')
    const again = await runBuild({ workspace })
    assert.equal(again.ok, true)
    const second = readFileSync(again.htmlPath, 'utf8')
    if (second !== first) {
      let at = 0
      while (at < first.length && first[at] === second[at]) at += 1
      assert.fail(`同一真源的构建产物应完全一致，首个差异 @${at}\n第一次: ${JSON.stringify(first.slice(Math.max(0, at - 80), at + 120))}\n第二次: ${JSON.stringify(second.slice(Math.max(0, at - 80), at + 120))}`)
    }

    // ---- 5. 交付包：只读页 + 可再编辑真源（含本期组件） ----
    const bundled = await runExport({ workspace })
    const names = listZipEntries(bundled.buffer)
    assert.deepEqual(names, [...bundled.entries])
    for (const name of ['spec.html', 'spec.json', 'README.md', 'docs/s1.md', 'docs/s2.md', 'assets/logo.png', 'catalog/comp-biz-card.js']) {
      assert.ok(names.includes(name), `交付包缺少 ${name}`)
    }
    assert.equal(names.some((name) => name.startsWith('dist/')), false, '交付包不得包含 dist 副本')
    assert.ok(names.every((name) => !name.includes('..')))
    const bundledHtml = bundled.buffer.toString('utf8')
    assert.ok(bundledHtml.includes('订单概览'))
    assert.ok(!bundledHtml.includes(root))

    // ---- 6. 多页面原型工程：每页一份、真实控件、隐藏不导出 ----
    const project = await runPrototypeExport({ workspace })
    assert.equal(project.ok, true)
    assert.equal(project.wrote, true)
    assert.equal(project.pages, 3)
    const dir = project.projectDir
    for (const rel of [
      'index.html',
      'pages/home.html',
      'pages/detail.html',
      'pages/modal-edit.html',
      'assets/css/base.css',
      'assets/css/prototype.css',
      'assets/css/controls.css',
      'assets/js/pages.js',
      'assets/js/runtime.js',
      'assets/js/main.js',
      'assets/images/logo.png',
    ]) {
      assert.ok(existsSync(join(dir, ...rel.split('/'))), `原型工程缺少 ${rel}`)
    }

    const homeHtml = readFileSync(join(dir, 'pages', 'home.html'), 'utf8')
    assert.ok(homeHtml.includes('订单概览'))
    assert.ok(homeHtml.includes('data-transition="slide-left"'))
    assert.ok(homeHtml.includes('src="../assets/images/logo.png"'), '图片应改为工程内相对路径')
    assert.ok(!homeHtml.includes('隐藏元素不应导出'))
    assert.ok(!homeHtml.includes(root), '原型工程不得泄露本机路径')
    assert.ok(!homeHtml.includes('type="module"'), '必须双击即开（经典脚本）')
    assert.ok(!homeHtml.includes('proto-bar'), '导出页只保留页面本身')

    const runtime = readFileSync(join(dir, 'assets', 'js', 'runtime.js'), 'utf8')
    assert.ok(runtime.includes('window.runPrototype = runPrototype'))
    assert.ok(runtime.includes('playTransition'), '转场运行时应与 spec.html 同源')
    assert.ok(!runtime.includes('export function'))

    const pagesJs = readFileSync(join(dir, 'assets', 'js', 'pages.js'), 'utf8')
    for (const id of ['home', 'detail', 'modal-edit']) assert.ok(pagesJs.includes(`"${id}"`), `页面清单缺少 ${id}`)

    const indexHtml = readFileSync(join(dir, 'index.html'), 'utf8')
    for (const name of ['商品列表', '商品详情', '编辑商品']) assert.ok(indexHtml.includes(name), `索引缺少 ${name}`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
