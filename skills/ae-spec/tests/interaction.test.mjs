import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  decodeEntities,
  defaultActionFor,
  matchPageName,
  normalizePageName,
  readAttr,
  wireControls,
} from '../assets/editor-template/src/interaction.js'

const PAGES = [
  { id: 'home', name: '首页' },
  { id: 'users', name: '用户管理' },
  { id: 'user-add', name: '新增用户' },
  { id: 'user-edit', name: '编辑用户' },
  { id: 'role-add', name: '新增角色' },
  { id: 'roles', name: '角色管理页' },
]

test('页面名归一化：忽略空白 / 大小写 / 末尾「页」与括号说明', () => {
  assert.equal(normalizePageName('  用户 管理 页 '), '用户 管理')
  assert.equal(normalizePageName('新增用户（弹窗）'), '新增用户')
  assert.equal(normalizePageName('页'), '页', '全是后缀时保留原文')
})

test('页面名匹配：精确优先，通用后缀次之，唯一包含兜底，歧义不跳', () => {
  assert.equal(matchPageName('用户管理', PAGES), 'users')
  assert.equal(matchPageName('角色管理', PAGES), 'roles', '页面名多一个「页」也能命中')
  assert.equal(matchPageName('新增用户', PAGES), 'user-add')
  assert.equal(matchPageName('首页', PAGES), 'home')
  assert.equal(matchPageName('新增', PAGES), '', '两个候选时宁可不跳')
  assert.equal(matchPageName('不存在', PAGES), '')
})

test('通用动作：返回 / 关闭 / 取消 / 确定 按上下文推断，未知动作不臆造', () => {
  assert.deepEqual(defaultActionFor('← 返回'), { act: 'nav', link: 'back' })
  assert.deepEqual(defaultActionFor('取消'), { act: 'nav', link: 'close' })
  assert.deepEqual(defaultActionFor('确定', { overlay: true }), { act: 'nav', link: 'close' })
  assert.deepEqual(defaultActionFor('确定', { overlay: false }), { act: 'local' })
  assert.deepEqual(defaultActionFor('搜索'), { act: 'local' })
  assert.deepEqual(defaultActionFor('全屏'), { act: 'fullscreen' })
  assert.equal(defaultActionFor('新增'), null)
})

test('属性读取：单引号 / 双引号 / 无引号与实体都支持', () => {
  const attrs = ' data-label="用户 &amp; 角色" data-x=\'1\' data-y=2 data-z '
  assert.equal(readAttr(attrs, 'data-label'), '用户 & 角色')
  assert.equal(readAttr(attrs, 'data-x'), '1')
  assert.equal(readAttr(attrs, 'data-y'), '2')
  assert.equal(readAttr(attrs, 'data-z'), '')
  assert.equal(decodeEntities('&lt;b&gt;&#39;x&#39;&lt;/b&gt;'), "<b>'x'</b>")
})

test('接线：显式目标优先，其次同名热区、页面名、通用动作，剩下的留待提醒', () => {
  const html = [
    '<span data-ctrl="button" data-label="用户管理" data-goto="home">显式</span>',
    '<span data-ctrl="button" data-label="角色管理">页面名</span>',
    '<span data-ctrl="button" data-label="详情">热区</span>',
    '<span data-ctrl="button" data-label="返回">返回</span>',
    '<span data-ctrl="button" data-label="定位">无目标</span>',
  ].join('')
  const out = wireControls(html, PAGES, {
    hotspots: [{ label: '详情', link: { type: 'page', pageId: 'user-edit' } }],
  })
  const controls = out.controls
  assert.equal(controls[0].goto, 'home', '显式目标不被页面名覆盖')
  assert.equal(controls[0].source, 'explicit')
  assert.equal(controls[1].goto, 'roles')
  assert.equal(controls[1].source, 'page-name')
  assert.equal(controls[2].link, 'page:user-edit')
  assert.equal(controls[2].source, 'hotspot')
  assert.equal(controls[3].link, 'back')
  assert.equal(controls[3].source, 'default')
  assert.equal(controls[4].wired, false)
  assert.match(out.html, /data-label="角色管理"[^>]*data-goto="roles"/)
  assert.match(out.html, /data-label="详情"[^>]*data-link="page:user-edit"/)
})

test('接线：弹层里的确定 / 取消默认可关闭，普通页里只做本地反馈', () => {
  const html = '<span data-ctrl="button" data-label="确定">确定</span>'
  const overlay = wireControls(html, [], { overlay: true })
  assert.equal(overlay.controls[0].link, 'close')
  const plain = wireControls(html, [], { overlay: false })
  assert.equal(plain.controls[0].act, 'local')
  assert.equal(plain.controls[0].wired, true)
})

test('接线：元素自身有 link 时，内部控件视为已接线', () => {
  const html = '<span data-ctrl="button" data-label="任意按钮">按钮</span>'
  const out = wireControls(html, [], { elementLink: { type: 'page', pageId: 'home' } })
  assert.equal(out.controls[0].wired, true)
  assert.equal(out.controls[0].source, 'element')
})

test('接线：展开类控件优先展开，不因同名页面被改成跳转', () => {
  const html = '<div data-ctrl="accordion" data-label="用户管理" data-act="toggle" data-toggle="open" data-panel="p1">标题</div><div data-ctrl-panel="p1">正文</div>'
  const out = wireControls(html, PAGES)
  assert.equal(out.controls[0].goto, '')
  assert.equal(out.controls[0].toggle, 'open')
})

test('接线：本地切换（页签 / 折叠 / 菜单互斥）不需要跳转目标', () => {
  const html = '<span data-ctrl="tab" data-label="标签一" data-act="toggle" data-toggle="group" data-toggle-group="tabs" data-active="true">A</span>'
  const out = wireControls(html, [])
  assert.equal(out.controls[0].wired, true)
  assert.equal(out.controls[0].toggle, 'group')
  assert.equal(out.html, html, '已完整的控件保持原样')
})

test('接线：没有标记但带手型的节点自动纳入兜底，不会被漏掉', () => {
  const html = '<span title="裸按钮" style="cursor:pointer">点我</span>'
  const out = wireControls(html, [])
  assert.match(out.html, /data-ctrl="auto"/)
  assert.match(out.html, /data-label="裸按钮"/)
  assert.equal(out.controls[0].kind, 'auto')
  assert.equal(out.controls[0].wired, false, '兜底控件仍应提醒接线')
})

test('接线：没有 data-ctrl 的普通标签一律不动', () => {
  const html = '<div class="x" data-goto="home"><span>普通内容</span></div>'
  const out = wireControls(html, PAGES)
  assert.equal(out.html, html)
  assert.deepEqual(out.controls, [])
})
