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
    home.elements.push(el('comp-button', 40, 100, { text: '打开弹窗' }, { type: 'page', pageId: 'modal' }, 'open-modal'))
    list.elements.push(el('comp-button', 40, 40, { text: '返回' }, { type: 'back' }, 'back'))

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

    // 整页跳转 → 真实文件跳转
    await browser.clickAt('#go-list')
    const landed = await waitFor(() => browser.evaluate(`location.pathname.endsWith("list.html") ? ${ACTIVE_PAGES} : null`))
    assert.deepEqual(landed, ['list'], '点击跳转应打开 list.html')

    // 返回 → 浏览器历史回到上一份文档
    await browser.clickAt('#back')
    const backHome = await waitFor(() => browser.evaluate(`location.pathname.endsWith("home.html") ? ${ACTIVE_PAGES} : null`))
    assert.deepEqual(backHome, ['home'], '返回应回到上一份文档')

    // 弹窗在当前文档叠加
    await browser.clickAt('#open-modal')
    const stacked = await waitFor(() => browser.evaluate(
      '[...document.querySelectorAll(".proto-page.active")].some((p) => p.getAttribute("data-page") === "modal") ? [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")) : null',
    ))
    assert.deepEqual(stacked, ['home', 'modal'], '弹窗应叠加在首页之上（DOM 顺序：底层页在前）')

    // 原型栏的返回关闭弹窗
    await browser.clickAt('[data-proto-back]')
    const closed = await waitFor(() => browser.evaluate(
      '[...document.querySelectorAll(".proto-page.active")].every((p) => p.getAttribute("data-page") !== "modal") ? [...document.querySelectorAll(".proto-page.active")].map((p) => p.getAttribute("data-page")) : null',
    ))
    assert.deepEqual(closed, ['home'], '关闭弹窗后回到首页')
  } catch (error) {
    await teardown()
    throw error
  }
})
