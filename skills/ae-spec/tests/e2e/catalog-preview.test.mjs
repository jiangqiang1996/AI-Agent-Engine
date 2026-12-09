/**
 * 目录 E2E：真实导出页里渲染本期新增组件，并逐个操作它们的控件。
 *
 * 覆盖：Element Plus 风格组件的真实 DOM、data-ctrl 语义、页签 / 折叠 / 步进 / 下拉 /
 * 隐藏 / 转场动画。找不到 Chromium 时整组 skip，并说明原因。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

import { buildSpec, catalogFor, workspaceFor } from './fixtures.mjs'
import { chromiumPath, launchBrowser, makeProject } from './helpers.mjs'

const HAS_BROWSER = Boolean(chromiumPath())
const SKIP = HAS_BROWSER ? undefined : '本机没有 Chromium 内核浏览器（Edge/Chrome），跳过目录 E2E'

/** 新增的 Element Plus 风格组件 */
const NEW_COMPONENTS = [
  'comp-transfer', 'comp-cascader', 'comp-slider', 'comp-input-number',
  'comp-time-picker', 'comp-color-picker', 'comp-skeleton', 'comp-result',
  'comp-tag', 'comp-dropdown', 'comp-popover', 'comp-tooltip',
  'comp-popconfirm', 'comp-notification', 'comp-loading', 'comp-splitter',
  'comp-segmented', 'comp-anchor', 'comp-tour', 'comp-watermark', 'comp-dialog',
]

async function openApp(t, specFactory) {
  const project = makeProject()
  let browser = null
  const teardown = async () => {
    if (browser) {
      try {
        await browser.close()
      } catch {
        /* 不掩盖原始错误 */
      }
      browser = null
    }
    project.cleanup()
  }
  try {
    const spec = await specFactory(project.root)
    const { writeWorkspaceSpec } = await import('../../assets/editor-template/lib/docs.mjs')
    writeWorkspaceSpec(workspaceFor(project.root), spec)
    const result = await buildSpec(project.root)
    assert.equal(result.render.problems.length, 0, `构建期渲染自检应为 0 问题：${JSON.stringify(result.render.problems)}`)
    assert.equal(result.ok, true, '构建检查应通过')

    browser = await launchBrowser()
    await browser.goto(pathToFileURL(result.htmlPath).href)
    t.after(teardown)
    return { browser, result }
  } catch (error) {
    await teardown()
    throw error
  }
}

test('E2E：新增组件全部渲染，控件有语义且能真实操作', { skip: SKIP }, async (t) => {
  const { browser } = await openApp(t, async () => {
    const { model, catalog, el } = await catalogFor()
    // 按默认尺寸自动排版成网格，避免元素互相遮挡
    const gap = 24
    const maxWidth = 1600
    let x = gap
    let y = gap
    let rowHeight = 0
    const elements = []
    for (const id of NEW_COMPONENTS) {
      const size = catalog.entries.get(id).size
      if (x + size.w + gap > maxWidth && x > gap) {
        x = gap
        y += rowHeight + gap
        rowHeight = 0
      }
      elements.push(el(id, x, y, {}, null, id))
      x += size.w + gap
      rowHeight = Math.max(rowHeight, size.h)
    }
    const height = y + rowHeight + gap
    // 一条带转场的跳转，验证导出运行时的进入动画
    elements.push(el('comp-button', gap, height, { text: '打开目标页' }, { type: 'page', pageId: 'target', transition: 'slide-left' }, 'el-transition'))
    const gallery = model.defaultPage({ id: 'gallery', name: '组件画廊', width: maxWidth, height: height + 120 })
    gallery.elements = elements
    const target = model.defaultPage({ id: 'target', name: '目标页' })
    target.elements.push(el('comp-title', 40, 40, { text: '目标页面' }, null, 'target-title'))
    return {
      meta: { title: '目录 E2E', version: '1.0.0', updatedAt: new Date().toISOString() },
      sections: [],
      prototype: { startPageId: 'gallery', pages: [gallery, target] },
      annotations: [],
    }
  })

  // 1) 每个组件都渲染成真实元素
  const rendered = await browser.evaluate(`
    (() => {
      const ids = ${JSON.stringify(NEW_COMPONENTS)};
      return {
        missing: ids.filter((id) => !document.getElementById(id)),
        total: document.querySelectorAll('.el').length,
      };
    })()
  `)
  assert.deepEqual(rendered.missing, [], '所有新增组件都应渲染')
  assert.ok(rendered.total >= NEW_COMPONENTS.length + 1, `元素数量不足：${rendered.total}`)

  // 2) 所有语义控件都有标签；可点节点都已纳入运行时
  const semantics = await browser.evaluate(`
    (() => {
      const controls = [...document.querySelectorAll('#proto [data-ctrl]')];
      const labels = [...document.querySelectorAll('#proto [data-ctrl]')]
        .filter((node) => !(node.getAttribute('data-label') || '').trim()).length;
      const hotspots = [...document.querySelectorAll('#proto .hotspot')]
        .filter((node) => !(node.getAttribute('title') || '').trim()).length;
      return { count: controls.length, missingLabel: labels, missingHotspotTitle: hotspots };
    })()
  `)
  assert.ok(semantics.count > 80, `语义控件数量应足够多，实际 ${semantics.count}`)
  assert.equal(semantics.missingLabel, 0, '每个 data-ctrl 都必须有 data-label')
  assert.equal(semantics.missingHotspotTitle, 0, '每个热区都必须有 title')

  // 3) 下拉菜单：展开 → 收起
  const dropdown = await browser.evaluate(`
    (() => {
      const root = document.getElementById('comp-dropdown');
      const trigger = root.querySelector('[data-ctrl="button"]');
      const panel = root.querySelector('[data-ctrl-panel]');
      const before = panel.hidden;
      trigger.click();
      const afterOpen = panel.hidden;
      trigger.click();
      return { before, afterOpen, afterClose: panel.hidden };
    })()
  `)
  assert.deepEqual(dropdown, { before: false, afterOpen: true, afterClose: false }, '下拉菜单应能开合')

  // 4) 分段控制器：选中态互斥
  const segmented = await browser.evaluate(`
    (() => {
      const items = [...document.querySelectorAll('#comp-segmented [data-ctrl]')];
      items[1].click();
      return items.map((node) => node.getAttribute('data-active') === 'true');
    })()
  `)
  assert.deepEqual(segmented, [false, true, false], '分段控制器应互斥切换')

  // 5) 锚点导航：高亮跟随点击
  const anchor = await browser.evaluate(`
    (() => {
      const items = [...document.querySelectorAll('#comp-anchor [data-ctrl]')];
      items[2].click();
      return items.map((node) => node.getAttribute('data-active') === 'true');
    })()
  `)
  assert.equal(anchor.filter(Boolean).length, 1, '锚点始终只有一项高亮')
  assert.equal(anchor[2], true, '点击项应高亮')

  // 6) 标签关闭：只隐藏被关闭的那一个标签
  const tag = await browser.evaluate(`
    (() => {
      const root = document.getElementById('comp-tag');
      const card = root.querySelector('[data-card]');
      const close = card.querySelector('[data-ctrl][data-act="hide"]');
      close.click();
      return { hidden: card.hidden, remaining: [...root.querySelectorAll('[data-card]')].filter((node) => !node.hidden).length };
    })()
  `)
  assert.equal(tag.hidden, true, '点关闭应隐藏该标签')
  assert.ok(tag.remaining >= 1, '其它标签不受影响')

  // 7) 数字输入框：步进按钮真的改数值
  const stepper = await browser.evaluate(`
    (() => {
      const root = document.getElementById('comp-input-number');
      const value = root.querySelector('[data-step-value]');
      const before = Number(value.textContent);
      root.querySelector('[data-step="1"]').click();
      return { before, after: Number(value.textContent) };
    })()
  `)
  assert.equal(stepper.after, stepper.before + 1, '＋ 按钮应让数值加一')

  // 8) 时间 / 颜色 / 级联：选中项回写触发器
  const pickers = await browser.evaluate(`
    (() => {
      const pick = (rootId, optionIndex) => {
        const root = document.getElementById(rootId);
        const display = root.querySelector('[data-select-value]');
        const before = display.textContent.trim();
        const options = [...root.querySelectorAll('[data-option-value]')];
        options[optionIndex].click();
        return { before, after: display.textContent.trim(), expected: options[optionIndex].getAttribute('data-option-value') };
      };
      return { time: pick('comp-time-picker', 2), color: pick('comp-color-picker', 3), cascader: pick('comp-cascader', 0) };
    })()
  `)
  assert.notEqual(pickers.time.after, pickers.time.before, '时间选择应更新显示值')
  assert.match(pickers.time.after, /^\d{2}:\d{2}/)
  assert.equal(pickers.color.after, pickers.color.expected, '颜色选择应回写色值')
  assert.equal(pickers.cascader.after, pickers.cascader.expected, '级联选择应回写选项文字')

  // 9. 通知 / 对话框关闭，滑块与穿梭框存在语义控件
  const closing = await browser.evaluate(`
    (() => {
      const notification = document.querySelector('#comp-notification [data-card]');
      document.querySelector('#comp-notification [data-ctrl][data-act="hide"]').click();
      const dialog = document.getElementById('comp-dialog');
      dialog.querySelector('[data-ctrl][data-act="hide"]').click();
      return {
        notification: notification.hidden,
        dialog: dialog.hidden,
        slider: !!document.querySelector('#comp-slider [data-ctrl]'),
        transferRows: document.querySelectorAll('#comp-transfer [data-ctrl]').length,
        watermark: (document.getElementById('comp-watermark') || {}).textContent || '',
      };
    })()
  `)
  assert.equal(closing.notification, true, '通知可关闭')
  assert.equal(closing.dialog, true, '对话框可关闭')
  assert.equal(closing.slider, true, '滑块应带语义控件')
  assert.ok(closing.transferRows >= 4, '穿梭框条目应可点击')
  assert.match(closing.watermark, /内部资料/, '水印文字应渲染')

  // 10. 转场动画：进入目标页时播放一次，结束后清理
  const entering = await browser.evaluate(`
    (() => {
      const source = document.getElementById('el-transition');
      const attr = source.getAttribute('data-transition');
      source.click();
      const page = document.querySelector('.proto-page[data-page="target"]');
      return {
        attr,
        active: page.classList.contains('active'),
        enter: page.className.includes('proto-enter-slide-left'),
      };
    })()
  `)
  assert.equal(entering.attr, 'slide-left', '导出页应保留 data-transition')
  assert.equal(entering.active, true, '点击后应切到目标页')
  assert.equal(entering.enter, true, '进入目标页应播放转场动画')
  await new Promise((done) => setTimeout(done, 450))
  const cleaned = await browser.evaluate(`!document.querySelector('.proto-page[data-page="target"]').className.includes('proto-enter-')`)
  assert.equal(cleaned, true, '动画结束后应清理临时类名')
})
