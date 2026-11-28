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
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { catalogFor, WORK } from './fixtures.mjs'
import { buildSpec } from './fixtures.mjs'
import { chromiumPath, launchBrowser, makeProject, serveDir } from './helpers.mjs'

const HAS_BROWSER = Boolean(chromiumPath())
/** node:test 会把任何 truthy 的 skip 值当作跳过；只有 undefined 才真正执行 */
const SKIP = HAS_BROWSER ? undefined : '本机没有 Chromium 内核浏览器（Edge/Chrome），跳过浏览器 E2E'

/** 统一准备：建项目 → 构建 → 起服务 → 起浏览器。
 *  任何一步失败都就地释放已占用的资源，避免残留浏览器/端口导致测试挂住。 */
async function openApp(t, specFactory) {
  const project = makeProject()
  let server = null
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
    if (server) {
      try {
        await server.close()
      } catch {
        /* 同上 */
      }
      server = null
    }
    project.cleanup()
  }

  try {
    const spec = await specFactory(project.root)
    const specDir = join(project.root, 'ae', 'spec', WORK.date, WORK.name)
    mkdirSync(specDir, { recursive: true })
    writeFileSync(join(specDir, 'spec.json'), JSON.stringify(spec, null, 2))
    const result = await buildSpec(project.root)
    assert.equal(result.renderCheck.problems.length, 0, '构建期渲染自检应为 0 问题')

    server = await serveDir(join(project.root, 'ae', 'spec', WORK.date, WORK.name, 'dist'))
    browser = await launchBrowser()
    await browser.goto(`${server.url}/spec.html`)
    t.after(teardown)
    return { browser, url: server.url, result }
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
      markdown: '## 第一章\n\n这是文档段落。',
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
      const cards = [...document.querySelectorAll('[data-anno-jump]')];
      return cards.filter(c => !c.hidden).map(c => ({ id: c.getAttribute('data-anno-jump'), scope: c.getAttribute('data-anno-scope') }));
    })()
  `)
  assert.equal(protoAnno.some((item) => item.id === 'b1' && item.scope === 'prototype'), true, '原型视图应显示元素批注')
  assert.equal(protoAnno.some((item) => item.scope === 'document'), false, '原型视图不应显示文档批注')

  // 切到文档视图：只显示文档批注
  await browser.evaluate('document.querySelector(\'[data-view-btn="doc"]\').click()')
  const docView = await browser.evaluate('document.querySelector(".layout").getAttribute("data-view")')
  assert.equal(docView, 'doc', '应切到文档视图')
  const docAnno = await browser.evaluate(`
    (() => {
      const cards = [...document.querySelectorAll('[data-anno-jump]')];
      return cards.filter(c => !c.hidden).map(c => ({ id: c.getAttribute('data-anno-jump'), scope: c.getAttribute('data-anno-scope') }));
    })()
  `)
  assert.equal(docAnno.length, 1, '文档视图只显示文档批注')
  assert.equal(docAnno[0].scope, 'document')
  assert.equal(docAnno[0].id, 'sec-1')
  const docMarkdown = await browser.evaluate('(document.querySelector(".view-doc .md") || {}).innerHTML || ""')
  assert.ok(docMarkdown.includes('<h2>第一章</h2>'), '文档正文应按 Markdown 渲染')

  // 文档批注的「关联页面」要能跳到原型对应页
  const pageJump = await browser.evaluate(`
    (() => {
      const btn = document.querySelector('.anno-page[data-page-jump]');
      if (!btn) return { ok: false };
      btn.click();
      return { ok: true, layout: document.querySelector('.layout').getAttribute('data-view') };
    })()
  `)
  assert.equal(pageJump.ok, true, '文档批注应渲染关联页面跳转')
  assert.equal(pageJump.layout, 'proto', '点关联页面应切到原型视图')
  const jumpedPage = await browser.evaluate('document.querySelector(".proto-page.active").getAttribute("data-page")')
  assert.equal(jumpedPage, 'pg', '应定位到关联的原型页')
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

