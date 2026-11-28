import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS = join(SKILL_DIR, 'scripts')
const zipModule = await import(pathToFileURL(join(SCRIPTS, 'zip.mjs')).href)
const bundleModule = await import(pathToFileURL(join(SCRIPTS, 'export-bundle.mjs')).href)
const model = await import(pathToFileURL(join(SCRIPTS, 'spec-model.mjs')).href)

const { createZip, listZipEntries, crc32, safeEntryName } = zipModule

test('crc32 与标准实现一致', () => {
  // 标准测试向量
  assert.equal(crc32(Buffer.from('abc')).toString(16), '352441c2')
  assert.equal(crc32(Buffer.from('')).toString(16), '0')
  assert.equal(crc32(Buffer.from('123456789')).toString(16), 'cbf43926')
})

test('zip 条目名做目录穿越防护', () => {
  assert.equal(safeEntryName('a/b/c.txt'), 'a/b/c.txt')
  assert.equal(safeEntryName('a\\b\\c.txt'), 'a/b/c.txt')
  assert.equal(safeEntryName('/leading.png'), 'leading.png')
  assert.equal(safeEntryName('../../etc/passwd'), 'etc/passwd')
  assert.equal(safeEntryName('./x/./y.txt'), 'x/y.txt')
})

test('createZip 产出可解析的商店模式 zip', () => {
  const buffer = createZip([
    { name: 'a.txt', data: 'hello' },
    { name: 'deep/dir/b.json', data: '{"k":1}' },
  ])
  assert.equal(buffer.readUInt32LE(0), 0x04034b50, '应以本地文件头开头')
  const names = listZipEntries(buffer)
  assert.deepEqual(names, ['a.txt', 'deep/dir/b.json'])
  assert.ok(buffer.includes(Buffer.from('hello')), '应含文件内容')

  const eocdOffset = buffer.length - 22
  assert.equal(buffer.readUInt32LE(eocdOffset), 0x06054b50, '应以 EOCD 结尾')
  assert.equal(buffer.readUInt16LE(eocdOffset + 10), 2, '中央目录条目数应为 2')
})

test('runExport 打包只读页、规格真源、批注、素材与说明', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bundle-export-'))
  try {
    const page = model.defaultPage({ id: 'p1', name: '首页' })
    const modal = model.defaultPage({ id: 'p2', name: '新增', present: 'modal', width: 600, height: 420 })
    page.elements.push(
      model.makeCatalogElement(
        { id: 'comp-button', size: { w: 100, h: 36 }, defaultProps: { text: '新增' } },
        { id: 'b1', link: { type: 'page', pageId: 'p2' } },
      ),
    )
    modal.elements.push(
      model.makeCatalogElement(
        { id: 'comp-button', size: { w: 100, h: 36 }, defaultProps: { text: '关闭' } },
        { id: 'b2', link: { type: 'close' } },
      ),
    )
    const spec = {
      meta: { title: '导出测试规格', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [{
        id: 's1',
        title: '首页需求',
        pageIds: ['p1', 'p2'],
        markdown: '## 说明\n\n这是文档正文。',
      }],
      prototype: { startPageId: 'p1', pages: [page, modal] },
      annotations: [
        { id: 'a1', scope: 'prototype', targetId: 'b1', category: 'issue', severity: 'minor', status: 'open', text: '测试批注' },
        { id: 'a2', scope: 'prototype', targetId: 'b2', category: 'issue', severity: 'minor', status: 'open', text: '弹窗批注' },
      ],
    }
    const aeDir = join(root, 'ae', 'spec', '20260101', 'case')
    mkdirSync(join(aeDir, 'assets'), { recursive: true })
    writeFileSync(join(aeDir, 'spec.json'), JSON.stringify(spec, null, 2))
    writeFileSync(join(aeDir, 'assets', 'logo.png'), Buffer.from('89504e470d0a1a0a', 'hex'))

    const out = join(aeDir, 'dist', 'pkg.zip')
    const result = await bundleModule.runExport({ cwd: root, date: '20260101', name: 'case', out })

    assert.ok(result.size > 0)
    for (const name of ['spec.html', 'annotations.json', 'annotation-rules.json', 'spec.json', 'README.md', 'assets/logo.png']) {
      assert.ok(result.entries.includes(name), `压缩包应包含 ${name}`)
    }
    assert.equal(result.pages, 2)
    assert.equal(result.elements, 2)
    assert.deepEqual(result.warnings, [])

    // 弹窗页以 data-present 记录呈现方式
    assert.ok(result.buffer.toString('utf8').includes('data-present="modal"'), '只读页应带弹窗呈现信息')

    const names = listZipEntries(result.buffer)
    assert.equal(names.length, result.entries.length)
    assert.ok(names.every((name) => !name.includes('..')), '条目名不得含穿越段')

    // README 是可读说明
    const readme = result.buffer.toString('utf8')
    assert.ok(readme.includes('怎么打开'), 'README 应写明打开方式')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('runExport 在缺少 spec.json 时给出明确错误', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bundle-empty-'))
  try {
    await assert.rejects(
      () => bundleModule.runExport({ cwd: root, build: false }),
      /未找到|spec\.json/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
