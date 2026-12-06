import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createZip, crc32, listZipEntries, safeEntryName } from '../assets/editor-template/lib/zip.mjs'
import { runExport } from '../assets/editor-template/lib/bundle.mjs'
import {
  defaultImage,
  defaultPage,
  makeCatalogElement,
} from '../assets/editor-template/lib/model.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { writeWorkspaceSpec } from '../assets/editor-template/lib/docs.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'case' }

test('crc32 与标准实现一致', () => {
  assert.equal(crc32(Buffer.from('abc')).toString(16), '352441c2')
  assert.equal(crc32(Buffer.from('')).toString(16), '0')
  assert.equal(crc32(Buffer.from('123456789')).toString(16), 'cbf43926')
})

test('zip 条目名做目录穿越防护', () => {
  assert.equal(safeEntryName('a/b/c.txt'), 'a/b/c.txt')
  assert.equal(safeEntryName('a\\b\\c.txt'), 'a/b/c.txt')
  assert.equal(safeEntryName('../../etc/passwd'), 'etc/passwd')
  assert.equal(safeEntryName('./x/./y.txt'), 'x/y.txt')
})

test('createZip 产出可解析的商店模式 zip', () => {
  const buffer = createZip([
    { name: 'a.txt', data: 'hello' },
    { name: 'deep/dir/b.json', data: '{"k":1}' },
  ])
  assert.equal(buffer.readUInt32LE(0), 0x04034b50)
  assert.deepEqual(listZipEntries(buffer), ['a.txt', 'deep/dir/b.json'])
  const eocdOffset = buffer.length - 22
  assert.equal(buffer.readUInt32LE(eocdOffset), 0x06054b50)
  assert.equal(buffer.readUInt16LE(eocdOffset + 10), 2)
})

test('runExport：包内是「只读页 + 可再编辑真源」，不含 dist/docs 副本', async () => {
  const root = mkdtempSync(join(tmpdir(), 'aespec-bundle-'))
  try {
    const workspace = workspaceDirs(root, WORK)
    const page = defaultPage({ id: 'p1', name: '首页' })
    const modal = defaultPage({ id: 'p2', name: '新增', present: 'modal', width: 600, height: 420 })
    page.elements.push(
      makeCatalogElement({ id: 'comp-button', size: { w: 100, h: 36 }, defaultProps: { text: '新增' } }, { id: 'b1', link: { type: 'page', pageId: 'p2' } }),
      { id: 'rule', kind: 'catalog', catalogId: 'comp-rule', x: 10, y: 60, w: 300, h: 60, props: { title: '规则', text: '必填' } },
      defaultImage({ id: 'logo', src: 'assets/logo.png' }),
    )
    modal.elements.push(
      makeCatalogElement({ id: 'comp-button', size: { w: 100, h: 36 }, defaultProps: { text: '关闭' } }, { id: 'b2', link: { type: 'close' } }),
    )
    const spec = {
      meta: { title: '导出测试规格', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [{ id: 's1', title: '首页需求', pageIds: ['p1', 'p2'], markdown: '## 说明\n\n这是文档正文。' }],
      prototype: { startPageId: 'p1', pages: [page, modal] },
      annotations: [
        { id: 'a1', targetId: 'b1', category: 'issue', severity: 'minor', status: 'open', text: '测试批注' },
        { id: 'a2', targetId: 'b2', category: 'issue', severity: 'minor', status: 'open', text: '弹窗批注' },
      ],
    }
    mkdirSync(workspace.assetsDir, { recursive: true })
    writeFileSync(join(workspace.assetsDir, 'logo.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
    writeWorkspaceSpec(workspace, spec)

    const result = await runExport({ workspace })
    assert.ok(result.size > 0)
    for (const name of ['spec.html', 'spec.json', 'README.md', 'docs/s1.md', 'assets/logo.png']) {
      assert.ok(result.entries.includes(name), `压缩包应包含 ${name}`)
    }
    assert.equal(result.entries.some((name) => name.startsWith('docs/') && name.endsWith('.md')), true)
    assert.equal(result.entries.includes('docs/outline.json'), false)
    assert.equal(result.entries.includes('annotations.json'), false)
    assert.equal(result.entries.some((name) => name.startsWith('dist/')), false)

    assert.equal(result.pages, 2)
    assert.equal(result.elements, 4)
    assert.equal(result.docCount, 1)

    const html = result.buffer.toString('utf8')
    assert.ok(html.includes('这是文档正文'), 'spec.html 应内嵌文档正文')
    assert.ok(html.includes('data-present="modal"'))
    assert.ok(html.includes('data:image/png;base64,'), 'spec.html 内图片应内联')
    assert.ok(html.includes('怎么打开'), 'README 应写明打开方式')

    const names = listZipEntries(result.buffer)
    assert.equal(names.length, result.entries.length)
    assert.ok(names.every((name) => !name.includes('..')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runExport：缺 spec.json / 检查未通过时都不产出压缩包', async () => {
  const root = mkdtempSync(join(tmpdir(), 'aespec-bundle-empty-'))
  try {
    const workspace = workspaceDirs(root, WORK)
    await assert.rejects(() => runExport({ workspace }), /未找到|spec\.json/)

    const spec = {
      meta: {},
      sections: [{ id: 's1', title: 'A', markdown: '' }],
      prototype: {
        startPageId: 'p1',
        pages: [{ id: 'p1', name: '页', width: 400, height: 300, elements: [defaultImage({ id: 'i', src: 'assets/missing.png' })] }],
      },
      annotations: [],
    }
    writeWorkspaceSpec(workspace, spec)
    await assert.rejects(() => runExport({ workspace }), /检查未通过/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
