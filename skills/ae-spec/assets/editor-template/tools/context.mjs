/**
 * 编辑器工作区定位（零依赖）
 *
 * 编辑器是需求工作区的一部分，位于 <工作区>/.editor；
 * 工作区就是编辑器的父目录，不需要额外配置文件。
 */

import { editorContext } from '../lib/paths.mjs'

export function contextFrom(editorDir) {
  return editorContext(editorDir)
}
