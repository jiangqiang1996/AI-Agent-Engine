/**
 * 自定义组件脚手架（零依赖）
 *
 * 需求里想用目录中不存在的组件时，先在当前需求工作区的 `catalog/` 下生成本期专用模块，
 * 再在原型里以 `catalog:<id>` 引用即可——内置层与本期目录层会合并，同名 id 由本期覆盖。
 *
 * 生成的模块**自包含**（不 import 技能内部辅助文件），拷走也能单独用。
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** 组件 id 规则：小写 kebab-case，与目录命名一致 */
export const COMPONENT_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

const DEFAULT_GROUP = '本期自定义'

/** 写进 JS 字符串字面量的安全形式（用 JSON 转义，避免引号/反斜杠破坏源码） */
function literal(value) {
  return JSON.stringify(String(value))
}

/** 单行注释里不允许出现注释结束符，否则会提前结束注释 */
function commentSafe(value) {
  return String(value == null ? '' : value).replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ')
}

/** 生成组件模块源码 */
export function componentSource(input = {}) {
  const id = String(input.id || '').trim()
  const name = String(input.name || id).trim() || id
  const group = String(input.group || DEFAULT_GROUP).trim() || DEFAULT_GROUP
  const kind = input.kind === 'chart' ? 'chart' : 'component'
  const width = Number(input.width) > 0 ? Math.round(Number(input.width)) : 320
  const height = Number(input.height) > 0 ? Math.round(Number(input.height)) : 200
  const description = commentSafe(`自定义组件 · ${name}`)

  return [
    '/**',
    ' * ' + description,
    ' *',
    ' * 由技能脚手架生成，可按需改 render / defaultProps / propSchema。',
    ' * 本模块自包含：不依赖技能内部辅助文件，单独拷走也能用。',
    ' */',
    '',
    'function esc(value) {',
    "  return String(value == null ? '' : value)",
    "    .replace(/&/g, '&amp;')",
    "    .replace(/</g, '&lt;')",
    "    .replace(/>/g, '&gt;')",
    '    .replace(/"/g, \'&quot;\')',
    "    .replace(/'/g, '&#39;')",
    '}',
    '',
    '/** 标记可就地改字的文字；编辑态会变成可编辑区域，导出态是普通文本 */',
    'function field(key, value) {',
    '  return \'<span class="cfield" data-prop="\' + esc(key) + \'">\' + esc(value == null ? \'\' : value) + \'</span>\'',
    '}',
    '',
    'export default {',
    '  id: ' + literal(id) + ',',
    '  kind: ' + literal(kind) + ',',
    '  group: ' + literal(group) + ',',
    '  name: ' + literal(name) + ',',
    '  size: { w: ' + width + ', h: ' + height + ' },',
    '  defaultProps: {',
    '    title: ' + literal(name) + ',',
    "    text: '在这里写内容，可在画布上双击就地修改。',",
    '  },',
    '  propSchema: [',
    "    { key: 'title', label: '标题', type: 'text' },",
    "    { key: 'text', label: '正文', type: 'text' },",
    '  ],',
    '  render(props, ctx) {',
    "    const dark = Boolean(ctx && ctx.theme === 'dark')",
    "    const bg = dark ? 'rgba(12,32,54,.72)' : '#ffffff'",
    "    const border = dark ? '1px solid rgba(120,160,220,.24)' : '1px solid #e3e6ec'",
    "    const ink = dark ? '#dbe7f5' : '#1f2430'",
    "    const body = dark ? '#b6cde6' : '#4b5563'",
    '    return (',
    '      \'<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:10px;background:\' + bg + \';border:\' + border + \'">\' +',
    '      \'<div style="font-size:16px;font-weight:600;color:\' + ink + \'">\' + field(\'title\', props.title) + \'</div>\' +',
    '      \'<div style="font-size:13px;line-height:1.6;color:\' + body + \'">\' + field(\'text\', props.text) + \'</div>\' +',
    '      \'</div>\'',
    '    )',
    '  },',
    '}',
    '',
  ].join('\n')
}

/**
 * 在当前需求工作区的 catalog 目录生成组件模块。
 * @param {{dir:string,id:string,name?:string,group?:string,kind?:string,width?:number,height?:number,force?:boolean}} input
 */
export function scaffoldComponent(input = {}) {
  const dir = String(input.dir || '').trim()
  if (!dir) throw new Error('缺少组件目录')
  const id = String(input.id || '').trim()
  if (!COMPONENT_ID_RE.test(id)) {
    throw new Error(`组件 id 必须是小写 kebab-case（如 comp-my-panel），收到：${id || '(空)'}`)
  }
  const file = join(dir, `${id}.js`)
  if (existsSync(file) && !input.force) {
    throw new Error(`组件已存在：${file}（确认覆盖请加 --force）`)
  }
  mkdirSync(dir, { recursive: true })
  const source = componentSource({ ...input, id })
  writeFileSync(file, source, 'utf8')
  return { file, source, id, name: String(input.name || id).trim() || id }
}
