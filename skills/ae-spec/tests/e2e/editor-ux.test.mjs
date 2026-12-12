/**
 * 编辑器交互 E2E：多选整体缩放、图层改名 / 隐藏 / 锁定、连线到页面、流程面板、预览可点区域。
 *
 * 前置：Node 20+、npm 可用、本机有 Chromium。未满足时整组 skip 并说明原因。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { chromiumPath, launchBrowser, makeProject, killProcessTree, waitFor } from './helpers.mjs'

const HAS_BROWSER = Boolean(chromiumPath())
const SKIP = HAS_BROWSER ? undefined : '本机没有 Chromium 内核浏览器，跳过编辑器交互 E2E'

const { installEditor } = await import('../../assets/editor-template/lib/editor.mjs')

function spawnDev(editorDir, port) {
  const viteBin = join(editorDir, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: editorDir,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  return {
    child,
    async waitReady(timeoutMs = 60000) {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        if (/ready in|Local:/.test(output)) return
        if (child.exitCode != null) throw new Error(`dev 服务退出（code=${child.exitCode}）\n${output.slice(-800)}`)
        await new Promise((done) => setTimeout(done, 150))
      }
      throw new Error(`dev 服务启动超时\n${output.slice(-800)}`)
    },
    collect() {
      child.stdout?.on('data', (c) => (output += String(c)))
      child.stderr?.on('data', (c) => (output += String(c)))
      return this
    },
    kill: () => killProcessTree(child),
  }
}

async function waitSaved(specPath, predicate, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    try {
      last = JSON.parse(readFileSync(specPath, 'utf8'))
    } catch {
      last = null
    }
    if (last && predicate(last)) return last
    await new Promise((done) => setTimeout(done, 100))
  }
  return last
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

test('编辑器交互 E2E：多选缩放、图层、连线、流程与预览提示', { skip: SKIP, timeout: 240000 }, async (t) => {
  const npmCheck = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  })
  const npmOk = await new Promise((done) => npmCheck.on('exit', (code) => done(code === 0)))
  if (!npmOk) {
    t.diagnostic('npm 不可用，跳过编辑器交互 E2E')
    return
  }

  const project = makeProject()
  const info = installEditor({ cwd: project.root, slug: 'spec', date: '20260102', name: 'req-ux-e2e' })
  let dev = null
  let browser = null
  try {
    const install = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], {
      cwd: info.editorDir,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    })
    const installCode = await new Promise((done) => install.on('exit', (code) => done(code)))
    assert.equal(installCode, 0, 'npm install 应成功')

    const port = 5700 + Math.floor(Math.random() * 300)
    dev = spawnDev(info.editorDir, port).collect()
    await dev.waitReady()

    browser = await launchBrowser()
    await browser.goto(`http://127.0.0.1:${port}/`, 800)

    await waitFor(async () => (await browser.evaluate('document.querySelectorAll(".catalog-item").length')) > 50, { timeout: 30000 })

    // 添加两个元素：卡片 + 按钮
    const added = await browser.evaluate(`
      (() => {
        const find = (name) => [...document.querySelectorAll('.catalog-item')]
          .find((node) => ((node.querySelector('.item-name') || {}).textContent || '').trim() === name);
        const card = find('卡片');
        const button = find('按钮');
        if (!card || !button) return false;
        card.click(); button.click();
        return true;
      })()
    `)
    assert.equal(added, true, '组件库应能找到卡片与按钮')
    await sleep(500)

    // 1) 多选整体缩放：Ctrl+A 后应出现选区包围盒，拖动 se 手柄改变元素尺寸
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }))`)
    await sleep(300)
    const frameVisible = await browser.evaluate('!!document.querySelector(".selection-frame .handle-se")')
    assert.equal(frameVisible, true, '多选应出现选区包围盒手柄')

    const beforeResize = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    const beforeSizes = beforeResize.prototype.pages[0].elements.map((el) => ({ id: el.id, w: el.w, h: el.h }))
    const resized = await browser.evaluate(`
      (() => {
        const handle = document.querySelector('.selection-frame .handle-se');
        if (!handle) return false;
        const rect = handle.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0 }));
        window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 80, clientY: y + 50 }));
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 80, clientY: y + 50 }));
        return true;
      })()
    `)
    assert.equal(resized, true)
    const afterResize = await waitSaved(info.workspace.specPath, (data) => {
      const list = data.prototype?.pages?.[0]?.elements || []
      return list.some((el) => {
        const before = beforeSizes.find((item) => item.id === el.id)
        return before && (el.w !== before.w || el.h !== before.h)
      })
    })
    assert.ok(afterResize, '多选缩放应写回 spec.json')
    assert.ok(
      afterResize.prototype.pages[0].elements.some((el) => {
        const before = beforeSizes.find((item) => item.id === el.id)
        return before && (el.w !== before.w || el.h !== before.h)
      }),
      '多选缩放后元素尺寸应变化',
    )

    // 2) 图层：锁定 / 隐藏 / 改名
    await browser.evaluate(`document.querySelector('.layer-row').click()`)
    await sleep(200)
    await browser.evaluate(`document.querySelectorAll('.layer-row')[0].querySelectorAll('.layer-toggle')[1].click()`)
    const locked = await waitSaved(info.workspace.specPath, (data) => (data.prototype?.pages?.[0]?.elements || []).some((el) => el.locked))
    assert.ok(locked && locked.prototype.pages[0].elements.some((el) => el.locked), '锁定状态应写回 spec.json')
    await sleep(200)
    assert.equal(await browser.evaluate('!!document.querySelector(".el.is-locked")'), true, '锁定元素应有 is-locked 标记')

    const canvasBefore = Number(await browser.evaluate('document.querySelectorAll(".el").length'))
    await browser.evaluate(`document.querySelectorAll('.layer-row')[0].querySelectorAll('.layer-toggle')[0].click()`)
    const hidden = await waitSaved(info.workspace.specPath, (data) => (data.prototype?.pages?.[0]?.elements || []).some((el) => el.hidden))
    assert.ok(hidden && hidden.prototype.pages[0].elements.some((el) => el.hidden), '隐藏状态应写回 spec.json')
    await sleep(300)
    const canvasAfter = Number(await browser.evaluate('document.querySelectorAll(".el").length'))
    assert.equal(canvasAfter, canvasBefore - 1, '隐藏元素应从画布移除')
    // 恢复显示，避免影响后续断言
    await browser.evaluate(`document.querySelectorAll('.layer-row')[0].querySelectorAll('.layer-toggle')[0].click()`)
    await waitSaved(info.workspace.specPath, (data) => (data.prototype?.pages?.[0]?.elements || []).every((el) => !el.hidden))

    const renamed = await browser.evaluate(`
      (() => {
        const row = document.querySelector('.layer-row');
        row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        return new Promise((done) => setTimeout(() => {
          const input = document.querySelector('.layer-rename');
          if (!input) return done(false);
          input.value = 'E2E 图层名';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('blur'));
          done(true);
        }, 120));
      })()
    `)
    assert.equal(renamed, true, '双击图层应出现改名输入框')
    const named = await waitSaved(info.workspace.specPath, (data) => (data.prototype?.pages?.[0]?.elements || []).some((el) => el.name === 'E2E 图层名'))
    assert.ok(named && named.prototype.pages[0].elements.some((el) => el.name === 'E2E 图层名'), '图层名应写回 spec.json')

    // 3) 连线到页面 + 流程面板
    await browser.evaluate(`
      (() => {
        const add = document.querySelector('.page-add');
        if (add) add.click();
      })()
    `)
    await waitFor(async () => (await browser.evaluate('document.querySelectorAll(".page-tab").length')) >= 2, { timeout: 10000 })
    // 新页是空页；回到第一页再选中元素做连线
    await browser.evaluate(`document.querySelectorAll('.page-tab')[0].querySelector('.page-name').click()`)
    await sleep(300)

    await browser.evaluate(`document.querySelector('.layer-row').click()`)
    await sleep(200)
    const connectClicked = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.props button')].find((b) => b.textContent.includes('连线'));
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(connectClicked, true, '属性面板应有连线按钮')
    await waitFor(async () => await browser.evaluate('!!document.querySelector(".connect-banner")'), { timeout: 5000 })
    await browser.evaluate(`document.querySelectorAll('.page-tab')[1].querySelector('.page-name').click()`)
    const connected = await waitSaved(info.workspace.specPath, (data) => (data.prototype?.pages?.[0]?.elements || []).some((el) => el.link && el.link.type === 'page'))
    const connectedEl = connected.prototype.pages[0].elements.find((el) => el.link && el.link.type === 'page')
    assert.ok(connectedEl, '连线应写回元素 link')
    assert.equal(connectedEl.link.pageId, connected.prototype.pages[1].id, '连线目标应是点击的页面')

    const flowOpened = await browser.evaluate(`
      (() => {
        const tab = [...document.querySelectorAll('.side-tab')].find((b) => b.textContent.trim() === '流程');
        if (!tab) return false;
        tab.click();
        return true;
      })()
    `)
    assert.equal(flowOpened, true, '右侧应有流程页签')
    await sleep(300)
    assert.ok(Number(await browser.evaluate('document.querySelectorAll(".flow-link").length')) >= 1, '流程面板应列出刚建立的连线')

    // 4) 预览：显示可点区域
    await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.topbar-tools button')].find((b) => b.textContent.trim() === '预览导出');
        if (btn) btn.click();
      })()
    `)
    await waitFor(async () => await browser.evaluate(`
      (() => {
        const frame = document.querySelector('.preview-frame');
        return !!(frame && frame.contentDocument && frame.contentDocument.querySelector('.proto-page'));
      })()
    `), { timeout: 30000 })
    const hintOn = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.preview-head button')].find((b) => b.textContent.includes('显示可点区域'));
        if (!btn) return false;
        btn.click();
        const frame = document.querySelector('.preview-frame');
        return !!(frame.contentDocument && frame.contentDocument.getElementById('spec-hint-style'));
      })()
    `)
    assert.equal(hintOn, true, '预览应能注入可点区域提示样式')

    // 5) 组件库内联新建自定义组件，并立即拖入使用
    await browser.evaluate(`
      (() => {
        const close = [...document.querySelectorAll('.preview-head button')].find((b) => /关闭预览/.test(b.textContent));
        if (close) close.click();
      })()
    `)
    await waitFor(async () => await browser.evaluate('!document.querySelector(".preview-overlay")'), { timeout: 10000 })

    const beforeCustom = Number(await browser.evaluate('document.querySelectorAll(".el").length'))
    const formOpened = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.upload-btn')].find((b) => b.textContent.includes('新建自定义组件'));
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(formOpened, true, '组件库应有新建自定义组件入口')
    await sleep(150)
    const submitted = await browser.evaluate(`
      (() => {
        const inputs = [...document.querySelectorAll('.create-component input')];
        if (inputs.length < 2) return false;
        inputs[0].value = 'comp-e2e-panel';
        inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
        inputs[1].value = 'E2E 面板';
        inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
        const submit = document.querySelector('.create-actions button[type="submit"]');
        if (!submit) return false;
        submit.click();
        return true;
      })()
    `)
    assert.equal(submitted, true, '应能提交新建组件表单')
    await waitFor(async () => await browser.evaluate(`
      [...document.querySelectorAll('.catalog-item .item-name')].some((node) => node.textContent.trim() === 'E2E 面板')
    `), { timeout: 15000 })
    assert.equal(existsSync(join(info.workspace.catalogDir, 'comp-e2e-panel.js')), true, '组件模块应写入本期 catalog/')

    await browser.evaluate(`
      (() => {
        const item = [...document.querySelectorAll('.catalog-item')]
          .find((node) => ((node.querySelector('.item-name') || {}).textContent || '').trim() === 'E2E 面板');
        if (item) item.click();
      })()
    `)
    const usedCustom = await waitSaved(info.workspace.specPath, (data) =>
      (data.prototype?.pages || []).some((page) => (page.elements || []).some((el) => el.catalogId === 'comp-e2e-panel')))
    assert.ok(usedCustom, '新建的自定义组件应能拖入并写回 spec.json')
    assert.ok(
      usedCustom.prototype.pages.some((page) => (page.elements || []).some((el) => el.catalogId === 'comp-e2e-panel')),
      '自定义组件应实际出现在原型里',
    )
    const afterCustom = Number(await browser.evaluate('document.querySelectorAll(".el").length'))
    assert.equal(afterCustom, beforeCustom + 1, '点击组件库应新增一个元素')

    // 6) 结构化属性表单：菜单列表逐项编辑、可增删，不用手写 JSON
    const menuAdded = await browser.evaluate(`
      (() => {
        const search = document.querySelector('.catalog-search');
        if (search) {
          search.value = '侧边导航';
          search.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const item = [...document.querySelectorAll('.catalog-item')]
          .find((node) => ((node.querySelector('.item-name') || {}).textContent || '').trim() === '侧边导航');
        if (!item) return false;
        item.click();
        return true;
      })()
    `)
    assert.equal(menuAdded, true, '组件库应能找到侧边导航')
    await browser.evaluate(`
      (() => {
        const tab = [...document.querySelectorAll('.side-tab')].find((b) => b.textContent.trim() === '属性');
        if (tab) tab.click();
      })()
    `)
    await sleep(300)
    await waitFor(async () => await browser.evaluate('document.querySelectorAll(".props .pf-group .pf-row").length'), { timeout: 10000 })
    const structured = await browser.evaluate(`
      (() => {
        const row = document.querySelector('.props .pf-group .pf-row');
        if (!row) return { error: 'no-row' };
        const input = row.querySelector('input[type="text"]');
        if (!input) return { error: 'no-input', html: row.innerHTML.slice(0, 400) };
        input.value = 'E2E 菜单项';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const before = document.querySelectorAll('.props .pf-group .pf-row').length;
        const add = document.querySelector('.props .pf-group .pf-add');
        if (add) add.click();
        return { before };
      })()
    `)
    assert.ok(!structured.error, `菜单属性应渲染成结构化表单行：${structured.error} ${structured.html || ''}`)
    const editedMenu = await waitSaved(info.workspace.specPath, (data) =>
      (data.prototype?.pages || []).some((page) => (page.elements || []).some((el) =>
        el.catalogId === 'comp-sidenav' && (el.props?.items || []).some((item) => item && item.label === 'E2E 菜单项'))))
    assert.ok(editedMenu, '结构化表单的修改应写回 spec.json')
    await waitFor(async () => await browser.evaluate(
      `document.querySelectorAll('.props .pf-group .pf-row').length > ${structured.before}`,
    ), { timeout: 5000 })
    assert.ok(
      (await browser.evaluate('document.querySelectorAll(".props .pf-group .pf-row").length')) > structured.before,
      '点「添加」应新增一行菜单项',
    )
  } finally {
    if (browser) await browser.close()
    if (dev) await dev.kill()
    project.cleanup()
  }
})
