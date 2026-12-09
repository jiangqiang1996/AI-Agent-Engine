/**
 * 多页面 HTML 原型工程 E2E：真实浏览器 + file:// 验证
 *
 * 覆盖：经典脚本在 file:// 下可运行、整页跳转是真实文件跳转、返回、弹窗叠加与关闭。
 * 找不到 Chromium 时整组 skip，并给出原因（不假装通过）。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { writeWorkspaceSpec } from '../../assets/editor-template/lib/docs.mjs'
import { defaultPage } from '../../assets/editor-template/lib/model.mjs'
import { runPrototypeExport } from '../../assets/editor-template/lib/prototype-project.mjs'
import { catalogFor, workspaceFor } from './fixtures.mjs'
import { chromiumPath, launchBrowser, makeProject, waitFor } from './helpers.mjs'

const HAS_BROWSER = Boolean(chromiumPath())
/** node:test 会把任何 truthy 的 skip 值当作跳过；只有 undefined 才真正执行 */
const SKIP = HAS_BROWSER ? undefined : '本机没有 Chromium 内核浏览器（Edge/Chrome），跳过浏览器 E2E'

/** 当前激活页面 id；尚未渲染时返回 null（空数组是 truthy，不能直接交给 waitFor） */
const ACTIVE_PAGES = '(() => { const list = [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")); return list.length ? list : null })()'

test('E2E：多页面原型工程里同名菜单项自动跳页，抽屉叠加与关闭不离开当前文档', { skip: SKIP }, async (t) => {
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
    const { el } = await catalogFor()
    const home = defaultPage({ id: 'home', name: '首页' })
    const list = defaultPage({ id: 'list', name: '列表' })
    const drawer = defaultPage({ id: 'drawer', name: '详情抽屉', present: 'drawer-right', width: 420, height: 800 })
    // 没有显式 link：按钮文字与页面名一致，应由运行时自动接线
    home.elements.push(el('comp-button', 40, 40, { text: '列表' }, null, 'btn-name-list'))
    home.elements.push(el('comp-button', 40, 100, { text: '打开抽屉' }, { type: 'page', pageId: 'drawer' }, 'open-drawer'))
    list.elements.push(el('comp-button', 40, 40, { text: '首页' }, null, 'btn-name-home'))
    drawer.elements.push(el('comp-button', 20, 20, { text: '关闭抽屉' }, { type: 'close' }, 'close-drawer'))

    const workspace = workspaceFor(project.root)
    writeWorkspaceSpec(workspace, {
      meta: { title: 'E2E 原型工程交互', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, list, drawer] },
      annotations: [],
    })

    const exported = await runPrototypeExport({ workspace })
    assert.equal(exported.ok, true, '原型工程导出应通过检查')

    browser = await launchBrowser()
    t.after(teardown)
    await browser.goto(pathToFileURL(join(exported.projectDir, 'pages', 'home.html')).href)

    // 按钮文字「列表」→ 页面名匹配 → 真实文件跳转
    await browser.clickAt('#btn-name-list')
    const landed = await waitFor(() => browser.evaluate(`location.pathname.endsWith("list.html") ? ${ACTIVE_PAGES} : null`))
    assert.deepEqual(landed, ['list'], '同名菜单项应跳到 list.html')

    // 反向：列表页的「首页」按钮回到 home.html
    await browser.clickAt('#btn-name-home')
    const backHome = await waitFor(() => browser.evaluate(`location.pathname.endsWith("home.html") ? ${ACTIVE_PAGES} : null`))
    assert.deepEqual(backHome, ['home'])

    // 抽屉在同一文档里叠加，关闭后仍留在 home.html
    await browser.clickAt('#open-drawer')
    const opened = await waitFor(() => browser.evaluate(
      '[...document.querySelectorAll(".proto-page.active")].some((p) => p.getAttribute("data-page") === "drawer") ? [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")) : null',
    ))
    assert.deepEqual(opened, ['home', 'drawer'], '抽屉应叠加在首页之上')
    // 抽屉有入场动画：等关闭按钮真正落到可点击位置再点，避免点到动画中的空白
    const closeReady = await waitFor(() => browser.evaluate(`
      (() => {
        const el = document.getElementById('close-drawer');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return Boolean(hit && (hit === el || el.contains(hit)));
      })()
    `))
    assert.equal(closeReady, true, '抽屉稳定后关闭按钮应可点击')
    await browser.clickAt('#close-drawer')
    const closed = await waitFor(() => browser.evaluate(
      '[...document.querySelectorAll(".proto-page.active")].every((p) => p.getAttribute("data-page") !== "drawer") ? [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")) : null',
    ))
    assert.deepEqual(closed, ['home'])
    assert.equal(await browser.evaluate('location.pathname.endsWith("home.html")'), true, '关闭抽屉不应发生整页跳转')
  } catch (error) {
    await teardown()
    throw error
  }
})

test('E2E：多页面原型工程双击可开，整页跳文件、返回、弹窗叠加与关闭', { skip: SKIP }, async (t) => {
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
    const { el } = await catalogFor()
    const home = defaultPage({ id: 'home', name: '首页' })
    const list = defaultPage({ id: 'list', name: '列表' })
    const modal = defaultPage({ id: 'modal', name: '弹窗', present: 'modal', width: 480, height: 320 })
    home.elements.push(el('comp-button', 40, 40, { text: '去列表' }, { type: 'page', pageId: 'list' }, 'go-list'))
    home.elements.push(el('comp-button', 40, 100, { text: '打开弹窗' }, { type: 'page', pageId: 'modal', transition: 'slide-up' }, 'open-modal'))
    home.elements.push(el('comp-input', 40, 160, { label: '名称', placeholder: '请输入名称' }, null, 'name-input'))
    home.elements.push(el('comp-tabs', 40, 240, { items: ['概览', '明细'], active: 0 }, null, 'tabs'))
    const hiddenButton = el('comp-button', 40, 300, { text: '隐藏按钮' }, null, 'hidden-btn')
    hiddenButton.hidden = true
    home.elements.push(hiddenButton)
    list.elements.push(el('comp-button', 40, 40, { text: '返回' }, { type: 'back' }, 'back'))
    modal.elements.push(el('comp-button', 20, 20, { text: '关闭' }, { type: 'close' }, 'close-modal'))

    const workspace = workspaceFor(project.root)
    writeWorkspaceSpec(workspace, {
      meta: { title: 'E2E 原型工程', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'home', pages: [home, list, modal] },
      annotations: [],
    })

    const exported = await runPrototypeExport({ workspace })
    assert.equal(exported.ok, true, '原型工程导出应通过检查')
    assert.equal(exported.wrote, true)

    browser = await launchBrowser()
    t.after(teardown)
    await browser.goto(pathToFileURL(join(exported.projectDir, 'pages', 'home.html')).href)

    // 经典脚本在 file:// 下正常启动
    assert.deepEqual(await browser.evaluate(ACTIVE_PAGES), ['home'])
    assert.equal(await browser.evaluate('Boolean(window.runPrototype)'), true, '运行时应由经典脚本挂到 window')

    // 原生控件可输入，页签本地互斥，隐藏元素不出现
    const formState = await browser.evaluate(`
      (() => {
        const input = document.querySelector('#name-input input');
        if (!input) return null;
        input.value = '张三';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const tabs = [...document.querySelectorAll('#tabs [data-ctrl="tab"]')];
        tabs[1].click();
        return { value: input.value, tabs: tabs.map((tab) => tab.getAttribute('data-active') === 'true') };
      })()
    `)
    assert.equal(formState.value, '张三', '原型工程里的输入框应是真实可输入的控件')
    assert.deepEqual(formState.tabs, [false, true], '页签应本地互斥切换')
    assert.equal(
      await browser.evaluate(`!document.getElementById('hidden-btn') && !document.body.textContent.includes('隐藏按钮')`),
      true,
      '隐藏元素不得出现在原型工程',
    )

    // 整页跳转 → 真实文件跳转
    await browser.clickAt('#go-list')
    const landed = await waitFor(() => browser.evaluate(`location.pathname.endsWith("list.html") ? ${ACTIVE_PAGES} : null`))
    assert.deepEqual(landed, ['list'], '点击跳转应打开 list.html')

    // 返回 → 浏览器历史回到上一份文档
    await browser.clickAt('#back')
    const backHome = await waitFor(() => browser.evaluate(`location.pathname.endsWith("home.html") ? ${ACTIVE_PAGES} : null`))
    assert.deepEqual(backHome, ['home'], '返回应回到上一份文档')

    // 弹窗在当前文档叠加，并播放配置的转场动画
    const opened = await browser.evaluate(`
      (() => {
        document.getElementById('open-modal').click();
        const page = document.querySelector('.proto-page[data-page="modal"]');
        return { active: page.classList.contains('active'), enter: page.className.includes('proto-enter-slide-up') };
      })()
    `)
    assert.deepEqual(opened, { active: true, enter: true }, '打开弹窗应播放 slide-up 转场')
    const stacked = await waitFor(() => browser.evaluate(
      '[...document.querySelectorAll(".proto-page.active")].some((p) => p.getAttribute("data-page") === "modal") ? [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")) : null',
    ))
    assert.deepEqual(stacked, ['home', 'modal'], '弹窗应叠加在首页之上（DOM 顺序：底层页在前）')
    await waitFor(() => browser.evaluate(`!document.querySelector('.proto-page[data-page="modal"]').className.includes('proto-enter-')`))

    // 弹窗自己的关闭按钮
    await browser.clickAt('#close-modal')
    const closed = await waitFor(() => browser.evaluate(
      '[...document.querySelectorAll(".proto-page.active")].every((p) => p.getAttribute("data-page") !== "modal") ? [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")) : null',
    ))
    assert.deepEqual(closed, ['home'], '关闭弹窗后回到首页')
  } catch (error) {
    await teardown()
    throw error
  }
})
