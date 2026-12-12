import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadCatalog } from '../assets/editor-template/lib/model.mjs'
import { badgeHtml, cellHtml, isBlank } from '../assets/editor-template/catalog/_cells.js'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')

const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-branches') })
const entry = (id) => {
  const def = catalog.entries.get(id)
  assert.ok(def, `缺少目录条目 ${id}`)
  return def
}
const render = (id, override = {}, ctx = {}) => {
  const def = entry(id)
  return def.render({ ...JSON.parse(JSON.stringify(def.defaultProps || {})), ...override }, {
    width: def.size.w,
    height: def.size.h,
    theme: 'light',
    ...ctx,
  })
}

test('表格单元格：空值、数组、标签、链接、加粗、纯文本与 JSON 兜底', () => {
  assert.equal(isBlank(null), true)
  assert.equal(isBlank(undefined), true)
  assert.equal(isBlank('   '), true)
  assert.equal(isBlank([]), true)
  assert.equal(isBlank({}), true)
  assert.equal(isBlank(0), false)
  assert.equal(isBlank([1]), false)

  assert.match(cellHtml(null, 'light'), />-</)
  assert.match(cellHtml([{ tag: '成功', tone: 'success' }, { link: '编辑' }], 'light'), /成功/)
  assert.match(cellHtml({ link: '编辑' }, 'light'), /data-ctrl="link" data-label="编辑"/)
  assert.match(cellHtml({ strong: '重点' }, 'light'), /<strong>重点<\/strong>/)
  assert.match(cellHtml({ text: '说明' }, 'light'), /说明/)
  assert.match(cellHtml({ a: 1 }, 'light'), /\{&quot;a&quot;:1\}/)
  assert.match(cellHtml({ tag: '未知', tone: 'nope' }, 'dark'), /未知/)
  assert.match(badgeHtml('T', 'danger', 'dark'), /T<\/span>/)
})

test('签字板：未签名是提示，已签名画出笔迹并可隐藏工具键', () => {
  const empty = render('comp-signature')
  assert.match(empty, /data-prop="hint"/)
  assert.match(empty, /撤销/)

  const signed = render('comp-signature', { signed: true, showTools: false, accent: '#dc2626' })
  assert.match(signed, /<svg/)
  assert.equal((signed.match(/<path /g) || []).length, 2, '两条笔迹')
  assert.match(signed, /stroke="#dc2626"/)
  assert.ok(!signed.includes('撤销'), 'showTools=false 时不渲染工具键')
})

test('步骤条：垂直方向、错误态与描述都渲染', () => {
  const steps = [
    { title: '提交', desc: '完成', state: 'done' },
    { title: '审批', desc: '进行中', state: 'active' },
    { title: '驳回', desc: '有问题', state: 'error' },
    { title: '归档', state: 'pending' },
    { title: '未知', state: 'bogus' },
  ]
  const horizontal = render('comp-steps', { steps })
  const vertical = render('comp-steps', { steps, direction: 'vertical' })
  assert.notEqual(horizontal, vertical)
  for (const html of [horizontal, vertical]) {
    assert.match(html, /✓/, '完成态打勾')
    assert.match(html, /!/, '错误态感叹号')
    assert.match(html, /data-prop="steps\.0\.title"/)
    assert.match(html, /进行中/)
  }
  assert.match(vertical, /min-height:28px/, '垂直步骤应该有连接线')
})

test('地图：区域跳转、内嵌下钻、标题、热力配色与返回按钮初始隐藏', () => {
  const china = render('chart-map', {
    title: '区域分布',
    style: 'heat',
    values: { 广东省: 10 },
    regionLinks: { 北京市: { type: 'page', pageId: 'page-bj' } },
    drill: ['guangdong'],
  })
  assert.match(china, /data-map-template="guangdong"/, '下钻目标应内嵌为 template')
  assert.match(china, /data-drill="guangdong"/, '可下钻区域应带 data-drill')
  assert.match(china, /data-link="page:page-bj"/, 'regionLinks 应转成 data-link')
  assert.match(china, /data-prop="title"/, '标题可就地编辑')
  assert.match(china, /map-drill-back/)

  const province = render('chart-map', { map: 'guangdong', style: 'single', colors: ['#f00', '#0f0'], showLabels: false })
  assert.match(province, /map-drill-back[^>]*hidden/, '初始没有下钻记录时返回按钮隐藏')
  assert.ok(!province.includes('data-map-template="__back"'), '不再预置上级地图模板：返回由运行时栈完成')
  assert.ok(!province.includes('<text'), 'showLabels=false 时不画区域名')

  const palette = render('chart-map', { colors: ['#111111', '#222222'] })
  assert.match(palette, /fill="#111111"/)

  const injected = render('chart-map', {
    colors: ['"><img src=x onerror=alert(1)>'],
    accent: 'red;background:url(https://x)',
  })
  assert.ok(!injected.includes('<img src=x onerror='), '色板不能逃出属性')
  assert.ok(!injected.includes('url(https://x)'), '主色不能带外部请求')
})

test('表单区块：密码 / 日期 / 附件 / 开关 / 单选 / 多选 / 文本域 / 下拉', () => {
  const html = render('comp-form', {
    items: [
      { label: '密码', type: 'password', value: 'secret' },
      { label: '日期', type: 'date', value: '2026-01-01' },
      { label: '附件', type: 'upload' },
      { label: '开关', type: 'switch', value: true },
      { label: '单选', type: 'radio', value: 'A', options: ['A', 'B'] },
      { label: '多选', type: 'checkbox', value: ['A'], options: ['A', 'B'] },
      { label: '备注', type: 'textarea', value: '内容' },
      { label: '下拉', type: 'select', value: 'A', options: ['A', 'B'] },
    ],
    columns: 2,
  })
  for (const text of ['👁', '▦', '⬆', '备注', '内容', '下拉', 'A', 'B']) assert.ok(html.includes(text), `缺少 ${text}`)
  assert.match(html, /background:#3b6ef5/, '开关打开时是主色')
})

test('时间选择器：显示秒时多一列，且选项写入完整时间', () => {
  const html = render('comp-time-picker', { showSeconds: true, value: '08:09:10' })
  assert.match(html, />秒</)
  assert.match(html, /08:09:10/)
  assert.match(html, /data-option-value="11:09:10"/, '点时列应写回完整时间')
})
