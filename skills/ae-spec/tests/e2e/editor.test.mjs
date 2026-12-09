/**
 * 编辑器 E2E：真实启动 Vue 编辑项目，在浏览器里操作画布
 *
 * 这是唯一能证明「编辑器真的能用」的测试——之前的白屏 bug 正是因为只做字符串匹配而漏掉。
 *
 * 前置：Node 20+、npm 可用、本机有 Chromium。
 * 未满足时整组 skip 并说明原因（不假装通过）。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { chromiumPath, launchBrowser, makeProject, killProcessTree, waitFor, SKILL_DIR } from './helpers.mjs'

const HAS_BROWSER = Boolean(chromiumPath())
const SKIP = HAS_BROWSER ? undefined : '本机没有 Chromium 内核浏览器，跳过编辑器 E2E'

const { installEditor } = await import('../../assets/editor-template/lib/editor.mjs')

/** 起一个进程并等它打印出可用 URL。
 *  直接调用 vite 可执行文件，避免 npm 中间层导致 kill 不掉子进程。 */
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
    getOutput: () => output,
    kill: () => killProcessTree(child),
  }
}

/**
 * 准备一个可用的编辑项目：初始化 + 依赖已就绪。
 * 依赖安装在测试开始前由调用方保证（见 ensureDeps）。
 */
async function prepareEditor() {
  const project = makeProject()
  const info = installEditor({ cwd: project.root, slug: 'spec', date: '20260101', name: 'req-e2e' })
  return { project, info }
}

/**
 * 轮询等待 spec.json 落到期望状态。
 * 自动保存有 600ms 防抖，固定 sleep 在慢机器 / 并行跑测试时会偶发读早，这里只等结果不猜时间。
 */
async function waitSaved(specPath, predicate, timeoutMs = 10000) {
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

test('编辑器 E2E：真实启动 Vue 项目并操作画布', { skip: SKIP, timeout: 240000 }, async (t) => {
  // 前置：npm 可用（E2E 需要真实安装依赖）
  const npmCheck = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  })
  const npmOk = await new Promise((done) => npmCheck.on('exit', (code) => done(code === 0)))
  if (!npmOk) {
    t.diagnostic('npm 不可用，跳过编辑器 E2E')
    return
  }

  const { project, info } = await prepareEditor()
  let dev = null
  let browser = null
  try {
    // 安装依赖（一次性的，npm 有缓存后很快）
    const install = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], {
      cwd: info.editorDir,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    })
    const installCode = await new Promise((done) => install.on('exit', (code) => done(code)))
    assert.equal(installCode, 0, 'npm install 应成功')

    const port = 5300 + Math.floor(Math.random() * 400)
    dev = spawnDev(info.editorDir, port).collect()
    await dev.waitReady()

    browser = await launchBrowser()
    await browser.goto(`http://127.0.0.1:${port}/`, 800)

    // 1) 编辑器能真正渲染出界面（白屏 bug 的直接防线）
    // 组件库是异步 import 的，必须等它加载完再断言，否则会读到 0 项
    await waitFor(async () => {
      const count = await browser.evaluate('document.querySelectorAll(".catalog-item").length')
      return count > 50
    }, { timeout: 30000 })
    const shell = await browser.evaluate(`
      (() => ({
        catalogItems: document.querySelectorAll('.catalog-item').length,
        hasStage: !!document.querySelector('.stage'),
        hasToolbar: !!document.querySelector('.topbar-tools'),
        status: (document.querySelector('.status') || {}).textContent || '',
      }))()
    `)
    assert.ok(shell.catalogItems > 50, `组件库应加载完整，实际 ${shell.catalogItems} 项`)
    assert.equal(shell.hasStage, true, '画布舞台应存在')
    assert.equal(shell.hasToolbar, true, '工具栏应存在')

    // 1.5) 「预览导出」：浮层里是与交付页同源的只读页，可交互、可关闭
    const previewOpened = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.topbar-tools button')].find(b => b.textContent.trim() === '预览导出');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(previewOpened, true, '工具栏应有「预览导出」按钮')
    await waitFor(async () => await browser.evaluate(`
      (() => {
        const frame = document.querySelector('.preview-frame');
        return !!(frame && frame.contentDocument && frame.contentDocument.querySelector('.proto-page'));
      })()
    `), { timeout: 30000 })
    const previewState = await browser.evaluate(`
      (() => {
        const frame = document.querySelector('.preview-frame');
        const doc = frame && frame.contentDocument;
        return {
          pages: doc ? doc.querySelectorAll('.proto-page').length : 0,
          tabs: doc ? doc.querySelectorAll('[data-goto]').length : 0,
        };
      })()
    `)
    assert.ok(previewState.pages >= 1, '预览应渲染出原型页')
    assert.ok(previewState.tabs >= 1, '预览应带页面页签')
    const previewClosed = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.preview-head button')].find(b => /关闭预览/.test(b.textContent));
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(previewClosed, true, '预览应可关闭')
    await waitFor(async () => await browser.evaluate('!document.querySelector(".preview-overlay")'))

    // 2) 缩放必须是有效数值（NaN% 回归）
    const zoomText = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.topbar-tools button')]
          .map(b => b.textContent.trim())
          .find(t => /%$/.test(t));
        return btn || '';
      })()
    `)
    assert.match(zoomText, /^\d+%$/, `缩放显示应为有效百分比，实际 "${zoomText}"`)

    // 3) 点击组件库添加元素（真实鼠标）
    const before = await browser.evaluate('document.querySelectorAll(".el").length')
    const added = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.catalog-item')].find(b => b.textContent.includes('卡片'));
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(added, true, '组件库里应能找到「卡片」')
    await new Promise((done) => setTimeout(done, 500))
    const after = await browser.evaluate('document.querySelectorAll(".el").length')
    assert.equal(after, before + 1, '点击组件库应新增一个元素')

    // 4) 属性面板应按 propSchema 生成控件
    const panel = await browser.evaluate(`
      (() => ({
        title: (document.querySelector('.props-title') || {}).textContent || '',
        inputs: document.querySelectorAll('.props input, .props textarea, .props select').length,
      }))()
    `)
    assert.match(panel.title, /卡片/, '属性面板应显示当前元素')
    assert.ok(panel.inputs >= 2, `属性面板应生成控件，实际 ${panel.inputs} 个`)

    // 5) 就地改字写回 spec（编辑 → 失焦 → 等保存）
    const edited = await browser.evaluate(`
      (() => {
        const span = [...document.querySelectorAll('.el-inner [data-prop]')]
          .find(n => n.getAttribute('data-prop') === 'title');
        if (!span) return false;
        span.focus();
        span.textContent = 'E2E 改写的标题';
        span.dispatchEvent(new FocusEvent('blur'));
        return true;
      })()
    `)
    assert.equal(edited, true, '应能找到可就地编辑的字段')
    const saved = await waitSaved(info.workspace.specPath, (data) =>
      (data.prototype?.pages?.[0]?.elements || []).some((el) => el.catalogId === 'comp-card' && el.props?.title === 'E2E 改写的标题'))
    const savedEl = saved.prototype.pages[0].elements.find((el) => el.catalogId === 'comp-card')
    assert.equal(savedEl.props.title, 'E2E 改写的标题', '就地改字应实时写回 spec.json')

    // 6) 底色切换后组件跟随（页面 bg 写入 spec）
    const bgChanged = await browser.evaluate(`
      (() => {
        const selects = [...document.querySelectorAll('.topbar-tools select')];
        const bgSelect = selects.find(s => [...s.options].some(o => /科技蓝/.test(o.textContent)));
        if (!bgSelect) return { ok: false, reason: 'no-select', selects: selects.length };
        bgSelect.value = 'blue';
        bgSelect.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, value: bgSelect.value };
      })()
    `)
    assert.equal(bgChanged.ok, true, `应能找到底色选择器：${JSON.stringify(bgChanged)}`)
    const savedBg = await waitSaved(info.workspace.specPath, (data) => data.prototype?.pages?.[0]?.bg === 'blue')
    assert.equal(savedBg.prototype.pages[0].bg, 'blue', '切换底色应写入 spec.json')
    assert.equal(savedBg.prototype.pages[0].theme, 'dark', '深色底应同步 theme')

    // 7) 载入接口可用（构建与检查走 CLI，编辑器不再重复入口）
    const loadCheck = await browser.evaluate('fetch("/api/load").then(r => r.json())')
    assert.equal(loadCheck.ok, true, '编辑器载入接口应可用')
    assert.ok(loadCheck.spec && loadCheck.spec.prototype, '载入接口应返回规格')

    // 8) 每一处文字都能改字号：点中文字 → 面板改字号 → 写入 textStyles
    const styled = await browser.evaluate(`
      (() => {
        const span = document.querySelector('.el-inner [data-prop]');
        if (!span) return false;
        span.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(styled, true, '应有可点选的文字')
    await new Promise((done) => setTimeout(done, 300))
    const changedSize = await browser.evaluate(`
      (() => {
        const input = [...document.querySelectorAll('.props input[type="number"]')]
          .find((node) => (node.closest('label') || {}).textContent?.includes('字号'));
        if (!input) return false;
        input.value = '26';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(changedSize, true, '属性面板应有字号输入')
    const savedStyle = await waitSaved(info.workspace.specPath, (data) =>
      (data.prototype?.pages?.[0]?.elements || []).some((el) => el.textStyles && Object.values(el.textStyles).some((style) => style?.fs === 26)))
    const styledEl = savedStyle.prototype.pages[0].elements.find((el) => el.textStyles && Object.keys(el.textStyles).length)
    assert.ok(styledEl, '文字样式应写入 spec.json')
    assert.equal(Object.values(styledEl.textStyles)[0].fs, 26, '字号覆盖应持久化')

    // 9) Ctrl+C / Ctrl+V 复制粘贴元素
    const beforePaste = Number(await browser.evaluate('document.querySelectorAll(".el").length'))
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true }))`)
    await new Promise((done) => setTimeout(done, 120))
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true }))`)
    await new Promise((done) => setTimeout(done, 700))
    const afterPaste = Number(await browser.evaluate('document.querySelectorAll(".el").length'))
    assert.equal(afterPaste, beforePaste + 1, 'Ctrl+C / Ctrl+V 应复制出一个新元素')

    // 10) Ctrl+A 全选 + Ctrl+G 组合；复制整页粘贴为新页
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }))`)
    await new Promise((done) => setTimeout(done, 120))
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', ctrlKey: true }))`)
    // 等组合真正落盘，而不是猜一个固定时间
    const grouped = await waitSaved(info.workspace.specPath, (data) => {
      const list = data.prototype?.pages?.[0]?.elements || []
      return list.length > 0 && list.every((el) => el.groupId)
    })
    const pageElements = grouped.prototype.pages[0].elements
    const groupIds = new Set(pageElements.map((el) => el.groupId).filter(Boolean))
    assert.equal(groupIds.size, 1, '全选后组合应只产生一个 groupId')
    assert.equal(pageElements.filter((el) => el.groupId).length, pageElements.length, '全部元素都应进入组合')

    const pagesBefore = grouped.prototype.pages.length
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, shiftKey: true }))`)
    await new Promise((done) => setTimeout(done, 150))
    await browser.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, shiftKey: true }))`)
    await new Promise((done) => setTimeout(done, 1500))
    const paged = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    assert.equal(paged.prototype.pages.length, pagesBefore + 1, 'Ctrl+Shift+C / V 应粘贴出一个新页')
    const copiedPage = paged.prototype.pages[paged.prototype.pages.length - 1]
    const sourceGroup = pageElements[0].groupId
    assert.equal(copiedPage.elements.length, pageElements.length, '整页复制应带全部元素')
    assert.notEqual(copiedPage.elements[0].groupId, sourceGroup, '新页的组合 id 必须换新')
    assert.equal(
      new Set(copiedPage.elements.map((el) => el.groupId)).size,
      1,
      '新页内部仍保持一个组合',
    )

    // 10.5) 设计图导出：独立 SVG 也要带上画布基础样式与字体，并去掉编辑器装饰
    const designExport = await browser.evaluate(`
      (() => {
        window.__design = null;
        window.__designName = '';
        const origCreate = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (blob) => { blob.text().then((t) => { window.__design = t }); return origCreate(blob) };
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          window.__designName = this.download;
          HTMLAnchorElement.prototype.click = origClick;
        };
        const btn = [...document.querySelectorAll('.topbar-tools button')].find(b => b.textContent.trim() === '导出 SVG');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(designExport, true, '原型视图应能导出 SVG')
    await waitFor(async () => await browser.evaluate('!!window.__design'), { timeout: 15000 })
    const designSvg = await browser.evaluate('window.__design')
    assert.match(designSvg, /\.el\{position:absolute\}/, '设计图应保留元素绝对定位')
    assert.match(designSvg, /font:14px\/1\.5/, '设计图应保留页面字体')
    assert.ok(!designSvg.includes('class="hotspot"'), '设计图不应包含热区')
    assert.ok(!designSvg.includes('resize-handle'), '设计图不应包含缩放手柄')

    // 10.6) PNG 设计图：同一份 SVG 经 canvas 转成真实 PNG 下载
    const pngExport = await browser.evaluate(`
      (() => {
        window.__png = null;
        window.__pngName = '';
        const origCreate = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (blob) => { window.__png = { type: blob.type, size: blob.size }; return origCreate(blob) };
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          window.__pngName = this.download;
          HTMLAnchorElement.prototype.click = origClick;
        };
        const btn = [...document.querySelectorAll('.topbar-tools button')].find(b => b.textContent.trim() === '导出 PNG');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(pngExport, true, '原型视图应能导出 PNG')
    await waitFor(async () => await browser.evaluate('!!(window.__png && window.__pngName)'), { timeout: 20000 })
    const png = await browser.evaluate('({ name: window.__pngName, type: window.__png.type, size: window.__png.size })')
    assert.match(png.name, /\.png$/, 'PNG 文件名应以 .png 结尾')
    assert.equal(png.type, 'image/png')
    assert.ok(png.size > 0, 'PNG 不能是空文件')

    // 11) 文档视图：Markdown 编辑、预览与实时写回
    const switched = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.view-switch button')].find(b => b.textContent.trim() === '文档');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(switched, true, '顶部应有「文档」视图切换')
    await new Promise((done) => setTimeout(done, 400))
    const docShell = await browser.evaluate(`
      (() => ({
        title: !!document.querySelector('.doc-section-title'),
        editor: !!document.querySelector('.doc-markdown'),
        preview: !!document.querySelector('.doc-preview'),
        insertBtn: [...document.querySelectorAll('.doc-snippet-bar button')].some(b => /插入到光标/.test(b.textContent)),
        annoToggle: !!document.querySelector('.doc-anno-toggle'),
      }))()
    `)
    assert.equal(docShell.title, true, '文档面板应显示章节标题输入')
    assert.equal(docShell.editor, true, '文档面板应提供 Markdown 编辑区')
    assert.equal(docShell.preview, true, '分栏模式应有预览区')
    assert.equal(docShell.insertBtn, true, '应能插入结构化模板')
    assert.equal(docShell.annoToggle, true, '应能展开文档批注')

    const renamed = await browser.evaluate(`
      (() => {
        const input = document.querySelector('.doc-section-title');
        if (!input) return false;
        input.value = 'E2E 章节标题';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(renamed, true)
    await new Promise((done) => setTimeout(done, 1200))
    const savedDoc = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    assert.equal(savedDoc.sections[0].title, 'E2E 章节标题', '改章节标题应写回 spec.json')

    const md = [
      '## E2E 章节',
      '',
      '- 作为管理员，我希望删除用户',
      '',
      '| 字段 | 类型 |',
      '| --- | --- |',
      '| id | string |',
    ].join('\n')
    const mdEdited = await browser.evaluate(`
      (() => {
        const area = document.querySelector('.doc-markdown');
        if (!area) return false;
        area.value = ${JSON.stringify(md)};
        area.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(mdEdited, true)
    await new Promise((done) => setTimeout(done, 1200))
    const savedMd = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    const docModel = await import('../../assets/editor-template/lib/docs.mjs')
    const docPath = join(info.workspace.dir, docModel.sectionDocFile(savedMd.sections[0]))
    assert.equal(readFileSync(docPath, 'utf8'), md, 'Markdown 正文应写回 docs/*.md')
    assert.equal('markdown' in savedMd.sections[0], false, 'spec.json 只存目录，不内嵌正文')

    const previewClicked = await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.doc-mode button')].find(b => b.textContent.trim() === '预览');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(previewClicked, true, '应能切到预览模式')
    await new Promise((done) => setTimeout(done, 300))
    const preview = await browser.evaluate(`
      (() => ({
        text: (document.querySelector('.doc-preview h2') || {}).textContent || '',
        table: !!document.querySelector('.doc-preview table'),
        list: !!document.querySelector('.doc-preview ul'),
      }))()
    `)
    assert.match(preview.text, /E2E 章节/)
    assert.equal(preview.table, true, 'Markdown 表格应渲染')
    assert.equal(preview.list, true, 'Markdown 列表应渲染')

    // 分栏模式：编辑区与预览区滚动条按比例同步
    const scrollSync = await browser.evaluate(`
      (async () => {
        const splitBtn = [...document.querySelectorAll('.doc-mode button')].find(b => b.textContent.trim() === '分栏');
        if (!splitBtn) return null;
        splitBtn.click();
        await new Promise((done) => setTimeout(done, 150));
        const area = document.querySelector('.doc-markdown');
        if (!area) return null;
        const long = Array.from({ length: 200 }, (_, i) => '- 同步滚动第 ' + (i + 1) + ' 行').join('\\n');
        area.value = long;
        area.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((done) => setTimeout(done, 300));
        const preview = document.querySelector('.doc-preview');
        if (!preview) return null;
        const areaMax = area.scrollHeight - area.clientHeight;
        const previewMax = preview.scrollHeight - preview.clientHeight;
        area.scrollTop = Math.round(areaMax / 2);
        area.dispatchEvent(new Event('scroll'));
        await new Promise((done) => setTimeout(done, 150));
        const previewTop = preview.scrollTop;
        const areaTopBefore = area.scrollTop;
        preview.scrollTop = 0;
        preview.dispatchEvent(new Event('scroll'));
        await new Promise((done) => setTimeout(done, 150));
        return { areaMax, previewMax, previewTop, areaTopBefore, areaTopAfterPreview: area.scrollTop };
      })()
    `)
    assert.ok(scrollSync, '分栏模式应有编辑区与预览区')
    assert.ok(scrollSync.areaMax > 0 && scrollSync.previewMax > 0, '长文档在分栏下两栏都应可滚动')
    assert.ok(scrollSync.previewTop > 0, '滚动编辑区时预览区应同步滚动')
    assert.ok(scrollSync.areaTopAfterPreview < scrollSync.areaTopBefore, '滚动预览区时编辑区应反向同步')

    // 12) 文档批注：新建 → 改状态（锚点由章节派生，不再手填 pageId）
    const pageId = savedMd.prototype.pages[0].id
    const opened = await browser.evaluate(`
      (() => {
        const btn = document.querySelector('.doc-anno-toggle');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(opened, true, '应能展开文档批注抽屉')
    await new Promise((done) => setTimeout(done, 400))

    const draftFilled = await browser.evaluate(`
      (() => {
        const area = document.querySelector('.doc-anno-panel .anno-create textarea');
        if (!area) return false;
        area.value = 'E2E 文档批注';
        area.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(draftFilled, true, '文档批注面板应有输入框')
    await new Promise((done) => setTimeout(done, 200))
    const created = await browser.evaluate(`
      (() => {
        const btn = document.querySelector('.doc-anno-panel .anno-create button');
        if (!btn || btn.disabled) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(created, true, '文档批注面板应能新建批注')
    await new Promise((done) => setTimeout(done, 1200))
    const savedAnno = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    const target = savedAnno.annotations.find((item) => item.text === 'E2E 文档批注')
    assert.ok(target, '新建文档批注应写回 spec.json')
    assert.equal(target.targetId, savedAnno.sections[0].id, '文档批注锚定章节')
    assert.equal('scope' in target, false, '批注不再写入冗余 scope')
    assert.equal('pageId' in target, false, '批注不再写入冗余 pageId')
    assert.equal(target.status, 'open', '新批注默认未处理')

    const statusChanged = await browser.evaluate(`
      (() => {
        const card = [...document.querySelectorAll('.doc-anno-panel .anno-card')]
          .find(c => (c.querySelector('.anno-text') || {}).value === 'E2E 文档批注');
        if (!card) return false;
        const select = [...card.querySelectorAll('.anno-card-meta select')][2];
        select.value = 'resolved';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(statusChanged, true, '文档批注应能改状态')
    await new Promise((done) => setTimeout(done, 1200))
    const resolved = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    assert.equal(
      resolved.annotations.find((item) => item.id === target.id).status,
      'resolved',
      '文档批注状态变更应写回 spec.json',
    )

    // 回到文档视图，继续验证章节 ↔ 页面绑定
    await browser.evaluate(`
      (() => {
        const btn = [...document.querySelectorAll('.view-switch button')].find(b => b.textContent.trim() === '文档');
        if (btn) btn.click();
      })()
    `)
    await new Promise((done) => setTimeout(done, 400))

    // 13) 文档章节默认关联首页；可取消再重新关联，双向跳转
    const initialLink = await browser.evaluate(`
      (() => ({
        chip: !!document.querySelector('.doc-page-chip'),
      }))()
    `)
    assert.equal(initialLink.chip, true, '新建骨架的章节应默认关联首页')

    // 取消关联 → pageIds 清空
    const unlinked = await browser.evaluate(`
      (() => {
        const btn = document.querySelector('.doc-page-remove');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(unlinked, true, '已关联页面应提供取消关联')
    await new Promise((done) => setTimeout(done, 1200))
    const afterUnlink = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    assert.deepEqual(afterUnlink.sections[0].pageIds, [], '取消关联应写回空 pageIds')

    const linkPicked = await browser.evaluate(`
      (() => {
        const select = document.querySelector('.doc-link-select');
        if (!select) return false;
        select.value = ${JSON.stringify(pageId)};
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()
    `)
    assert.equal(linkPicked, true, '文档章节应能选择关联的原型页')
    await new Promise((done) => setTimeout(done, 200))
    const linkAdded = await browser.evaluate(`
      (() => {
        const btn = document.querySelector('.doc-link-add');
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `)
    assert.equal(linkAdded, true, '应有「关联」按钮')
    await new Promise((done) => setTimeout(done, 1200))
    const linkedSpec = JSON.parse(readFileSync(info.workspace.specPath, 'utf8'))
    assert.deepEqual(linkedSpec.sections[0].pageIds, [pageId], '章节关联页面应写回 spec.json')

    const jumpedChip = await browser.evaluate(`
      (() => {
        const chip = document.querySelector('.doc-page-chip');
        if (!chip) return false;
        chip.click();
        return true;
      })()
    `)
    assert.equal(jumpedChip, true, '文档里应出现已关联的页面')
    await new Promise((done) => setTimeout(done, 400))
    const reverse = await browser.evaluate(`
      (() => ({
        onPrototype: !!document.querySelector('.stage'),
        sectionCount: document.querySelectorAll('.page-sections button').length,
      }))()
    `)
    assert.equal(reverse.onPrototype, true, '点页面名应跳回原型视图')
    assert.ok(reverse.sectionCount >= 1, '原型页右侧应反查并显示所属需求章节')
  } finally {
    if (browser) await browser.close()
    if (dev) await dev.kill()
    // 目录删除交给脱离进程，避免 Windows 上同步删除 node_modules 拖住测试进程
    project.cleanup()
  }
})
