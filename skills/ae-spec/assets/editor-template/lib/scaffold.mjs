/**
 * 自定义组件脚手架（零依赖）
 *
 * 需求里想用目录中不存在的组件时，先在当前需求工作区的 `catalog/` 下生成本期专用模块，
 * 再在原型里以 `catalogId` 引用即可——内置层与本期目录层会合并，同名 id 由本期覆盖。
 *
 * 生成的模块**自包含**（不 import 技能内部辅助文件），并自带最基本的合规骨架：
 * 主题适配、可编辑文字、带语义标记的可点按钮、防御式 props 处理。
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { ensureEsmPackage, isWindowsReservedName } from './paths.mjs'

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

  return [
    '/**',
    ' * ' + commentSafe(`自定义组件 · ${name}`),
    ' *',
    ' * 由技能脚手架生成：自带主题适配、可编辑文字与语义控件标记，可按需改 render / defaultProps / propSchema。',
    ' * 本模块自包含：不依赖技能内部辅助文件，单独拷走也能用。',
    ' *',
    ' * 约定：',
    ' *   field(key, value)          标记可就地改字的文字（键与 propSchema 对齐）',
    ' *   ctrl(kind, label, options) 标记菜单 / 按钮 / 页签等可交互子部件',
    ' *   render 返回 HTML 或 SVG 字符串，必须占满元素框并跟随 ctx.theme 配色。',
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
    '/** 语义控件标记：导出运行时会为它绑定点击 / 键盘与本地状态 */',
    'function ctrl(kind, label, options) {',
    '  const o = options || {}',
    '  const attrs = [\'data-ctrl="\' + esc(kind || \'button\') + \'"\', \'data-label="\' + esc(label == null ? \'\' : label) + \'"\']',
    "  if (o.act) attrs.push('data-act=\"' + esc(o.act) + '\"')",
    "  if (o.page) attrs.push('data-goto=\"' + esc(o.page) + '\"')",
    "  return attrs.join(' ')",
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
    "    subtitle: '在这里写一行说明，可在画布上双击就地修改。',",
    "    items: [{ label: '主操作' }, { label: '次操作' }],",
    "    tone: 'primary',",
    '  },',
    '  propSchema: [',
    "    { key: 'title', label: '标题', type: 'text' },",
    "    { key: 'subtitle', label: '说明', type: 'text' },",
    "    { key: 'items', label: '操作项', type: 'list', addLabel: '＋ 添加操作项', item: {",
    "      type: 'object',",
    "      fields: [",
    "        { key: 'label', label: '文字', type: 'text' },",
    '      ],',
    '    } },',
    "    { key: 'tone', label: '色调', type: 'select', options: ['primary', 'neutral'] },",
    '  ],',
    '  render(props, ctx) {',
    '    const p = props || {}',
    "    const dark = Boolean(ctx && ctx.theme === 'dark')",
    "    const bg = dark ? 'rgba(12,32,54,.72)' : '#ffffff'",
    "    const line = dark ? 'rgba(120,160,220,.24)' : '#e3e6ec'",
    "    const ink = dark ? '#dbe7f5' : '#1f2430'",
    "    const body = dark ? '#b6cde6' : '#4b5563'",
    "    const accent = p.tone === 'neutral' ? (dark ? '#94a3b8' : '#52606d') : (dark ? '#7dd3fc' : '#3b6ef5')",
    '    const items = Array.isArray(p.items) ? p.items : []',
    '    const actions = items.map(function (item, index) {',
    "      const label = item && (item.label || item.text) ? String(item.label || item.text) : '操作 ' + (index + 1)",
    "      return '<span ' + ctrl('button', label, { act: 'local' }) + ' style=\"display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:6px;border:1px solid ' + line + ';color:' + accent + ';font-size:12px;cursor:pointer\">' + esc(label) + '</span>'",
    '    }).join(\'\')',
    '    return (',
    '      \'<div style="width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:10px;background:\' + bg + \';border:1px solid \' + line + \'">\' +',
    '      \'<div style="font-size:16px;font-weight:600;color:\' + ink + \'">\' + field(\'title\', p.title) + \'</div>\' +',
    '      \'<div style="font-size:13px;line-height:1.6;color:\' + body + \'">\' + field(\'subtitle\', p.subtitle) + \'</div>\' +',
    '      \'<div style="margin-top:auto;display:flex;gap:8px;flex-wrap:wrap">\' + actions + \'</div>\' +',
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
  if (id.length > 64) {
    throw new Error(`组件 id 不能超过 64 字符：${id}`)
  }
  if (isWindowsReservedName(id)) {
    throw new Error(`组件 id 不能是 Windows 保留设备名：${id}`)
  }
  const kind = input.kind == null ? 'component' : input.kind
  if (kind !== 'chart' && kind !== 'component') {
    throw new Error(`组件 kind 必须是 chart 或 component，收到：${kind}`)
  }
  for (const [field, value] of [['width', input.width], ['height', input.height]]) {
    if (value == null) continue
    const number = Number(value)
    if (!Number.isFinite(number) || number <= 0) throw new Error(`${field} 必须是正数，收到：${value}`)
  }
  const file = join(dir, `${id}.js`)
  if (existsSync(file) && !input.force) {
    throw new Error(`组件已存在：${file}（确认覆盖请加 --force）`)
  }
  mkdirSync(dir, { recursive: true })
  // 手写 / 旧工作区可能还没有 ESM 标记：生成组件时补齐，保证 Node 与浏览器解析一致
  ensureEsmPackage(dir)
  const source = componentSource({ ...input, id, kind })
  writeFileSync(file, source, 'utf8')
  return { file, source, id, name: String(input.name || id).trim() || id }
}
