/**
 * 导出页 E2E：真实浏览器验证原型交互
 *
 * 覆盖：原型跳转、弹窗、左右抽屉、返回、关闭、地图下钻、区域跳转、
 *       热区交互、视图切换、批注过滤、全屏预览、移动端分辨率适配。
 *
 * 找不到 Chromium 时整组 skip，并给出原因（不假装通过）。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

import { catalogFor, workspaceFor } from './fixtures.mjs'
import { buildSpec } from './fixtures.mjs'
import { chromiumPath, launchBrowser, makeProject, waitFor } from './helpers.mjs'

const HAS_BROWSER = Boolean(chromiumPath())
/** node:test 会把任何 truthy 的 skip 值当作跳过；只有 undefined 才真正执行 */
const SKIP = HAS_BROWSER ? undefined : '本机没有 Chromium 内核浏览器（Edge/Chrome），跳过浏览器 E2E'

/** 统一准备：建项目 → 构建 → 以 file:// 打开自包含页面 → 起浏览器。
 *  任何一步失败都就地释放已占用的资源，避免残留浏览器导致测试挂住。 */
async function openApp(t, specFactory) {
  const project = makeProject()
  let browser = null

  const teardown = async () => {
    if (browser) {
      try {
        await browser.close()
      } catch {
        /* 关闭失败不掩盖原始错误 */
      }
      browser = null
    }
    project.cleanup()
  }

  try {
    const spec = await specFactory(project.root)
    const model = await import('../../assets/editor-template/lib/docs.mjs')
    model.writeWorkspaceSpec(workspaceFor(project.root), spec)
    const result = await buildSpec(project.root)
    assert.equal(result.render.problems.length, 0, '构建期渲染自检应为 0 问题')
    assert.equal(result.ok, true, '构建检查应通过')

    browser = await launchBrowser()
    await browser.goto(pathToFileURL(result.htmlPath).href)
    t.after(teardown)
    return { browser, url: pathToFileURL(result.htmlPath).href, result }
  } catch (error) {
    await teardown()
    throw error
  }
}

test('E2E：原型页签切换、点击跳转、返回', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const home = model.defaultPage({ id: 'home', name: '首页' })
    const list = model.defaultPage({ id: 'list', name: '列表' })
    home.elements.push(el('comp-button', 40, 40, { text: '去列表' }, { type: 'page', pageId: 'list' }, 'btn-go'))
    list.elements.push(el('comp-button', 40, 40, { text: '返回' }, { type: 'back' }, 'btn-back'))
    return {
      meta: { title: 'E2E 跳转', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, list] },
      annotations: [],
    }
  })

  // 起始页正确
  const start = await browser.evaluate(
    '[...document.querySelectorAll(".proto-page.active")].map(p => p.getAttribute("data-page"))',
  )
  assert.deepEqual(start, ['home'], '起始页应为 home')

  // 真实鼠标点击跳转
  await browser.clickAt('#btn-go')
  const afterClick = await browser.evaluate(
    '[...document.querySelectorAll(".proto-page.active")].map(p => p.getAttribute("data-page"))',
  )
  assert.deepEqual(afterClick, ['list'], '点击后应切到 list')

  // 返回上一页
  await browser.clickAt('#btn-back')
  const afterBack = await browser.evaluate(
    '[...document.querySelectorAll(".proto-page.active")].map(p => p.getAttribute("data-page"))',
  )
  assert.deepEqual(afterBack, ['home'], '返回后应回到 home')
})

test('E2E：原型内与页面名一致的文字可直接点击跳转，显式交互优先', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const home = model.defaultPage({ id: 'home', name: '首页' })
    const users = model.defaultPage({ id: 'users', name: '用户管理' })
    const roles = model.defaultPage({ id: 'roles', name: '角色管理' })
    home.elements.push(
      el('comp-sidenav', 20, 20, { title: '菜单', items: [{ label: '用户管理' }, { label: '角色管理' }] }, null, 'menu'),
    )
    // 文字同样是「角色管理」，但显式配置了跳转：必须听显式配置的
    home.elements.push(el('comp-button', 260, 20, { text: '角色管理' }, { type: 'page', pageId: 'users' }, 'explicit'))
    users.elements.push(el('comp-button', 20, 20, { text: '返回' }, { type: 'back' }, 'back-home'))
    return {
      meta: { title: 'E2E 按名跳转', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, users, roles] },
      annotations: [],
    }
  })

  const activePage = () => browser.evaluate(
    '(document.querySelector(".proto-page.active") || {}).getAttribute ? document.querySelector(".proto-page.active").getAttribute("data-page") : ""',
  )

  // 左侧菜单「用户管理」→ 同名页面
  await browser.clickAt('#menu [data-prop="items.0.label"]')
  assert.equal(await activePage(), 'users', '菜单名与页面名一致时应跳转')

  // 返回首页
  await browser.clickAt('#back-home')
  assert.equal(await activePage(), 'home')

  // 显式跳转优先于同名匹配
  await browser.clickAt('#explicit')
  assert.equal(await activePage(), 'users', '显式跳转应优先于按名匹配')
})

test('E2E：热区错位时以热区下真正的菜单语义为准，普通热区仍生效', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const home = model.defaultPage({ id: 'home', name: '页面甲' })
    const one = model.defaultPage({ id: 'menu-a', name: '页面乙' })
    const two = model.defaultPage({ id: 'menu-b', name: '页面丙' })
    home.elements.push(
      el('screen-shell', 0, 0, {
        brand: '示例后台',
        menus: [
          { label: '菜单甲', page: 'menu-a' },
          { label: '菜单乙', page: 'menu-b' },
        ],
      }, null, 'shell', {
        // 盖住整个菜单、却指向「菜单甲」：模拟按坐标摆放的热区随字号 / 行高错位
        hotspots: [{ id: 'hs-drift', label: '错位热区', x: 0, y: 0, w: 200, h: 500, link: { type: 'page', pageId: 'menu-a' } }],
      }),
    )
    one.elements.push(el('comp-title', 20, 20, { text: '页面乙标题' }, null, 'one-title'))
    two.elements.push(el('comp-title', 20, 20, { text: '页面丙标题' }, null, 'two-title'))
    return {
      meta: { title: 'E2E 热区错位', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, one, two] },
      annotations: [],
    }
  })

  const activePage = () => browser.evaluate(
    '(document.querySelector(".proto-page.active") || {}).getAttribute ? document.querySelector(".proto-page.active").getAttribute("data-page") : ""',
  )

  // 点在「菜单乙」行中心：热区压着它但指向菜单甲，应以菜单自己的跳转为准
  const rowPoint = await browser.evaluate(`
    (() => {
      const r = document.querySelector('#shell [data-goto="menu-b"]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `)
  await browser.clickPoint(rowPoint.x, rowPoint.y)
  assert.equal(await activePage(), 'menu-b', '热区错位时不应把菜单带去别的页面')

  // 回到起始页，再点热区内没有语义目标的空白处：热区自己的跳转仍要生效
  await browser.evaluate('document.querySelector("[data-proto-reset]").click()')
  assert.equal(await activePage(), 'home')
  const blankPoint = await browser.evaluate(`
    (() => {
      const r = document.querySelector('#shell .hotspot').getBoundingClientRect();
      return { x: r.x + 20, y: r.y + r.height * 0.8 };
    })()
  `)
  await browser.clickPoint(blankPoint.x, blankPoint.y)
  assert.equal(await activePage(), 'menu-a', '没有语义目标的普通热区应保持原有跳转')
})

test('E2E：顶部菜单热区错位时按点击处的文字找回对应热区', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const home = model.defaultPage({ id: 'home', name: '页面甲' })
    const second = model.defaultPage({ id: 'page-b', name: '页面乙' })
    const third = model.defaultPage({ id: 'page-c', name: '页面丙' })
    const items = ['菜单甲', '菜单乙', '菜单丙']
    // 页面甲：一个大热区盖住整条顶部栏，却标着「菜单甲」
    home.elements.push(
      el('comp-topbar', 0, 0, { title: '示例站点', items }, null, 'topbar-a', {
        w: 1440,
        h: 56,
        hotspots: [
          { id: 'hs-top', label: '菜单甲', x: 0, y: 0, w: 1440, h: 56, link: { type: 'page', pageId: 'home' } },
          { id: 'hs-b', label: '菜单乙', x: 400, y: 0, w: 40, h: 20, link: { type: 'page', pageId: 'page-b' } },
        ],
      }),
    )
    // 页面乙：热区全部挤在最左边，文字处一个热区都没有（更严重的错位）
    second.elements.push(
      el('comp-topbar', 0, 0, { title: '示例站点', items }, null, 'topbar-b', {
        w: 1440,
        h: 56,
        hotspots: [
          { id: 'hs-a2', label: '菜单甲', x: 0, y: 0, w: 30, h: 20, link: { type: 'page', pageId: 'home' } },
          { id: 'hs-b2', label: '菜单乙', x: 40, y: 0, w: 30, h: 20, link: { type: 'page', pageId: 'page-b' } },
          { id: 'hs-c', label: '菜单丙', x: 80, y: 0, w: 30, h: 20, link: { type: 'page', pageId: 'page-c' } },
        ],
      }),
    )
    third.elements.push(el('comp-title', 20, 20, { text: '页面丙标题' }, null, 'third-title'))
    return {
      meta: { title: 'E2E 顶部菜单错位', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, second, third] },
      annotations: [],
    }
  })

  const activePage = () => browser.evaluate(
    '(document.querySelector(".proto-page.active") || {}).getAttribute ? document.querySelector(".proto-page.active").getAttribute("data-page") : ""',
  )

  // 热区压着文字：点「菜单乙」应走「菜单乙」热区，而不是盖在上面的「菜单甲」热区
  await browser.clickAt('#topbar-a [data-prop="items.1"]')
  assert.equal(await activePage(), 'page-b', '热区压着文字时应按文字跳转')

  // 文字处完全没有热区：点「菜单丙」仍应找到同名标签的热区
  await browser.clickAt('#topbar-b [data-prop="items.2"]')
  assert.equal(await activePage(), 'page-c', '文字落在热区空隙里时仍应能跳转')
})

test('E2E：弹窗、抽屉的打开与关闭', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const base = model.defaultPage({ id: 'base', name: '列表' })
    const modal = model.defaultPage({ id: 'modal', name: '新增', present: 'modal', width: 600, height: 420 })
    const right = model.defaultPage({ id: 'drawer-r', name: '详情', present: 'drawer-right', width: 420, height: 800 })
    const left = model.defaultPage({ id: 'drawer-l', name: '筛选', present: 'drawer-left', width: 360, height: 800 })

    base.elements.push(
      el('comp-button', 40, 40, { text: '弹窗' }, { type: 'page', pageId: 'modal' }, 'open-modal'),
      el('comp-button', 40, 100, { text: '右抽屉' }, { type: 'page', pageId: 'drawer-r' }, 'open-right'),
      el('comp-button', 40, 160, { text: '左抽屉' }, { type: 'page', pageId: 'drawer-l' }, 'open-left'),
    )
    modal.elements.push(el('comp-button', 40, 40, { text: '关' }, { type: 'close' }, 'close-modal'))
    right.elements.push(el('comp-button', 40, 40, { text: '关' }, { type: 'close' }, 'close-right'))
    left.elements.push(el('comp-button', 40, 40, { text: '关' }, { type: 'close' }, 'close-left'))

    return {
      meta: { title: 'E2E 弹层', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'base', pages: [base, modal, right, left] },
      annotations: [],
    }
  })

  const active = () =>
    browser.evaluate('[...document.querySelectorAll(".proto-page.active")].map(p => p.getAttribute("data-page"))')

  // 弹窗：叠加在底层页之上
  await browser.clickAt('#open-modal')
  assert.deepEqual(await active(), ['base', 'modal'], '弹窗应与底层页叠加')
  const modalDisplay = await browser.evaluate(
    'getComputedStyle(document.querySelector(\'[data-page="modal"]\')).display',
  )
  assert.equal(modalDisplay, 'block', '弹窗应可见')
  const modalBox = await browser.evaluate(`
    (() => {
      const inner = document.querySelector('[data-page="modal"] .page-inner');
      return { w: inner.offsetWidth, h: inner.offsetHeight };
    })()
  `)
  assert.deepEqual(modalBox, { w: 600, h: 420 }, '弹窗必须按设计尺寸显示，不能被拉成整页高')
  await browser.clickAt('#close-modal')
  assert.deepEqual(await active(), ['base'], '关闭弹窗后只剩底层页')

  // 右抽屉（等入场动画结束再断言，避免测到动画中间帧）
  await browser.clickAt('#open-right')
  assert.deepEqual(await active(), ['base', 'drawer-r'])
  await new Promise((done) => setTimeout(done, 400))
  // 参照物必须是原型舞台的右边界，不是浏览器窗口
  const rightPos = await browser.evaluate(`
    (() => {
      const inner = document.querySelector('[data-page="drawer-r"] .page-inner').getBoundingClientRect();
      const stage = document.querySelector('.proto-stage').getBoundingClientRect();
      return { gap: Math.round(stage.right - inner.right), innerW: Math.round(inner.width), stageW: Math.round(stage.width) };
    })()
  `)
  assert.ok(rightPos.gap <= 2, `右抽屉应贴舞台右侧，实际偏离 ${rightPos.gap}px`)
  assert.ok(rightPos.innerW <= rightPos.stageW, '抽屉宽度不应超过舞台')
  await browser.clickAt('#close-right')
  assert.deepEqual(await active(), ['base'])

  // 左抽屉
  await browser.clickAt('#open-left')
  assert.deepEqual(await active(), ['base', 'drawer-l'])
  await new Promise((done) => setTimeout(done, 400))
  const leftPos = await browser.evaluate(`
    (() => {
      const inner = document.querySelector('[data-page="drawer-l"] .page-inner').getBoundingClientRect();
      const stage = document.querySelector('.proto-stage').getBoundingClientRect();
      return { gap: Math.round(inner.left - stage.left) };
    })()
  `)
  assert.ok(Math.abs(leftPos.gap) <= 2, `左抽屉应贴舞台左侧，实际偏离 ${leftPos.gap}px`)
  await browser.clickAt('#close-left')
  assert.deepEqual(await active(), ['base'])
})

test('E2E：地图区域下钻与返回上级', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el, render } = await catalogFor()
    const page = model.defaultPage({ id: 'map', name: '地图页', width: 1000, height: 800 })
    page.elements.push(el('chart-map', 20, 20, { map: 'china', drill: ['guangdong'] }, null, 'the-map'))
    void render
    return {
      meta: { title: 'E2E 下钻', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'map', pages: [page] },
      annotations: [],
    }
  })

  const label = () => browser.evaluate('document.querySelector(".map-drill-name").textContent')
  assert.equal(await label(), '中国', '初始地图应为中国')

  // 点广东区域下钻
  await browser.clickAt('[data-drill="guangdong"]')
  assert.equal(await label(), '广东', '点击广东后应下钻到广东地图')

  const regionCount = await browser.evaluate(
    'document.querySelectorAll(".map-drill-stage path").length',
  )
  assert.ok(regionCount >= 15, `广东地图应有多个地市，实际 ${regionCount}`)

  // 返回上级
  await browser.clickAt('[data-drill-back]')
  assert.equal(await label(), '中国', '点返回应回到中国地图')
})

test('E2E：地图区域点击跳转与关闭弹层', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const page = model.defaultPage({ id: 'm', name: '地图', width: 1000, height: 800 })
    const target = model.defaultPage({ id: 't', name: '江苏', present: 'modal', width: 600, height: 400 })
    page.elements.push(
      el('chart-map', 20, 20, { map: 'china', regionLinks: { 江苏省: { type: 'page', pageId: 't' } } }, null, 'map2'),
    )
    target.elements.push(el('comp-title', 20, 20, { text: '江苏详情' }, null, 't-title'))
    return {
      meta: { title: 'E2E 区域跳转', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'm', pages: [page, target] },
      annotations: [],
    }
  })

  await browser.clickAt('[data-region="江苏省"]')
  const active = await browser.evaluate(
    '[...document.querySelectorAll(".proto-page.active")].map(p => p.getAttribute("data-page"))',
  )
  assert.deepEqual(active, ['m', 't'], '点江苏应打开目标弹窗页')
})

test('E2E：组件内热区独立跳转', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const page = model.defaultPage({ id: 'p', name: '表格页', width: 900, height: 600 })
    const edit = model.defaultPage({ id: 'edit', name: '编辑', present: 'modal', width: 500, height: 300 })
    page.elements.push(
      el('comp-table', 20, 20, {
        columns: ['名称', '操作'],
        rows: [['A', '编辑']],
      }, null, 'tbl', {
        hotspots: [
          { id: 'hs-1', label: '编辑', x: 460, y: 34, w: 80, h: 24, link: { type: 'page', pageId: 'edit' } },
        ],
      }),
    )
    edit.elements.push(el('comp-title', 20, 20, { text: '编辑弹窗' }, null, 'e-title'))
    return {
      meta: { title: 'E2E 热区', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'p', pages: [page, edit] },
      annotations: [],
    }
  })

  await browser.clickAt('#tbl .hotspot')
  const active = await browser.evaluate(
    '[...document.querySelectorAll(".proto-page.active")].map(p => p.getAttribute("data-page"))',
  )
  assert.deepEqual(active, ['p', 'edit'], '点热区应打开编辑弹窗')
})

test('E2E：原型/文档视图切换与批注过滤', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const page = model.defaultPage({ id: 'pg', name: '页面A' })
    page.elements.push(el('comp-button', 40, 40, { text: '按钮' }, null, 'b1'))
    const section = {
      id: 'sec-1',
      title: '第一章',
      pageIds: ['pg'],
      markdown: '## 第一章\n\n这是文档段落。\n\n```mermaid\nflowchart TD\n  A[开始] --> B[结束]\n```',
    }
    return {
      meta: { title: 'E2E 视图', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [section],
      prototype: { startPageId: 'pg', pages: [page] },
      annotations: [
        { id: 'a1', scope: 'prototype', targetId: 'b1', category: 'issue', severity: 'major', status: 'open', text: '元素批注' },
        { id: 'a2', scope: 'document', targetId: 'sec-1', pageId: 'pg', category: 'todo', severity: 'minor', status: 'open', text: '文档批注' },
      ],
    }
  })

  // 有原型也有文档 → 出现视图切换条
  const hasViewBar = await browser.evaluate('!!document.querySelector("[data-view-btn=\\"doc\\"]")')
  assert.equal(hasViewBar, true, '同时有原型与文档时应提供视图切换')

  // 默认原型视图：只显示元素批注
  const protoAnno = await browser.evaluate(`
    (() => {
      const cards = [...document.querySelectorAll('[data-anno-target]')];
      return cards.filter(c => !c.hidden).map(c => ({ id: c.getAttribute('data-anno-target'), kind: c.getAttribute('data-anno-kind') }));
    })()
  `)
  assert.equal(protoAnno.some((item) => item.id === 'b1' && item.kind === 'prototype'), true, '原型视图应显示元素批注')
  assert.equal(protoAnno.some((item) => item.kind === 'document'), false, '原型视图不应显示文档批注')

  // 切到文档视图：只显示文档批注
  await browser.evaluate('document.querySelector(\'[data-view-btn="doc"]\').click()')
  const docView = await browser.evaluate('document.querySelector(".layout").getAttribute("data-view")')
  assert.equal(docView, 'doc', '应切到文档视图')
  const docAnno = await browser.evaluate(`
    (() => {
      const cards = [...document.querySelectorAll('[data-anno-target]')];
      return cards.filter(c => !c.hidden).map(c => ({ id: c.getAttribute('data-anno-target'), kind: c.getAttribute('data-anno-kind') }));
    })()
  `)
  assert.equal(docAnno.length, 1, '文档视图只显示文档批注')
  assert.equal(docAnno[0].kind, 'document')
  assert.equal(docAnno[0].id, 'sec-1')
  await waitFor(async () => await browser.evaluate('document.querySelector(".view-doc .md h2") !== null'))
  const docMarkdown = await browser.evaluate('(document.querySelector(".view-doc .md") || {}).innerHTML || ""')
  assert.ok(docMarkdown.includes('<h2>第一章</h2>'), '文档正文应在构建期内嵌并按 Markdown 渲染')
  assert.ok(docMarkdown.includes('md-mermaid'), 'Mermaid 图应在导出页渲染为 SVG')
  assert.ok(docMarkdown.includes('<svg class="mermaid-svg"'), 'Mermaid 应输出内联 SVG，而不是代码块')
  const protoOutlineVisible = await browser.evaluate(`
    (() => {
      const layout = document.querySelector('.layout');
      layout.setAttribute('data-view', 'proto');
      const outline = document.querySelector('.outline');
      return outline ? getComputedStyle(outline).display !== 'none' && outline.offsetParent !== null : false;
    })()
  `)
  assert.equal(protoOutlineVisible, false, '原型视图不应展示需求文档目录')

  // 文档章节的「对应原型」按钮应能跳到原型页
  await browser.evaluate('document.querySelector(\'[data-view-btn="doc"]\').click()')
  const pageJump = await browser.evaluate(`
    (() => {
      const btn = document.querySelector('.sec-page-link[data-goto]');
      if (!btn) return { ok: false };
      btn.click();
      return { ok: true, layout: document.querySelector('.layout').getAttribute('data-view') };
    })()
  `)
  assert.equal(pageJump.ok, true, '文档章节应渲染对应原型入口')
  assert.equal(pageJump.layout, 'proto', '点对应原型应切到原型视图')
  const jumpedPage = await browser.evaluate('document.querySelector(".proto-page.active").getAttribute("data-page")')
  assert.equal(jumpedPage, 'pg', '应定位到章节关联的原型页')
})

test('E2E：批注按视图独立计数，点击文档批注定位章节并高亮大纲', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const first = model.defaultPage({ id: 'pg-1', name: '第一页' })
    const second = model.defaultPage({ id: 'pg-2', name: '第二页' })
    first.elements.push(el('comp-button', 40, 40, { text: '按钮一' }, null, 'btn-1'))
    second.elements.push(el('comp-button', 40, 40, { text: '按钮二' }, null, 'btn-2'))
    const longBody = Array.from({ length: 30 }, (_, index) => `第 ${index + 1} 段正文，用于制造可滚动高度。`).join('\n\n')
    return {
      meta: { title: 'E2E 批注计数', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [
        { id: 'sec-1', title: '第一章', pageIds: ['pg-1'], markdown: '## 第一章\n\n短正文。' },
        { id: 'sec-2', title: '第二章', pageIds: ['pg-2'], markdown: `## 第二章\n\n${longBody}` },
      ],
      prototype: { startPageId: 'pg-1', pages: [first, second] },
      annotations: [
        { id: 'a1', targetId: 'btn-1', category: 'issue', severity: 'major', status: 'open', text: '第一页元素批注' },
        { id: 'a2', targetId: 'btn-2', category: 'issue', severity: 'minor', status: 'open', text: '第二页元素批注' },
        { id: 'a3', targetId: 'sec-2', category: 'todo', severity: 'minor', status: 'open', text: '第二章文档批注' },
        { id: 'a4', targetId: 'pg-2', category: 'confirm', severity: 'minor', status: 'open', text: '第二页页面批注' },
      ],
    }
  })

  const counts = () => browser.evaluate(`(() => ({
    visible: document.querySelector('.anno-visible').textContent,
    total: document.querySelector('.anno-total').textContent,
  }))()`)

  // 原型视图：起始页 1 条可见 / 原型批注共 3 条（不含文档批注）
  assert.deepEqual(await counts(), { visible: '1', total: '3' })

  // 文档视图：文档批注 1 / 1
  await browser.evaluate('document.querySelector(\'[data-view-btn="doc"]\').click()')
  assert.deepEqual(await counts(), { visible: '1', total: '1' })

  // 点击文档批注：章节标题滚到视口顶部，大纲同步高亮
  await browser.evaluate('document.querySelector(\'.annos [data-anno-target="sec-2"]\').click()')
  await waitFor(async () => await browser.evaluate('document.querySelector(".outline a.active") !== null'))
  const landed = await browser.evaluate(`
    (() => {
      const section = document.getElementById('sec-2');
      const viewDoc = document.querySelector('.view-doc');
      const scroller = viewDoc.scrollHeight > viewDoc.clientHeight + 1 ? viewDoc : null;
      const active = document.querySelector('.outline a.active');
      return {
        headingTop: Math.round(section.querySelector('h2').getBoundingClientRect().top),
        baseTop: Math.round(scroller ? scroller.getBoundingClientRect().top : 0),
        active: active ? active.getAttribute('href') : '',
      };
    })()
  `)
  const offset = landed.headingTop - landed.baseTop
  assert.ok(offset >= 0 && offset <= 90, `章节标题应落在视口顶部，实际偏移 ${offset}`)
  assert.equal(landed.active, '#sec-2', '大纲应高亮目标章节')

  // 页面级批注：切到目标页并高亮整页
  await browser.evaluate('document.querySelector(\'[data-view-btn="proto"]\').click()')
  await browser.evaluate('document.querySelector(\'[data-goto="pg-2"]\').click()')
  await browser.evaluate('document.querySelector(\'.annos [data-anno-target="pg-2"]\').click()')
  const pageJump = await browser.evaluate(`
    (() => {
      const page = document.querySelector('[data-page="pg-2"]');
      return {
        active: [...document.querySelectorAll('.proto-page.active')].map((p) => p.getAttribute('data-page')),
        flash: page.classList.contains('anno-hl'),
      };
    })()
  `)
  assert.ok(pageJump.active.includes('pg-2'), '页面批注应定位到目标页')
  assert.equal(pageJump.flash, true, '页面批注应高亮目标页')
})

test('E2E：hash 深链直达页面 / 章节，重置回到起始页', { skip: SKIP }, async (t) => {
  const { browser, url } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const home = model.defaultPage({ id: 'home', name: '首页' })
    const second = model.defaultPage({ id: 'second', name: '第二页' })
    home.elements.push(el('comp-button', 40, 40, { text: '去第二页' }, { type: 'page', pageId: 'second' }, 'go-second'))
    second.elements.push(el('comp-button', 40, 40, { text: '返回' }, { type: 'back' }, 'back-home'))
    return {
      meta: { title: 'E2E 深链', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [{ id: 'sec-1', title: '第一章', pageIds: ['home'], markdown: '## 第一章\n\n正文。' }],
      prototype: { startPageId: 'home', pages: [home, second] },
      annotations: [],
    }
  })
  const activePage = () => browser.evaluate('(document.querySelector(".proto-page.active") || {}).getAttribute ? document.querySelector(".proto-page.active").getAttribute("data-page") : ""')

  // 页面深链
  await browser.goto(`${url}#second`)
  await waitFor(async () => (await activePage()) === 'second')
  assert.equal(await activePage(), 'second', 'hash 应直达目标页面')

  // 章节深链切到文档视图并高亮目录
  await browser.goto(`${url}#sec-1`)
  await waitFor(async () => await browser.evaluate('document.querySelector(".layout").getAttribute("data-view") === "doc"'))
  assert.equal(await browser.evaluate('document.querySelector(".layout").getAttribute("data-view")'), 'doc')
  assert.equal(await browser.evaluate('(document.querySelector(".outline a.active") || {}).getAttribute ? document.querySelector(".outline a.active").getAttribute("href") : ""'), '#sec-1')

  // 再回到原型视图，前进后在工具栏点重置
  await browser.goto(`${url}`)
  await browser.clickAt('#go-second')
  assert.equal(await activePage(), 'second')
  await browser.clickAt('[data-proto-reset]')
  assert.equal(await activePage(), 'home', '重置应回到起始页')
})

test('E2E：?preview 自动进入全屏样式，可退出恢复', { skip: SKIP }, async (t) => {
  const { browser, url } = await openApp(t, async () => {
    const { model } = await catalogFor()
    const page = model.defaultPage({ id: 'only', name: '唯一页' })
    return {
      meta: { title: 'E2E 全屏', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'only', pages: [page] },
      annotations: [],
    }
  })

  await browser.goto(`${url}?preview`)
  const entered = await browser.evaluate(`(() => ({
    fs: document.getElementById('proto').classList.contains('proto-fs'),
    exitHidden: document.querySelector('[data-proto-fs-exit]').hidden,
    button: document.getElementById('btn-fullscreen').textContent,
  }))()`)
  assert.deepEqual(entered, { fs: true, exitHidden: false, button: '退出全屏' })

  await browser.clickAt('[data-proto-fs-exit]')
  const exited = await browser.evaluate(`(() => ({
    fs: document.getElementById('proto').classList.contains('proto-fs'),
    button: document.getElementById('btn-fullscreen').textContent,
  }))()`)
  assert.deepEqual(exited, { fs: false, button: '全屏预览' })
})

test('E2E：移动端分辨率按比例适配且不横向溢出', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const page = model.defaultPage({ id: 'mob', name: '手机页', preset: 'mobile' })
    page.elements.push(el('comp-title', 20, 20, { text: '移动端标题' }, null, 'm-title'))
    return {
      meta: { title: 'E2E 移动端', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'mob', pages: [page] },
      annotations: [],
    }
  })

  const fit = await browser.evaluate(`
    (() => {
      const viewport = document.querySelector('.proto-viewport');
      const fitEl = document.querySelector('.proto-fit');
      const pageEl = document.querySelector('[data-page="mob"]');
      return {
        viewportW: viewport.clientWidth,
        fitW: fitEl.getBoundingClientRect().width,
        pageW: Number(pageEl.getAttribute('data-w')),
        scrollW: viewport.scrollWidth,
      };
    })()
  `)
  assert.equal(fit.pageW, 390, '手机页宽度应为 390')
  assert.ok(fit.fitW <= fit.viewportW + 1, `等比适配后宽度 ${fit.fitW} 不应超过视口 ${fit.viewportW}`)
  assert.ok(fit.scrollW <= fit.viewportW + 2, '不应出现横向滚动溢出')
})

test('E2E：页签 / 折叠 / 下拉这些菜单按钮都能本地操作', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const page = model.defaultPage({ id: 'ui', name: '控件页', width: 900, height: 700 })
    page.elements.push(
      el('comp-tabs', 20, 20, { items: ['标签一', '标签二', '标签三'], active: 0 }, null, 'tabs'),
      el('comp-accordion', 20, 80, { items: [{ title: '面板一', body: '内容一' }, { title: '面板二', body: '内容二' }] }, null, 'acc'),
      el('comp-select', 20, 280, { label: '选择', value: '选项一', options: ['选项一', '选项二', '选项三'] }, null, 'sel'),
    )
    return {
      meta: { title: 'E2E 控件', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'ui', pages: [page] },
      annotations: [],
    }
  })

  // 页签：点击第二项后互斥状态转移
  const activeTabs = () => browser.evaluate(`[...document.querySelectorAll('#tabs [data-ctrl="tab"]')].map((node) => node.getAttribute('data-active'))`)
  assert.deepEqual(await activeTabs(), ['true', null, null])
  await browser.clickAt('#tabs [data-ctrl="tab"]:nth-child(2)')
  assert.deepEqual(await activeTabs(), [null, 'true', null], '页签应互斥切换')
  const tabStyles = await browser.evaluate(`[...document.querySelectorAll('#tabs [data-ctrl="tab"]')].map((node) => node.getAttribute('style'))`)
  assert.ok(tabStyles[1].includes('border-bottom:2px solid'), '选中态样式应转移到被点的页签')
  assert.ok(!tabStyles[0].includes('border-bottom:2px solid'), '旧页签应恢复未选中样式')

  // 折叠：点标题收起内容，再点展开
  const bodyHidden = () => browser.evaluate(`document.querySelector('#acc [data-ctrl-panel="acc-0"]').hidden`)
  assert.equal(await bodyHidden(), false)
  await browser.clickAt('#acc [data-ctrl="accordion"]')
  assert.equal(await bodyHidden(), true, '点标题应收起面板')
  await browser.clickAt('#acc [data-ctrl="accordion"]')
  assert.equal(await bodyHidden(), false, '再点应展开')

  // 下拉：点触发器展开，点选项写回值并收起
  const panelHidden = () => browser.evaluate(`document.querySelector('#sel [data-ctrl-panel="select-options"]').hidden`)
  assert.equal(await panelHidden(), true)
  await browser.clickAt('#sel [data-ctrl="button"]')
  assert.equal(await panelHidden(), false, '点下拉应展开选项')
  await browser.clickAt('#sel [data-option-value="选项二"]')
  assert.equal(await browser.evaluate(`document.querySelector('#sel [data-select-value]').textContent`), '选项二')
  assert.equal(await panelHidden(), true, '选中后应收起')
})

test('E2E：工具条按钮按页面名跳转，未配置目标的按钮给出可见提示', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const home = model.defaultPage({ id: 'home', name: '首页' })
    const users = model.defaultPage({ id: 'users', name: '用户管理' })
    home.elements.push(
      el('comp-toolbar', 20, 20, { items: [{ text: '用户管理', tone: 'primary' }, { text: '孤零零按钮' }] }, null, 'bar'),
    )
    users.elements.push(el('comp-title', 20, 20, { text: '用户管理页' }, null, 'u-title'))
    return {
      meta: { title: 'E2E 工具条', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, users] },
      annotations: [],
    }
  })

  // 未配置目标的按钮：提示出现，页面不发生跳转
  await browser.clickAt('#bar [data-label="孤零零按钮"]')
  const hint = await browser.evaluate(`(() => { const node = document.querySelector('.ctrl-hint'); return node ? node.textContent : '' })()`)
  assert.ok(hint.includes('孤零零按钮'), `应提示未配置跳转，实际：${hint}`)
  assert.equal(await browser.evaluate('(document.querySelector(".proto-page.active") || {}).getAttribute && document.querySelector(".proto-page.active").getAttribute("data-page")'), 'home')

  // 与页面名一致的按钮：跳到对应页面
  await browser.clickAt('#bar [data-label="用户管理"]')
  assert.equal(await browser.evaluate('document.querySelector(".proto-page.active").getAttribute("data-page")'), 'users')
})

test('E2E：页面无外部网络请求（离线可用）', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, el } = await catalogFor()
    const page = model.defaultPage({ id: 'x', name: '页' })
    page.elements.push(el('comp-table', 20, 20, { columns: ['A'], rows: [['1']] }, null, 'tbl2'))
    return {
      meta: { title: 'E2E 离线', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'x', pages: [page] },
      annotations: [],
    }
  })

  const external = await browser.evaluate(`
    (() => {
      const entries = performance.getEntriesByType('resource') || [];
      const origin = location.origin;
      return entries
        .map(e => e.name)
        .filter(name => name.startsWith('http') && !name.startsWith(origin))
        .concat(
          [...document.querySelectorAll('[src],[href]')]
            .map(el => el.getAttribute('src') || el.getAttribute('href'))
            .filter(v => v && /^https?:/i.test(v) && !v.startsWith(origin))
        );
    })()
  `)
  assert.deepEqual(external, [], `导出页不应请求外部资源，实际：${external.join(', ')}`)
})

