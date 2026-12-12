import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  decodeEntities,
  defaultActionFor,
  escapeAttr,
  matchPageName,
  normalizeLabel,
  normalizePageName,
  readAttr,
  wireControls,
} from '../assets/editor-template/src/interaction.js'
import {
  LINK_TRANSITIONS,
  PAGE_BACKGROUNDS,
  PAGE_PRESENTS,
  PAGE_PRESETS,
  pageBackground,
  pageTheme,
  presetOf,
} from '../assets/editor-template/src/constants.js'
import {
  LINK_TYPES,
  PAGE_PRESENTATIONS,
  normalizeLink,
  normalizePresent,
} from '../assets/editor-template/lib/model.mjs'

const PAGES = [
  { id: 'home', name: '首页' },
  { id: 'users', name: '用户管理' },
  { id: 'user-add', name: '新增用户' },
  { id: 'role-add', name: '新增角色' },
  { id: 'detail', name: '用户管理页' },
]

/* ----------------------------- 属性与文字 ----------------------------- */

test('属性读取：单 / 双 / 无引号、缺省值、实体与特殊字符名', () => {
  const attrs = ' data-a="1 &amp; 2" data-b=\'x\' data-c=plain data-empty data-re[1]="v" '
  assert.equal(readAttr(attrs, 'data-a'), '1 & 2')
  assert.equal(readAttr(attrs, 'data-b'), 'x')
  assert.equal(readAttr(attrs, 'data-c'), 'plain')
  assert.equal(readAttr(attrs, 'data-empty'), '')
  assert.equal(readAttr(attrs, 'missing'), '')
  assert.equal(readAttr(attrs, 'data-re[1]'), 'v', '属性名里的正则元字符必须转义')
  assert.equal(readAttr(null, 'data-a'), '')
})

test('实体与属性转义：只认白名单实体，输出总能安全放进双引号', () => {
  assert.equal(decodeEntities('&amp;&lt;&gt;&quot;&#39;&#x27;&nbsp;'), "&<>\"'' ")
  assert.equal(decodeEntities('&AMP;&unknown;&#x1;'), '&&unknown;&#x1;')
  assert.equal(escapeAttr('a"b<c>d&e'), 'a&quot;b&lt;c&gt;d&amp;e')
  assert.equal(escapeAttr(null), '')
})

test('文字与页面名归一化：空白 / 大小写 / 后缀 / 括号说明', () => {
  assert.equal(normalizeLabel('  A  B  '), 'a b')
  assert.equal(normalizeLabel(null), '')
  assert.equal(normalizePageName('用户 管理 页'), '用户 管理')
  assert.equal(normalizePageName('新增用户（弹窗）'), '新增用户')
  assert.equal(normalizePageName('（只有括号）'), '（只有括号）')
  assert.equal(normalizePageName('页'), '页')
  assert.equal(normalizePageName(''), '')
})

/* ----------------------------- 页面名匹配 ----------------------------- */

test('页面名匹配：id / 名称 / 通用后缀 / 唯一包含，歧义返回空', () => {
  assert.equal(matchPageName('首页', PAGES), 'home')
  assert.equal(matchPageName('用户管理页', PAGES), 'users', '去后缀后精确命中第一个同名页面')
  assert.equal(matchPageName('用户管理（弹窗）', PAGES), 'users')
  assert.equal(matchPageName('HOME', PAGES), 'home', '忽略大小写')
  assert.equal(matchPageName('新增', PAGES), '', '两个候选时宁可不跳')
  assert.equal(matchPageName('新增用户', PAGES), 'user-add')
  assert.equal(matchPageName('users', PAGES), 'users', '可直接命中 id')
  assert.equal(matchPageName('不存在', PAGES), '')
  assert.equal(matchPageName('', PAGES), '')
  assert.equal(matchPageName('首页', null), '')
  assert.equal(matchPageName('首页', [{ name: '首页' }]), '', '没有 id 的页面不参与')
})

test('页面名匹配：包含关系只在唯一候选时成立', () => {
  assert.equal(matchPageName('用户', PAGES), '', '同时包含于「用户管理」与「用户管理页」？精确/包含都可能歧义')
  const unique = [{ id: 'p', name: '订单管理' }]
  assert.equal(matchPageName('订单', unique), 'p')
  assert.equal(matchPageName('订单管理详情', unique), 'p')
})

/* ----------------------------- 通用动作 ----------------------------- */

test('通用动作：返回 / 关闭 / 确认 / 本地 / 全屏，未知不臆造', () => {
  assert.deepEqual(defaultActionFor('← 返回'), { act: 'nav', link: 'back' })
  assert.deepEqual(defaultActionFor('关闭 ×'), { act: 'nav', link: 'close' })
  assert.deepEqual(defaultActionFor('取消'), { act: 'nav', link: 'close' })
  assert.deepEqual(defaultActionFor('确定', { overlay: true }), { act: 'nav', link: 'close' })
  assert.deepEqual(defaultActionFor('确定', { overlay: false }), { act: 'local' })
  assert.deepEqual(defaultActionFor('提交'), { act: 'local' })
  assert.deepEqual(defaultActionFor('保存', { overlay: true }), { act: 'nav', link: 'close' })
  assert.deepEqual(defaultActionFor('重置'), { act: 'local' })
  assert.deepEqual(defaultActionFor('全屏'), { act: 'fullscreen' })
  assert.deepEqual(defaultActionFor('BACK'), { act: 'nav', link: 'back' }, '英文同样归一化')
  assert.equal(defaultActionFor('新增'), null)
  assert.equal(defaultActionFor(''), null)
  assert.deepEqual(defaultActionFor('→ ← + 确定 …'), { act: 'local' }, '两端装饰符号先剥掉再匹配')
  assert.deepEqual(defaultActionFor('×'), { act: 'nav', link: 'close' }, '单独的关闭符号也是关闭')
})

/* ----------------------------- 控件接线 ----------------------------- */

test('接线优先级：显式 > 元素 link > 同名热区 > 页面名 > 通用动作', () => {
  const explicit = wireControls(
    '<span data-ctrl="button" data-label="首页" data-goto="detail">显式</span>',
    PAGES,
    { elementLink: { type: 'page', pageId: 'home' }, hotspots: [{ label: '首页', link: { type: 'page', pageId: 'users' } }] },
  )
  assert.equal(explicit.controls[0].source, 'explicit')
  assert.equal(explicit.controls[0].goto, 'detail', '显式目标不被页面名覆盖')

  const byElement = wireControls(
    '<span data-ctrl="button" data-label="首页">元素 link</span>',
    PAGES,
    { elementLink: { type: 'page', pageId: 'home' }, hotspots: [{ label: '首页', link: { type: 'page', pageId: 'users' } }] },
  )
  assert.equal(byElement.controls[0].source, 'element')
  assert.equal(byElement.controls[0].wired, true)

  const byHotspot = wireControls(
    '<span data-ctrl="button" data-label="详情">热区</span>',
    PAGES,
    { hotspots: [{ label: '详情', link: { type: 'page', pageId: 'detail' } }] },
  )
  assert.equal(byHotspot.controls[0].source, 'hotspot')
  assert.equal(byHotspot.controls[0].link, 'page:detail')

  const byName = wireControls('<span data-ctrl="button" data-label="用户管理">页面名</span>', PAGES)
  assert.equal(byName.controls[0].source, 'page-name')
  assert.equal(byName.controls[0].goto, 'users')

  const byDefault = wireControls('<span data-ctrl="button" data-label="返回">通用动作</span>', PAGES)
  assert.equal(byDefault.controls[0].source, 'default')
  assert.equal(byDefault.controls[0].link, 'back')
})

test('接线：同名热区优先于页面名模糊匹配', () => {
  const out = wireControls('<span data-ctrl="button" data-label="用户管理">菜单</span>', PAGES, {
    hotspots: [{ label: '用户管理', link: { type: 'page', pageId: 'home' } }],
  })
  assert.equal(out.controls[0].source, 'hotspot')
  assert.equal(out.controls[0].link, 'page:home')
  assert.equal(out.controls[0].goto, '', '热区命中后不再按页面名改写成 data-goto')
})

test('接线：热区同名但目标冲突时不接线，交给检查提醒', () => {
  const html = '<span data-ctrl="button" data-label="查看">查看</span>'
  const out = wireControls(html, [], {
    hotspots: [
      { label: '查看', link: { type: 'page', pageId: 'a' } },
      { label: '查看', link: { type: 'page', pageId: 'b' } },
    ],
  })
  assert.equal(out.controls[0].wired, false)
  assert.equal(out.controls[0].link, '')
})

test('接线：展开类控件优先展开，不被同名页面改成跳转', () => {
  const html = '<div data-ctrl="accordion" data-label="首页" data-act="toggle" data-toggle="open" data-panel="p1">标题</div>'
  const out = wireControls(html, PAGES)
  assert.equal(out.controls[0].goto, '')
  assert.equal(out.controls[0].wired, true)
})

test('接线：toggle 控件只按 group 匹配页面名；下钻算已接线，裸 toggle 不算', () => {
  const drilled = wireControls('<path data-ctrl="map-region" data-label="首页" data-act="toggle" data-drill="china"></path>', PAGES)
  assert.equal(drilled.controls[0].goto, '')
  assert.equal(drilled.controls[0].wired, true)

  const bare = wireControls('<span data-ctrl="map-region" data-label="首页" data-act="toggle">x</span>', PAGES)
  assert.equal(bare.controls[0].goto, '')
  assert.equal(bare.controls[0].wired, false, '没有 toggle 模式也没有目标，应该被提醒')
})

test('接线：本地切换 / 本地反馈 / 全屏都算已接线', () => {
  const html = [
    '<span data-ctrl="tab" data-label="A" data-act="toggle" data-toggle="group">A</span>',
    '<span data-ctrl="button" data-label="搜索" data-act="local">搜索</span>',
    '<span data-ctrl="button" data-label="全屏" data-act="fullscreen">全屏</span>',
  ].join('')
  const out = wireControls(html, [])
  assert.deepEqual(out.controls.map((control) => control.wired), [true, true, true])
})

test('接线：无标记的可点节点自动兜底，普通节点一律不动', () => {
  const html = [
    '<button title="裸按钮">点我</button>',
    '<span role="button" aria-label="无障碍按钮">x</span>',
    '<span style="cursor: pointer" title="手型">y</span>',
    '<span data-goto="home">已有目标但没有 ctrl</span>',
    '<div><span>普通内容</span></div>',
    '<br/>',
  ].join('')
  const out = wireControls(html, PAGES)
  assert.match(out.html, /<button title="裸按钮" data-ctrl="auto" data-label="裸按钮">/)
  assert.match(out.html, /role="button" aria-label="无障碍按钮" data-ctrl="auto" data-label="无障碍按钮"/)
  assert.match(out.html, /data-ctrl="auto" data-label="手型"/)
  assert.match(out.html, /<span data-goto="home">已有目标但没有 ctrl<\/span>/, '不替没有语义的节点补 ctrl')
  assert.match(out.html, /<br\/>/)
  assert.equal(out.controls.filter((control) => control.kind === 'auto').length, 3)
})

test('接线：实体标签与嵌套标签都能正确匹配并各自注入', () => {
  const pages = [{ id: 'p1', name: '用户 & 角色' }]
  const html = '<div><span data-ctrl="button" data-label="用户 &amp; 角色">一</span><span data-ctrl="button" data-label="用户 &amp; 角色">二</span></div>'
  const out = wireControls(html, pages)
  assert.equal(out.controls.length, 2)
  assert.equal(out.controls[0].goto, 'p1')
  assert.equal(out.controls[1].goto, 'p1')
  assert.equal((out.html.match(/data-goto="p1"/g) || []).length, 2)
})

test('接线：畸形 HTML 与自闭合标签不破坏输出', () => {
  const malformed = '<span data-ctrl="button" data-label="首页"'
  assert.equal(wireControls(malformed, PAGES).html, malformed)
  assert.equal(wireControls('', PAGES).html, '')
  assert.equal(wireControls(null, PAGES).html, '')
  const selfClosing = '<img data-ctrl="button" data-label="首页" src="x"/>'
  const out = wireControls(selfClosing, PAGES)
  assert.match(out.html, /data-goto="home"/)
  assert.match(out.html, /\/>$/)
})

/* ----------------------------- 常量契约 ----------------------------- */

test('呈现方式 / 链接类型 / 转场：常量与规范化函数一一对应', () => {
  assert.deepEqual(PAGE_PRESENTATIONS, Object.keys(PAGE_PRESENTS))
  assert.deepEqual(LINK_TYPES, ['page', 'back', 'close'])
  for (const present of PAGE_PRESENTATIONS) assert.equal(normalizePresent(present), present)
  assert.equal(normalizePresent('bogus'), 'page')
  assert.equal(normalizePresent(undefined), 'page')
  assert.ok(Object.prototype.hasOwnProperty.call(LINK_TRANSITIONS, ''))
  for (const key of Object.keys(LINK_TRANSITIONS)) {
    assert.equal(typeof key, 'string')
    assert.equal(typeof LINK_TRANSITIONS[key], 'string')
    const link = normalizeLink({ type: 'page', pageId: 'p', transition: key || undefined })
    assert.equal(link.pageId, 'p')
    if (key) assert.equal(link.transition, key)
    else assert.equal(link.transition, undefined)
  }
})

test('页面底色与分辨率预设：标签、主题、尺寸齐全且可反查', () => {
  for (const [key, preset] of Object.entries(PAGE_BACKGROUNDS)) {
    assert.ok(preset.label, `${key} 缺 label`)
    assert.ok(preset.bg, `${key} 缺 bg`)
    assert.ok(['light', 'dark'].includes(preset.theme), `${key} theme 非法`)
    assert.equal(pageBackground({ bg: key }), preset.bg)
    assert.equal(pageTheme({ bg: key }), preset.theme)
  }
  for (const [key, preset] of Object.entries(PAGE_PRESETS)) {
    assert.ok(preset.width > 0 && preset.height > 0, `${key} 尺寸非法`)
    assert.equal(presetOf({ width: preset.width, height: preset.height }), key)
  }
  assert.equal(presetOf(null), '')
  assert.equal(presetOf({ width: 1, height: 2 }), '')
})
