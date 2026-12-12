import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createZip, crc32, listZipEntries, safeEntryName } from '../assets/editor-template/lib/zip.mjs'
import {
  joinSpecDocs, readWorkspaceSpec, splitSpecDocs, toManifest, writeWorkspaceSpec,
} from '../assets/editor-template/lib/docs.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { makeSkeleton } from '../assets/editor-template/lib/model.mjs'

const WORK = { slug: 'spec', date: '20260101', name: 'archive-edge' }

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'aespec-archive-'))
}

/* ----------------------------- ZIP ----------------------------- */

test('zip：空输入、垃圾数据、重复与不安全条目名', () => {
  const empty = createZip([])
  assert.equal(empty.length, 22, '空包只有 EOCD')
  assert.equal(empty.readUInt32LE(0), 0x06054b50)
  assert.deepEqual(listZipEntries(empty), [])
  assert.deepEqual(listZipEntries(Buffer.from('not a zip')), [])
  assert.deepEqual(createZip(null), empty)

  assert.equal(safeEntryName('///'), '')
  assert.equal(safeEntryName('a//b/./c/../d'), 'a/b/c/d', '只剔除 . 与 .. 段，不解析相对路径')
  assert.equal(safeEntryName('..\\..\\x.txt'), 'x.txt')
  assert.equal(safeEntryName('C:/x.txt'), 'x.txt', '盘符段不能带进 zip 条目')

  assert.throws(() => createZip([
    { name: 'same.txt', data: '1' },
    { name: 'same.txt', data: '2' },
  ]), /重复/, '同名条目解包时会互相覆盖，必须在打包层拦下')
  assert.deepEqual(listZipEntries(createZip([
    { name: 'same.txt', data: '1' },
    { name: '', data: 'skip' },
  ])), ['same.txt'])
})

test('zip：UTF-8 文件名、二进制 CRC 与 DOS 时间字段', () => {
  const binary = Buffer.from([0, 1, 2, 255, 128])
  const date = new Date(2026, 0, 2, 3, 4, 6)
  const zip = createZip([{ name: '中文/目录.txt', data: '内容' }], { date })
  assert.equal(zip.readUInt32LE(0), 0x04034b50)
  assert.equal(zip.readUInt16LE(6), 0x0800, '必须设置 UTF-8 标志位')
  assert.equal(zip.readUInt16LE(10), (3 << 11) | (4 << 5) | 3, 'DOS 时间：时 / 分 / 秒÷2')
  assert.equal(zip.readUInt16LE(12), (46 << 9) | (1 << 5) | 2, 'DOS 日期：年-1980 / 月 / 日')
  assert.deepEqual(listZipEntries(zip), ['中文/目录.txt'])

  const onlyBinary = createZip([{ name: 'data.bin', data: binary }], { date })
  assert.equal(onlyBinary.readUInt32LE(14), crc32(binary), '本地头 CRC 必须与内容一致')
  assert.equal(onlyBinary.readUInt32LE(18), binary.length)
  assert.equal(onlyBinary.readUInt32LE(22), binary.length)
})

/* ----------------------------- 文档存储 ----------------------------- */

test('文档存储：畸形输入安全，目录与正文深拷贝', () => {
  const split = splitSpecDocs(null)
  assert.deepEqual(split.manifest.sections, [])
  assert.deepEqual(split.docs, [])
  assert.deepEqual(splitSpecDocs({ sections: 'bad' }).manifest.sections, [])
  assert.deepEqual(joinSpecDocs(null, null).sections, [])

  const source = { sections: [{ id: 's', title: 'T', markdown: 'M' }] }
  const manifest = toManifest(source)
  manifest.sections[0].title = '改掉'
  assert.equal(source.sections[0].title, 'T', '目录快照不能反向改到内存规格')

  const joined = joinSpecDocs({ sections: [{ id: 's', file: 'docs/custom.md' }] }, [{ file: 'docs/custom.md', markdown: '正文' }])
  assert.equal(joined.sections[0].markdown, '正文')
  assert.equal(joined.sections[0].file, 'docs/custom.md')
})

test('文档存储：同名冲突加序号，删除章节只清理登记过的旧文件', () => {
  const root = tempRoot()
  try {
    const workspace = workspaceDirs(root, WORK)
    writeWorkspaceSpec(workspace, {
      sections: [
        { id: 'A', title: '大写', markdown: 'm1' },
        { id: 'a', title: '小写', markdown: 'm2' },
      ],
    })
    const first = JSON.parse(readFileSync(workspace.specPath, 'utf8'))
    assert.deepEqual(first.sections.map((section) => section.file), ['docs/A.md', 'docs/a-2.md'])

    mkdirSync(workspace.docsDir, { recursive: true })
    writeFileSync(join(workspace.docsDir, 'handwritten.md'), '手写')
    writeWorkspaceSpec(workspace, { sections: [{ ...first.sections[1], markdown: 'm2' }] })
    assert.equal(existsSync(join(workspace.docsDir, 'A.md')), false, '不再登记的旧文件应清理')
    assert.equal(existsSync(join(workspace.docsDir, 'a-2.md')), true, '仍被引用的自定义文件名保持稳定')
    assert.equal(existsSync(join(workspace.docsDir, 'handwritten.md')), true, '手写文件不能误删')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('文档存储：CRLF、长正文与空正文原样往返', () => {
  const root = tempRoot()
  try {
    const workspace = workspaceDirs(root, WORK)
    const long = '第一行\r\n第二行\n\n' + '内容'.repeat(5000)
    writeWorkspaceSpec(workspace, {
      sections: [
        { id: 'long', title: '长', markdown: long },
        { id: 'empty', title: '空', markdown: '' },
      ],
    })
    assert.equal(readFileSync(join(workspace.docsDir, 'long.md'), 'utf8'), long, 'CRLF 不能被转换')
    const loaded = readWorkspaceSpec(workspace, makeSkeleton)
    assert.equal(loaded.spec.sections[0].markdown, long)
    assert.equal(loaded.spec.sections[1].markdown, '')
    assert.deepEqual(loaded.missingDocs, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('文档存储：读取时越出 docs/ 的显式 file 不读、记缺失', () => {
  const root = tempRoot()
  try {
    const workspace = workspaceDirs(root, WORK)
    mkdirSync(workspace.docsDir, { recursive: true })
    writeFileSync(join(workspace.dir, 'outside.md'), '外部内容')
    writeFileSync(workspace.specPath, JSON.stringify({
      sections: [
        { id: 'a', file: 'docs/a.md' },
        { id: 'b', file: '../outside.md' },
      ],
    }))
    writeFileSync(join(workspace.docsDir, 'a.md'), 'A')
    const loaded = readWorkspaceSpec(workspace, makeSkeleton)
    assert.equal(loaded.spec.sections[0].markdown, 'A')
    assert.equal(loaded.spec.sections[1].markdown, '')
    assert.deepEqual(loaded.missingDocs.map((doc) => doc.id), ['b'])
    assert.equal(readFileSync(join(workspace.dir, 'outside.md'), 'utf8'), '外部内容')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
