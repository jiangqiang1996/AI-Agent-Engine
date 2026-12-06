/**
 * 静态导出（零依赖）
 *
 * 产出严格限定为两个文件：
 *   <工作区>/dist/spec.html   自包含只读页面（原型 + 文档正文 + 批注 + 图片全部内嵌）
 *   <工作区>/dist/spec.json   目录（元信息 + 章节清单 + 原型 + 批注，不含正文）
 *
 * 检查未通过时不写任何产物：交付目录里不会出现「能被误当成成品」的半成品。
 */

import { rmSync } from 'node:fs'
import { join } from 'node:path'

import { runCheck } from './check.mjs'
import { toManifest } from './docs.mjs'
import { buildAnnotations, inlineSpecImages } from './model.mjs'
import { atomicWriteText } from './paths.mjs'
import { renderStaticHtml } from './static.mjs'

/**
 * 构建静态导出（检查 + 渲染 + 写盘）。
 * @param {{cwd?:string,slug?:string,date?:string,name?:string,workspace?:object}} opts
 */
export async function runBuild(opts = {}) {
  const checked = await runCheck(opts)
  const workspace = checked.workspace
  const htmlPath = join(workspace.distDir, 'spec.html')
  const specTocPath = join(workspace.distDir, 'spec.json')
  const docCount = Array.isArray(checked.spec.sections) ? checked.spec.sections.length : 0

  if (!checked.ok) {
    return {
      ...checked,
      wrote: false,
      htmlPath,
      specTocPath,
      docCount,
      inlinedImages: 0,
    }
  }

  const inlined = inlineSpecImages(checked.spec, workspace.dir)
  atomicWriteText(htmlPath, renderStaticHtml(inlined.spec, { catalog: checked.catalog.entries }))
  atomicWriteText(specTocPath, `${JSON.stringify(toManifest(checked.spec), null, 2)}\n`)
  // 旧结构（dist/docs 副本）不再产出；构建一次就把 dist 收敛到唯一形态
  rmSync(join(workspace.distDir, 'docs'), { recursive: true, force: true })

  return {
    ...checked,
    wrote: true,
    htmlPath,
    specTocPath,
    docCount,
    inlinedImages: inlined.inlined,
    counts: buildAnnotations(checked.spec).counts,
  }
}
