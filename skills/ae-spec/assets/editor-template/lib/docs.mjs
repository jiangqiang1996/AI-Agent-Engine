/**
 * 文档存储（零依赖）：一个章节一个 Markdown 文件，spec.json 只存目录。
 *
 * 真源：<工作区>/docs/<章节>.md。spec.json 的章节条目只记 id / title / file / pageIds。
 * 编辑器读取时把文件正文挂回 `markdown`，保存时按章拆分写回；`file` 在内存与磁盘两侧都保留，
 * 保证自定义文件名、改名与再次保存都不会漂移。
 */

import { existsSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

import { atomicWriteText, isInside, parseSpecJson } from './paths.mjs'

/** 文档目录名（相对工作区） */
export const DOCS_DIR_NAME = 'docs'

/** 文档文件名安全化：保留字母/数字/点/下划线/连字符，其余替换为 `-` */
export function docFileName(id) {
  const name = String(id == null ? '' : id)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
  return `${name || 'section'}.md`
}

/** 章节正文文件（相对工作区）；显式 file 优先，否则按 id 生成 */
export function sectionDocFile(section) {
  const explicit = section && typeof section.file === 'string' ? section.file.trim() : ''
  if (explicit) return explicit
  return `${DOCS_DIR_NAME}/${docFileName(section && section.id)}`
}

/**
 * 内存规格 → 磁盘形态：正文拆到 docs/*.md，spec.json 只留目录。
 * 章节已有 `file` 时沿用（保证自定义文件名稳定），否则按 id 生成；同名文件自动加序号。
 */
export function splitSpecDocs(spec) {
  const manifest = JSON.parse(JSON.stringify(spec || {}))
  const docs = []
  const used = new Set()
  manifest.sections = (Array.isArray(manifest.sections) ? manifest.sections : []).map((section) => {
    const entry = { ...section }
    const markdown = typeof entry.markdown === 'string' ? entry.markdown : ''
    delete entry.markdown
    let file = sectionDocFile(entry)
    let stem = file.replace(/\.md$/i, '')
    let counter = 2
    while (used.has(file.toLowerCase())) {
      file = `${stem}-${counter}.md`
      counter += 1
    }
    used.add(file.toLowerCase())
    entry.file = file
    docs.push({ id: entry.id, file, markdown })
    return entry
  })
  return { manifest, docs }
}

/** 磁盘形态 → 内存规格：按 `file` 把 docs/*.md 的正文挂回章节，保留 file。 */
export function joinSpecDocs(manifest, docs = []) {
  const spec = JSON.parse(JSON.stringify(manifest || {}))
  const list = Array.isArray(docs) ? docs : []
  const byFile = new Map(list.map((doc) => [doc.file, String(doc.markdown == null ? '' : doc.markdown)]))
  spec.sections = (Array.isArray(spec.sections) ? spec.sections : []).map((section) => {
    const entry = { ...section }
    const file = sectionDocFile(entry)
    entry.file = file
    entry.markdown = byFile.has(file) ? byFile.get(file) : ''
    return entry
  })
  return spec
}

/** 只保留目录的规格快照（供 dist/spec.json 与交付包使用） */
export function toManifest(spec) {
  return splitSpecDocs(spec).manifest
}

/**
 * 读取工作区规格：spec.json（目录）+ docs/*.md（正文）。
 * spec.json 缺失时返回空骨架（不落盘）。
 */
export function readWorkspaceSpec(workspace, makeSkeleton) {
  const warnings = []
  const missingDocs = []
  if (!existsSync(workspace.specPath)) {
    return { spec: makeSkeleton(), warnings: [`未找到 ${workspace.specPath}，已使用空骨架`], missingDocs }
  }
  let manifest
  try {
    manifest = parseSpecJson(readFileSync(workspace.specPath, 'utf8'))
  } catch (error) {
    throw new Error(`spec.json 不是合法 JSON：${error.message}`)
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('spec.json 必须是 JSON 对象')
  }
  const docs = []
  for (const section of Array.isArray(manifest.sections) ? manifest.sections : []) {
    const file = sectionDocFile(section)
    const abs = resolve(workspace.dir, file)
    if (isInside(workspace.docsDir, abs) && existsSync(abs)) {
      docs.push({ id: section.id, file, markdown: readFileSync(abs, 'utf8') })
    } else {
      docs.push({ id: section.id, file, markdown: '' })
      missingDocs.push({ id: section.id, file })
      warnings.push(`缺少文档文件 ${file}，按空正文处理`)
    }
  }
  return { spec: joinSpecDocs(manifest, docs), warnings, missingDocs }
}

/** 上一次 spec.json 里登记过的文档路径（用于只清理「本次不再引用」的旧文件） */
function referencedDocFiles(workspace) {
  if (!existsSync(workspace.specPath)) return []
  try {
    const manifest = parseSpecJson(readFileSync(workspace.specPath, 'utf8'))
    return (Array.isArray(manifest.sections) ? manifest.sections : []).map((section) => sectionDocFile(section))
  } catch {
    return []
  }
}

/**
 * 写入工作区规格：docs/*.md 一章一份 + spec.json 目录。
 *
 * - 正文没变就不重写（避免每次自动保存都刷新全部文件 mtime）。
 * - 只删除「上一次被引用、本次不再被引用」且仍位于 docs/ 下的文件；
 *   用户手写在 docs/ 里但未登记进 spec.json 的文件不会被误删。
 */
export function writeWorkspaceSpec(workspace, spec) {
  const { manifest, docs } = splitSpecDocs(spec)
  const previous = referencedDocFiles(workspace)
  const keep = new Set()
  for (const doc of docs) {
    const abs = resolve(workspace.dir, doc.file)
    if (!isInside(workspace.dir, abs)) throw new Error(`文档路径越界：${doc.file}`)
    if (!isInside(workspace.docsDir, abs)) throw new Error(`文档必须位于 docs/ 下：${doc.file}`)
    keep.add(abs.toLowerCase())
    if (existsSync(abs) && readFileSync(abs, 'utf8') === doc.markdown) continue
    atomicWriteText(abs, doc.markdown)
  }
  for (const rel of previous) {
    const abs = resolve(workspace.dir, rel)
    if (!isInside(workspace.docsDir, abs)) continue
    if (keep.has(abs.toLowerCase())) continue
    rmSync(abs, { force: true })
  }
  atomicWriteText(workspace.specPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { specPath: workspace.specPath, docs }
}
