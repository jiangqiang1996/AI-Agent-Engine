/**
 * 需求规格检查（只读，不产出任何文件）
 *
 * 读取 <工作区>/spec.json（目录）+ <工作区>/docs/*.md（正文）+ 目录（内置 + 本期），
 * 汇总三类结果：渲染自检、一致性、图片素材。
 */

import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

import { readWorkspaceSpec } from './docs.mjs'
import { isInside, workspaceDirs } from './paths.mjs'
import {
  checkConsistency,
  checkRender,
  collectImageSources,
  isDataUrl,
  loadCatalog,
  makeSkeleton,
  HARD_CONSISTENCY,
} from './model.mjs'

/** 本地图片是否存在且位于工作区之内（相对工作区解析） */
function missingImagesOf(spec, workspace) {
  return collectImageSources(spec).filter((src) => {
    if (isDataUrl(src)) return false
    if (isAbsolute(src)) return true
    const abs = resolve(workspace.dir, src)
    return !isInside(workspace.dir, abs) || !existsSync(abs)
  })
}

/**
 * 检查规格，返回结构化结果（不写盘）。
 * @param {{cwd?:string,slug?:string,date?:string,name?:string,workspace?:object}} opts
 */
export async function runCheck(opts = {}) {
  const workspace = opts.workspace || workspaceDirs(opts.cwd || process.cwd(), {
    slug: opts.slug,
    date: opts.date,
    name: opts.name,
  })

  const warnings = []
  const loaded = readWorkspaceSpec(workspace, makeSkeleton)
  warnings.push(...loaded.warnings)
  const spec = loaded.spec

  const catalog = await loadCatalog({ projectDir: workspace.catalogDir })
  for (const problem of catalog.errors) {
    warnings.push(`目录模块问题 [${problem.layer}/${problem.file}]：${problem.error}`)
  }

  const render = checkRender(spec, catalog.entries)
  for (const problem of render.problems) {
    warnings.push(`渲染自检 [${problem.kind}] 页面 ${problem.pageId} 元素 ${problem.elementId}：${problem.detail}`)
  }
  for (const item of render.interactions || []) {
    warnings.push(`交互提醒 [${item.kind}] 页面 ${item.pageId} 元素 ${item.elementId}：${item.detail}`)
  }

  const consistency = checkConsistency(spec)
  for (const problem of consistency.problems) {
    warnings.push(`一致性 [${problem.kind}] ${problem.detail}`)
  }

  const missingImages = missingImagesOf(spec, workspace)
  for (const src of missingImages) {
    warnings.push(`图片素材缺失或越界：${src}`)
  }
  const missingDocs = loaded.missingDocs || []

  const hardConsistency = consistency.problems.filter((problem) => HARD_CONSISTENCY.has(problem.kind))

  return {
    workspace,
    spec,
    catalog,
    render,
    consistency,
    hardConsistency,
    catalogErrors: catalog.errors,
    missingImages,
    missingDocs,
    warnings,
    ok: render.problems.length === 0
      && missingImages.length === 0
      && missingDocs.length === 0
      && hardConsistency.length === 0,
  }
}
