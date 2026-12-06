/**
 * 编辑器工作区定位（零依赖）
 *
 * 编辑器是项目级工具，固定位于 <项目根>/ae/<slug>/.editor；
 * 当前指向哪个需求工作区由同目录的 .editor.json 决定（只存 date / name）。
 */

import { editorContext } from '../lib/paths.mjs'

export function contextFrom(editorDir) {
  return editorContext(editorDir)
}
