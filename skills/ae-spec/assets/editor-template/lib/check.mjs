/**
 * 需求规格检查（只读，不产出任何文件）
 *
 * 读取 <工作区>/spec.json（目录）+ <工作区>/docs/*.md（正文）+ 目录（内置 + 本期），
 * 汇总三类结果：渲染自检、一致性、图片素材。
 */

import { existsSync } from 'node:fs'

import { readWorkspaceSpec } from './docs.mjs'
import { isInsideReal, workspaceDirs } from './paths.mjs'
import {
  checkConsistency,
  checkRender,
  classifyImageSource,
  collectImageSources,
  loadCatalog,
  makeSkeleton,
  HARD_CONSISTENCY,
} from './model.mjs'

/** 图片源逐项判定：外链 / 绝对路径 / 越界 / 非 assets 目录 / 缺失 / 非图片类型 */
function imageProblemsOf(spec, workspace) {
  return collectImageSources(spec)
    .map((src) => classifyImageSource(src, workspace.dir))
    .filter((info) => !info.ok)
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
  // catalog 会被 Node 直接 import 执行：必须确认真实位置在工作区内
  if (existsSync(workspace.catalogDir) && !isInsideReal(workspace.dir, workspace.catalogDir)) {
    throw new Error(`catalog 指向工作区外：${workspace.catalogDir}`)
  }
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

  const imageProblems = imageProblemsOf(spec, workspace)
  for (const problem of imageProblems) {
    warnings.push(`图片素材不可用：${problem.src}（${problem.reason}）`)
  }
  const missingDocs = loaded.missingDocs || []
  const missingSpec = Boolean(loaded.missingSpec)

  const hardConsistency = consistency.problems.filter((problem) => HARD_CONSISTENCY.has(problem.kind))

  return {
    workspace,
    spec,
    catalog,
    render,
    consistency,
    hardConsistency,
    catalogErrors: catalog.errors,
    imageProblems,
    missingDocs,
    missingSpec,
    warnings,
    ok: render.problems.length === 0
      && imageProblems.length === 0
      && missingDocs.length === 0
      && !missingSpec
      && hardConsistency.length === 0,
  }
}
