/**
 * 文档存储（零依赖）：一个章节一个 Markdown 文件，spec.json 只存目录。
 *
 * 真源：<工作区>/docs/<章节>.md。spec.json 的章节条目只记 id / title / file / pageIds。
 * 编辑器读取时把文件正文挂回 `markdown`，保存时按章拆分写回；`file` 在内存与磁盘两侧都保留，
 * 保证自定义文件名、改名与再次保存都不会漂移。
 */

import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

import { atomicWriteText, avoidWindowsReservedName, isInside, isInsideReal, parseSpecJson } from './paths.mjs'

/** 文档目录名（相对工作区） */
export const DOCS_DIR_NAME = 'docs'

/** 文档文件名安全化：保留字母/数字/点/下划线/连字符，其余替换为 `-` */
export function docFileName(id) {
  const name = String(id == null ? '' : id)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
    .replace(/[-.]+$/g, '')
  // Windows 设备名（con / aux / lpt1…）带扩展名也不能做文件，统一加后缀避开
  return `${avoidWindowsReservedName(name || 'section', '-doc')}.md`
}

/** 章节正文文件（相对工作区）；显式 file 优先，否则按 id 生成。路径统一用正斜杠。 */
export function sectionDocFile(section) {
  const explicit = section && typeof section.file === 'string' ? section.file.trim() : ''
  if (explicit) return explicit.replace(/\\/g, '/')
  return `${DOCS_DIR_NAME}/${docFileName(section && section.id)}`
}

/**
 * 内存规格 → 磁盘形态：正文拆到 docs/*.md，spec.json 只留目录。
 * 章节已有 `file` 时沿用（保证自定义文件名稳定），否则按 id 生成；同名文件自动加序号。
 * `options.reservedFiles` 是 docs/ 下不属于本规格的现有文件：自动生成的名字避开它们，不覆盖手写文档。
 */
export function splitSpecDocs(spec, options = {}) {
  const manifest = JSON.parse(JSON.stringify(spec || {}))
  const docs = []
  const used = new Set()
  const reserved = new Set(
    (Array.isArray(options.reservedFiles) ? options.reservedFiles : [])
      .map((file) => String(file == null ? '' : file).toLowerCase()),
  )
  manifest.sections = (Array.isArray(manifest.sections) ? manifest.sections : []).map((section) => {
    const entry = { ...section }
    const markdown = typeof entry.markdown === 'string' ? entry.markdown : ''
    delete entry.markdown
    const explicit = typeof entry.file === 'string' && entry.file.trim()
    let file = sectionDocFile(entry)
    const stem = file.replace(/\.md$/i, '')
    let counter = 2
    while (used.has(file.toLowerCase()) || (!explicit && reserved.has(file.toLowerCase()))) {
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
    // 编辑器可以拿空骨架起步；check / build 看到 missingSpec 会阻断，避免交付占位页
    return { spec: makeSkeleton(), warnings: [`未找到 ${workspace.specPath}，已使用空骨架`], missingDocs, missingSpec: true }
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
  // 结构类型错误不能静默当空处理：那会在下一次保存时把坏数据覆盖掉
  if (manifest.sections != null && !Array.isArray(manifest.sections)) throw new Error('spec.json 的 sections 必须是数组')
  if (manifest.annotations != null && !Array.isArray(manifest.annotations)) throw new Error('spec.json 的 annotations 必须是数组')
  if (manifest.prototype != null) {
    if (typeof manifest.prototype !== 'object' || Array.isArray(manifest.prototype)) throw new Error('spec.json 的 prototype 必须是对象')
    if (manifest.prototype.pages != null && !Array.isArray(manifest.prototype.pages)) throw new Error('spec.json 的 prototype.pages 必须是数组')
  }
  const docs = []
  for (const section of Array.isArray(manifest.sections) ? manifest.sections : []) {
    const file = sectionDocFile(section)
    const abs = resolve(workspace.dir, file)
    const inside = isInside(workspace.docsDir, abs)
      && isInsideReal(workspace.dir, abs)
      && isInsideReal(workspace.docsDir, abs)
    if (inside && existsSync(abs)) {
      const info = statSync(abs)
      if (info.isFile()) {
        docs.push({ id: section.id, file, markdown: readFileSync(abs, 'utf8') })
      } else {
        docs.push({ id: section.id, file, markdown: '' })
        missingDocs.push({ id: section.id, file, reason: 'not-file' })
        warnings.push(`文档路径不是文件：${file}`)
      }
    } else {
      docs.push({ id: section.id, file, markdown: '' })
      missingDocs.push({ id: section.id, file, reason: inside ? 'missing' : 'outside' })
      warnings.push(inside ? `缺少文档文件 ${file}，按空正文处理` : `文档路径越界（必须在 docs/ 下）：${file}`)
    }
  }
  return { spec: joinSpecDocs(manifest, docs), warnings, missingDocs, missingSpec: false }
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

/** docs/ 下现有的全部文件（相对工作区、正斜杠） */
function existingDocFiles(workspace) {
  if (!existsSync(workspace.docsDir)) return []
  const out = []
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(relative(workspace.dir, full).split(sep).join('/'))
    }
  }
  visit(workspace.docsDir)
  return out
}

/**
 * 写入工作区规格：docs/*.md 一章一份 + spec.json 目录。
 *
 * - 正文没变就不重写（避免每次自动保存都刷新全部文件 mtime）。
 * - 只删除「上一次被引用、本次不再被引用」且仍位于 docs/ 下的文件；
 *   用户手写在 docs/ 里但未登记进 spec.json 的文件不会被误删。
 */
export function writeWorkspaceSpec(workspace, spec) {
  const previous = referencedDocFiles(workspace)
  const owned = new Set(previous.map((file) => file.toLowerCase()))
  // 现有但不属于本规格的文档是用户手写的：自动文件名避开它们，既不删也不覆盖
  const reservedFiles = existingDocFiles(workspace).filter((file) => !owned.has(file.toLowerCase()))
  const { manifest, docs } = splitSpecDocs(spec, { reservedFiles })
  const keep = new Set()
  for (const doc of docs) {
    const abs = resolve(workspace.dir, doc.file)
    if (!isInside(workspace.dir, abs)) throw new Error(`文档路径越界：${doc.file}`)
    if (!isInside(workspace.docsDir, abs)) throw new Error(`文档必须位于 docs/ 下：${doc.file}`)
    // 路径字面在 docs/ 内还不够：符号链接 / junction 不能把读写带到工作区外
    if (!isInsideReal(workspace.dir, abs) || !isInsideReal(workspace.docsDir, abs)) {
      throw new Error(`文档路径越界（符号链接指向工作区外）：${doc.file}`)
    }
    keep.add(abs.toLowerCase())
    if (existsSync(abs)) {
      const info = statSync(abs)
      if (!info.isFile()) throw new Error(`文档路径不是文件：${doc.file}`)
      if (readFileSync(abs, 'utf8') === doc.markdown) continue
    }
    atomicWriteText(abs, doc.markdown)
  }
  for (const rel of previous) {
    const abs = resolve(workspace.dir, rel)
    if (!isInside(workspace.docsDir, abs)) continue
    // 旧路径也要按真实位置判断：不能顺着符号链接删到工作区外
    if (!isInsideReal(workspace.dir, abs) || !isInsideReal(workspace.docsDir, abs)) continue
    if (keep.has(abs.toLowerCase())) continue
    rmSync(abs, { force: true })
  }
  atomicWriteText(workspace.specPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { specPath: workspace.specPath, docs }
}
