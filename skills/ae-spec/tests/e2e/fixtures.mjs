/**
 * E2E 公共夹具：加载目录、构造元素、构建规格
 */

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { runBuild } from '../../assets/editor-template/lib/build.mjs'
import { loadCatalog, makeCatalogElement } from '../../assets/editor-template/lib/model.mjs'
import { workspaceDirs } from '../../assets/editor-template/lib/paths.mjs'
import { SKILL_DIR } from './helpers.mjs'

/** 加载真实目录，返回构造工具 */
export async function catalogFor() {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog') })
  const model = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'lib', 'model.mjs')).href)

  /**
   * 造一个目录元素。
   * el(catalogId, x, y, props, link, id, extra)
   */
  function el(catalogId, x, y, props = {}, link = null, id = null, extra = {}) {
    const def = catalog.entries.get(catalogId)
    if (!def) throw new Error(`目录里没有 ${catalogId}`)
    return makeCatalogElement(def, {
      id: id || `${catalogId}-${Math.random().toString(36).slice(2, 7)}`,
      x,
      y,
      props,
      link,
      ...extra,
    })
  }

  return { model, catalog, el }
}

/** 构建规格并返回构建结果 */
export const WORK = { slug: 'spec', date: '20260101', name: 'case' }

export function workspaceFor(root) {
  return workspaceDirs(root, WORK)
}

export async function buildSpec(root) {
  return runBuild({ workspace: workspaceFor(root) })
}
