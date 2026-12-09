/**
 * 交付包内容与回放测试
 *
 * 交付包不是终点：用户会把它解包放回工作区继续编辑。
 * 这里验证包内条目完整、README 计数正确，并把包解开后真的能重建出同一份规格。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bundleReadme, runExport, walkFiles } from '../assets/editor-template/lib/bundle.mjs'
import { crc32, listZipEntries } from '../assets/editor-template/lib/zip.mjs'
import { readWorkspaceSpec, writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { defaultImage, defaultPage, makeSkeleton } from '../assets/editor-template/lib/model.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'bundle-roundtrip' }

function makeTmp() {
  return mkdtempSync(join(tmpdir(), 'aespec-roundtrip-'))
}

function pngBytes() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  )
}

/**
 * 解出 store 模式的 zip（本技能的打包器不压缩，条目内容原样跟在本地头之后）。
 * 同时用 CRC32 校验每个条目，防止「名字对但内容错」。
 */
function readStoredZip(buffer) {
  const files = new Map()
  let offset = 0
  while (offset + 4 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8)
    assert.equal(method, 0, '只处理 store 模式')
    const crc = buffer.readUInt32LE(offset + 14)
    const size = buffer.readUInt32LE(offset + 18)
    const nameLen = buffer.readUInt16LE(offset + 26)
    const extraLen = buffer.readUInt16LE(offset + 28)
    const name = buffer.subarray(offset + 30, offset + 30 + nameLen).toString('utf8')
    const start = offset + 30 + nameLen + extraLen
    const data = buffer.subarray(start, start + size)
    assert.equal(crc32(data), crc, `${name} 的 CRC 不一致`)
    files.set(name, data)
    offset = start + size
  }
  return files
}

/** 两页 + 两章 + 嵌套素材 + 本期组件的可交付规格 */
function richSpec() {
  const spec = makeSkeleton()
  spec.meta.title = '导出 测试/规格'
  spec.meta.version = '2.1.0'
  spec.meta.updatedAt = '2026-01-01T00:00:00.000Z'
  const home = spec.prototype.pages[0]
  const modal = defaultPage({ id: 'modal-add', name: '新增弹窗', present: 'modal', width: 480, height: 320 })
  home.elements.push(
    { id: 'btn-open', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 100, w: 120, h: 36, props: { text: '新增' }, link: { type: 'page', pageId: 'modal-add' } },
    { id: 'acme-el', kind: 'catalog', catalogId: 'comp-acme', x: 20, y: 160, w: 120, h: 40, props: { text: 'ACME' } },
    defaultImage({ id: 'logo', src: 'assets/logo.png', x: 20, y: 220 }),
  )
  modal.elements.push({ id: 'btn-close', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 20, w: 100, h: 36, props: { text: '关闭' }, link: { type: 'close' } })
  spec.prototype.pages.push(modal)
  spec.sections = [
    { id: 'sec-a', title: '背景', pageIds: [home.id], markdown: '# 背景\n\n目标与范围。\n\n![图标](assets/nested/icon.png)' },
    { id: 'sec-b', title: '流程', markdown: '## 流程\n\n1. 打开弹窗\n2. 关闭' },
  ]
  spec.annotations = [
    { id: 'a1', targetId: 'btn-open', category: 'issue', severity: 'major', status: 'open', text: '按钮文案待确认' },
    { id: 'a2', targetId: 'sec-b', category: 'todo', severity: 'minor', status: 'resolved', text: '流程已确认' },
  ]
  return spec
}

const ACME_MODULE = [
  'export default {',
  "  id: 'comp-acme',",
  "  kind: 'component',",
  "  name: 'Acme 卡片',",
  "  group: '测试分组',",
  '  size: { w: 120, h: 40 },',
  "  defaultProps: { text: 'ACME' },",
  '  render(props) { return `<div class="acme">${props.text || ""}</div>` },',
  '}',
  '',
].join('\n')

async function makeRichWorkspace(root) {
  const workspace = workspaceDirs(root, WORK)
  mkdirSync(join(workspace.assetsDir, 'nested'), { recursive: true })
  writeFileSync(join(workspace.assetsDir, 'logo.png'), pngBytes())
  writeFileSync(join(workspace.assetsDir, 'nested', 'icon.png'), pngBytes())
  mkdirSync(workspace.catalogDir, { recursive: true })
  writeFileSync(join(workspace.catalogDir, 'acme.js'), ACME_MODULE)
  writeWorkspaceSpec(workspace, richSpec())
  return workspace
}

test('交付包内容：多文档 / 嵌套素材 / 本期组件都打进包，README 与规格计数一致', async () => {
  const root = makeTmp()
  try {
    const workspace = await makeRichWorkspace(root)
    const result = await runExport({ workspace })

    assert.match(result.fileName, /^导出-测试-规格-\d{8}\.zip$/, '文件名取自标题并做安全化')
    for (const name of [
      'spec.html',
      'spec.json',
      'README.md',
      'docs/sec-a.md',
      'docs/sec-b.md',
      'assets/logo.png',
      'assets/nested/icon.png',
      'catalog/acme.js',
    ]) {
      assert.ok(result.entries.includes(name), `交付包缺少 ${name}`)
    }
    assert.equal(new Set(result.entries).size, result.entries.length, '条目名不得重复')
    assert.equal(result.entries.some((name) => name.startsWith('dist/')), false)
    assert.equal(result.entries.some((name) => name.includes('.editor')), false)
    assert.equal(result.pages, 2)
    assert.equal(result.docCount, 2)

    const readme = readStoredZip(result.buffer).get('README.md').toString('utf8')
    assert.ok(readme.includes('# 导出 测试/规格 · 交付包'))
    assert.ok(readme.includes('版本：2.1.0'))
    assert.ok(readme.includes('文档：2 篇 Markdown'))
    assert.ok(readme.includes(`原型：${result.pages} 页 / ${result.elements} 个元素`))
    assert.ok(readme.includes(`批注：${result.counts.total} 条`))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('交付包可回放：解包放回工作区后，目录 / 正文 / 原型 / 批注完全一致', async () => {
  const root = makeTmp()
  const restoredRoot = makeTmp()
  try {
    const workspace = await makeRichWorkspace(root)
    const original = readWorkspaceSpec(workspace, makeSkeleton).spec
    const result = await runExport({ workspace })
    const files = readStoredZip(result.buffer)

    const restored = workspaceDirs(restoredRoot, WORK)
    mkdirSync(restored.dir, { recursive: true })
    writeFileSync(restored.specPath, files.get('spec.json'))
    for (const [name, data] of files) {
      if (!name.startsWith('docs/')) continue
      mkdirSync(join(restored.dir, 'docs'), { recursive: true })
      writeFileSync(join(restored.dir, name), data)
    }

    const loaded = readWorkspaceSpec(restored, makeSkeleton)
    assert.deepEqual(loaded.missingDocs, [])
    assert.deepEqual(
      loaded.spec.sections.map((section) => ({ id: section.id, title: section.title, pageIds: section.pageIds, file: section.file, markdown: section.markdown })),
      original.sections.map((section) => ({ id: section.id, title: section.title, pageIds: section.pageIds, file: section.file, markdown: section.markdown })),
    )
    assert.deepEqual(loaded.spec.prototype, original.prototype)
    assert.deepEqual(loaded.spec.annotations, original.annotations)
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(restoredRoot, { recursive: true, force: true })
  }
})

test('walkFiles：缺失目录返回空、按正斜杠相对路径排序、可按名跳过子目录', () => {
  const root = makeTmp()
  try {
    assert.deepEqual(walkFiles(join(root, 'missing')), [])
    assert.deepEqual(walkFiles(null), [])
    mkdirSync(join(root, 'sub'), { recursive: true })
    mkdirSync(join(root, 'skip'), { recursive: true })
    writeFileSync(join(root, 'a.txt'), 'a')
    writeFileSync(join(root, 'sub', 'b.txt'), 'b')
    writeFileSync(join(root, 'skip', 'c.txt'), 'c')
    assert.deepEqual(walkFiles(root), ['a.txt', 'skip/c.txt', 'sub/b.txt'])
    assert.deepEqual(walkFiles(root, { skip: ['skip'] }), ['a.txt', 'sub/b.txt'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('bundleReadme：缺省元信息与空计数也能生成完整说明', () => {
  const readme = bundleReadme({ title: '', version: '', updatedAt: '', pages: 0, elements: 0, counts: null, docs: 0 })
  assert.match(readme, /^# 需求规格 · 交付包/)
  assert.ok(readme.includes('版本：1.0.0'))
  assert.ok(readme.includes('文档：0 篇 Markdown'))
  assert.ok(readme.includes('原型：0 页 / 0 个元素'))
  assert.ok(readme.includes('批注：0 条'))
  assert.ok(readme.includes('## 怎么打开'))
  assert.ok(readme.includes('## 继续编辑'))
})
