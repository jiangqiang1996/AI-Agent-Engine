/**
 * 多页面 HTML 原型工程导出（零依赖）
 *
 * 产物是一个可双击打开、可二次开发的静态工程：
 *   <工作区>/dist/prototype-html/
 *     index.html                 页面索引
 *     README.md                  结构与二次开发说明
 *     pages/<页面>.html          每个原型页一份（当前页 + 全部叠加页内联）
 *     assets/css/*.css           公共样式（基础 / 原型 / 控件）
 *     assets/js/pages.js         页面清单
 *     assets/js/runtime.js       原型运行时（与 spec.html 内联的是同一个函数源）
 *     assets/js/main.js          注入页面索引、挂多文档 adapter、启动运行时
 *     assets/images/*            图片素材
 *
 * 多页面模式只把「当前页 + 全部叠加页」写进一份文档：跳到别的整页由运行时
 * adapter 做真实文件跳转，弹窗 / 抽屉仍在文档内叠加，行为与 spec.html 一致。
 * 检查未通过时不写任何产物。
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

import { PAGE_PRESENTS, pageBackground } from '../src/constants.js'
import { runPrototype } from '../src/prototype-runtime.js'
import { escapeHtml } from '../src/render.js'
import { runCheck } from './check.mjs'
import { isImageFile, normalizePresent, prototypePages } from './model.mjs'
import { artifactName, atomicWriteText, avoidWindowsReservedName, isInside, isInsideReal } from './paths.mjs'
import { BASE_STYLE, CONTROL_STYLE, PROTO_STYLE, renderPageMarkup } from './static.mjs'
import { createZip } from './zip.mjs'

/** 工程目录名（位于 <工作区>/dist/ 下） */
export const PROJECT_DIR_NAME = 'prototype-html'

/* ------------------------------------------------------------------ *
 * 工程内的样式：在共享样式之上补工程外壳
 * ------------------------------------------------------------------ */

/** 索引页与工程外壳（追加在 base.css 之后） */
const PROJECT_BASE_CSS = [
  '/* 多页面原型工程外壳 */',
  'html,body{height:100%}',
  '.mpp-index{max-width:900px;margin:0 auto;padding:44px 24px 80px}',
  '.mpp-index h1{font-size:26px;margin:0 0 6px}',
  '.mpp-sub{color:var(--muted);margin:0 0 28px}',
  '.mpp-list{list-style:none;margin:0;padding:0;display:grid;gap:10px}',
  '.mpp-list li{display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 16px}',
  '.mpp-list a{color:var(--accent);text-decoration:none;font-weight:600}',
  '.mpp-list a:hover{text-decoration:underline}',
  '.mpp-tag{margin-left:auto;color:var(--muted);font-size:12px;border:1px solid var(--line);border-radius:999px;padding:2px 10px;white-space:nowrap}',
  '.mpp-note{margin-top:28px;color:var(--muted);font-size:13px}',
  'a.proto-btn{display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)}',
].join('\n')

/** 原型页占满视口（追加在 prototype.css 之后） */
const PROJECT_PROTO_CSS = [
  '/* 多页面工程：页面本身占满视口，不保留原型查看器外壳 */',
  'html,body{height:100%}',
  'body{overflow:hidden}',
  '.proto{height:100%;margin:0;display:flex;flex-direction:column;padding:0}',
  '.proto-viewport{border:0;border-radius:0;background:transparent;padding:0;min-height:0}',
].join('\n')

/* ------------------------------------------------------------------ *
 * 路径与素材
 * ------------------------------------------------------------------ */

/** 页面 id → 安全的 HTML 文件名（同一批内去重由调用方负责） */
export function projectPageFileName(id) {
  const safe = String(id == null ? '' : id)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
    .replace(/[-.]+$/g, '')
  // Windows 设备名（con / aux / lpt1…）带扩展名也不能做文件
  return `${avoidWindowsReservedName(safe || 'page', '-page')}.html`
}

/** 递归列出目录下的文件（相对 root 的正斜杠路径） */
function walkFiles(root) {
  const out = []
  if (!root || !existsSync(root)) return out
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(relative(root, full).split(sep).join('/'))
    }
  }
  visit(root)
  return out.sort()
}

/** 图片在工作区内的相对路径 → 工程内路径 */
function projectImagePath(src) {
  const clean = String(src || '').replace(/\\/g, '/').replace(/^\.\//, '')
  return clean.startsWith('assets/')
    ? `assets/images/${clean.slice('assets/'.length)}`
    : `assets/images/${clean}`
}

/* ------------------------------------------------------------------ *
 * 工程文件模板
 * ------------------------------------------------------------------ */

function pagesScript(pages, fileNames) {
  const list = pages.map((page) => ({
    id: page.id,
    name: page.name || page.id,
    file: fileNames.get(page.id),
    present: normalizePresent(page.present),
    width: Math.round(Number(page.width) || 1440),
    height: Math.round(Number(page.height) || 900),
    // 元素 id 让跨文档 hash 深链能定位到具体元素
    elements: (Array.isArray(page.elements) ? page.elements : [])
      .filter((element) => element && element.id && !element.hidden)
      .map((element) => element.id),
  }))
  return [
    '/* 页面清单：运行时导航与 spec-data 都从这里来 */',
    `window.PROTO_PAGES = ${JSON.stringify(list, null, 2)}`,
    '',
  ].join('\n')
}

function runtimeScript() {
  return [
    '/* 由原型运行时生成：与 dist/spec.html 内联的是同一个函数源 */',
    '(function () {',
    runPrototype.toString(),
    '  window.runPrototype = runPrototype',
    '})()',
    '',
  ].join('\n')
}

function mainScript() {
  return [
    '(function () {',
    '  var pages = window.PROTO_PAGES || []',
    '  var files = {}',
    '  for (var i = 0; i < pages.length; i += 1) files[pages[i].id] = pages[i].file',
    '',
    '  // 运行时通过 spec-data 读取页面名索引（同名菜单项可直接跳转）',
    "  var data = document.createElement('script')",
    "  data.type = 'application/json'",
    "  data.id = 'spec-data'",
    '  data.textContent = JSON.stringify({',
    '    prototype: {',
    '      pages: pages.map(function (page) {',
    '        return {',
    '          id: page.id,',
    '          name: page.name,',
    '          elements: (page.elements || []).map(function (id) { return { id: id } }),',
    '        }',
    '      }),',
    '    },',
    '  })',
    '  document.body.appendChild(data)',
    '',
    '  window.runPrototype({',
    '    // 目标页在另一份文档：走真实文件跳转（hash 可定位到具体元素）',
    '    navigate: function (id, hash) {',
    "      if (files[id]) window.location.href = files[id] + (hash ? '#' + hash : '')",
    '    },',
    '    // 没有页内历史时退回浏览器历史，再兜底到索引页',
    '    back: function () {',
    '      if (window.history.length > 1) window.history.back()',
    "      else window.location.href = '../index.html'",
    '    },',
    '  })',
    '})()',
    '',
  ].join('\n')
}

function pageDocument({ page, markup }) {
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(page.name || page.id)} · 原型</title>`,
    '<link rel="stylesheet" href="../assets/css/base.css">',
    '<link rel="stylesheet" href="../assets/css/prototype.css">',
    '<link rel="stylesheet" href="../assets/css/controls.css">',
    '</head>',
    '<body>',
    // 只有页面本身：不放原型查看器的页签 / 返回 / 重置 / 全屏栏
    `<section class="proto" id="proto" data-start="${escapeHtml(page.id)}" style="background:${escapeHtml(pageBackground(page))}">`,
    `<div class="proto-viewport"><div class="proto-fit"><div class="proto-stage">${markup}</div></div></div>`,
    '</section>',
    '<script src="../assets/js/pages.js"></script>',
    '<script src="../assets/js/runtime.js"></script>',
    '<script src="../assets/js/main.js"></script>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

function indexDocument(spec, pages, fileNames) {
  const meta = spec.meta || {}
  const startPage = pages.find((page) => page.id === (spec.prototype && spec.prototype.startPageId)) || pages[0] || null
  const items = pages.map((page) => {
    const present = normalizePresent(page.present)
    const tag = PAGE_PRESENTS[present] || present
    const size = `${Math.round(Number(page.width) || 1440)}×${Math.round(Number(page.height) || 900)}`
    const mark = startPage && page.id === startPage.id ? ' · 起始页' : ''
    return `      <li><a href="pages/${escapeHtml(fileNames.get(page.id))}">${escapeHtml(page.name || page.id)}</a><span class="mpp-tag">${tag} · ${size}${mark}</span></li>`
  }).join('\n')
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(meta.title || '原型工程')}</title>`,
    '<link rel="stylesheet" href="assets/css/base.css">',
    '</head>',
    '<body>',
    '<main class="mpp-index">',
    `  <h1>${escapeHtml(meta.title || '原型工程')}</h1>`,
    `  <p class="mpp-sub">多页面 HTML 原型工程 · 共 ${pages.length} 页${startPage ? ` · 起始页「${escapeHtml(startPage.name || startPage.id)}」` : ''}</p>`,
    '  <ul class="mpp-list">',
    items,
    '  </ul>',
    '  <p class="mpp-note">双击任意页面即可离线查看；跳转是真实文件跳转，弹窗 / 抽屉在页面内叠加。</p>',
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

/** Markdown 表格单元格：竖线与换行会破坏表格结构 */
function mdCell(value) {
  return String(value == null ? '' : value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').trim()
}

function readmeDocument(spec, pages, fileNames) {
  const meta = spec.meta || {}
  const pageRows = pages
    .map((page) => `| \`pages/${fileNames.get(page.id)}\` | ${mdCell(page.name || page.id)} | ${normalizePresent(page.present)} |`)
    .join('\n')
  return [
    `# ${meta.title || '原型工程'} · 多页面 HTML 原型`,
    '',
    '由需求规格编辑器导出的静态原型工程：没有构建步骤、没有第三方依赖，双击 HTML 即可打开。',
    '每个页面都是独立的完整 HTML，打开即是页面本身（全屏，没有原型查看器工具栏）。',
    '',
    '## 怎么打开',
    '',
    '1. 双击 `index.html` 看页面索引；',
    '2. 双击 `pages/` 下任意页面直接进入该页；',
    '3. 也可以整目录丢到任意静态托管（Nginx / GitHub Pages / OSS）。',
    '',
    '## 目录结构',
    '',
    '```',
    'index.html                 页面索引',
    'pages/<页面>.html          每个原型页一份',
    'assets/css/base.css       基础重置、排版、索引页',
    'assets/css/prototype.css  页面画布、弹层、全屏',
    'assets/css/controls.css   组件内控件、热区、提示',
    'assets/js/pages.js        页面清单（id / 名称 / 文件 / 呈现方式 / 分辨率 / 元素 id）',
    'assets/js/runtime.js      原型运行时（页签、跳转、弹层、控件交互、地图下钻）',
    'assets/js/main.js         启动入口：注入页面索引、挂多文档 adapter',
    'assets/images/            图片素材',
    '```',
    '',
    '## 页面清单',
    '',
    '| 文件 | 名称 | 呈现方式 |',
    '|---|---|---|',
    pageRows,
    '',
    '## 二次开发',
    '',
    '- **改页面内容**：直接编辑 `pages/*.html`。元素是导出时的渲染快照，改文字 / 结构都在这里。',
    '- **改共享样式**：`assets/css/`，三个文件分别对应基础、原型画布、控件。',
    '- **改交互**：`assets/js/runtime.js` 是完整运行时；`main.js` 只做启动与跳转适配。',
    '- **改页面清单**：`assets/js/pages.js`；新增页面时同时复制一份 `pages/*.html`。',
    '- **换素材**：替换 `assets/images/` 下的文件，保持文件名。',
    '',
    '## 已知边界',
    '',
    '- 普通的整页跳转会打开另一份 HTML；弹窗 / 抽屉页会内联进每个页面文档并在当前页叠加。',
    '- 表单、菜单等控件由组件自带的交互渲染提供：有 `interactive` 实现的部件输出真实原生控件（可输入、可选择、可切换），',
    '  其余部件仍是高保真视觉快照。',
    '- 这是交互原型，不是生产应用：绝对坐标布局、没有数据层与业务逻辑。',
    '- 目录组件是导出时的快照：要改组件外观或行为，请回需求规格编辑器修改后重新导出。',
    '',
    '> 页面文档里只内联当前页与叠加页；运行时会把跳到其它整页的点击转成真实文件跳转。',
    '',
  ].join('\n')
}

/* ------------------------------------------------------------------ *
 * 生成与写盘
 * ------------------------------------------------------------------ */

/**
 * 生成工程文件（不写盘）。
 * @param {{spec:object, workspace:object, catalog?:Map<string,object>}} options
 * @returns {{entries:Array<{path:string,content:string|Buffer}>, pages:number, images:number}}
 */
export function buildPrototypeProject(options = {}) {
  const spec = options.spec || {}
  const workspace = options.workspace
  const catalog = options.catalog
  const pages = prototypePages(spec)

  const fileNames = new Map()
  // 文件名在 Windows / macOS 上大小写不敏感：去重也用同一口径，避免两个页面写同一个文件
  const used = new Set()
  for (const page of pages) {
    const base = projectPageFileName(page.id)
    let name = base
    let n = 2
    while (used.has(name.toLowerCase())) {
      name = base.replace(/\.html$/, `-${n}.html`)
      n += 1
    }
    used.add(name.toLowerCase())
    fileNames.set(page.id, name)
  }

  // 图片改写成工程内路径，并记录需要额外复制的素材
  const clone = JSON.parse(JSON.stringify(spec))
  const extraImages = new Map()
  for (const page of prototypePages(clone)) {
    for (const element of Array.isArray(page.elements) ? page.elements : []) {
      if (!element || element.kind !== 'image' || !element.src || /^data:/i.test(element.src)) continue
      const original = element.src
      const target = projectImagePath(original)
      element.src = `../${target}`
      if (!String(original).replace(/\\/g, '/').replace(/^\.\//, '').startsWith('assets/')) {
        // 工作区之外一律不读：正常流程已被 check 拦截，这里再做一次防御
        const abs = resolve(workspace.dir, original)
        if (isInside(workspace.dir, abs) && isInsideReal(workspace.dir, abs) && existsSync(abs) && isImageFile(abs)) extraImages.set(target, readFileSync(abs))
      }
    }
  }

  const renderPages = prototypePages(clone)
  const pageIndex = pages.map((page) => ({ id: page.id, name: page.name || page.id }))
  const startPageId = pages.some((page) => page.id === (spec.prototype && spec.prototype.startPageId))
    ? spec.prototype.startPageId
    : (pages[0] ? pages[0].id : '')
  const overlays = renderPages.filter((page) => normalizePresent(page.present) !== 'page')
  const noAnnotations = new Map()

  const entries = []
  const push = (path, content) => entries.push({ path, content })

  for (const page of renderPages) {
    const included = [page, ...overlays.filter((overlay) => overlay.id !== page.id)]
    const markup = included
      .map((item) => renderPageMarkup(item, noAnnotations, catalog, pageIndex, { interactive: true, allowParentAssets: true }))
      .join('')
    push(`pages/${fileNames.get(page.id)}`, pageDocument({ page, markup }))
  }

  push('index.html', indexDocument(spec, pages, fileNames))
  push('README.md', readmeDocument(spec, pages, fileNames))
  push('assets/css/base.css', `${BASE_STYLE.join('\n')}\n${PROJECT_BASE_CSS}\n`)
  push('assets/css/prototype.css', `${PROTO_STYLE.join('\n')}\n${PROJECT_PROTO_CSS}\n`)
  push('assets/css/controls.css', `${CONTROL_STYLE.join('\n')}\n`)
  push('assets/js/pages.js', pagesScript(pages, fileNames))
  push('assets/js/runtime.js', runtimeScript())
  push('assets/js/main.js', mainScript())

  let images = 0
  if (workspace && workspace.assetsDir && existsSync(workspace.assetsDir)) {
    if (!isInsideReal(workspace.dir, workspace.assetsDir)) {
      throw new Error(`素材路径指向工作区外：${workspace.assetsDir}`)
    }
    for (const rel of walkFiles(workspace.assetsDir)) {
      // 只复制受支持的图片：assets/ 里误放的其它文件不应进入交付工程
      if (!isImageFile(rel)) continue
      push(`assets/images/${rel}`, readFileSync(join(workspace.assetsDir, rel)))
      images += 1
    }
  }
  for (const [path, content] of extraImages) {
    if (entries.some((entry) => entry.path === path)) continue
    push(path, content)
    images += 1
  }

  // 按代码单元排序：与运行环境的语言 / ICU 数据无关，产物顺序稳定
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return { entries, pages: pages.length, images }
}

/**
 * 检查 → 生成 → 写入 <工作区>/dist/prototype-html/。
 * 失败（检查未通过）时不写任何产物。
 * @param {{cwd?:string,slug?:string,date?:string,name?:string,workspace?:object}} opts
 */
export async function runPrototypeExport(opts = {}) {
  const checked = await runCheck(opts)
  const workspace = checked.workspace
  const projectDir = join(workspace.distDir, PROJECT_DIR_NAME)
  const title = artifactName((checked.spec.meta && checked.spec.meta.title) || workspace.name, workspace.name)
  // 用工作区日期层而不是「今天」：同一份规格无论哪天重新导出，产物名都稳定
  const zipName = `${title}-原型-${workspace.date}.zip`

  if (!checked.ok) {
    return { ...checked, wrote: false, projectDir, zipName, entries: [], zip: null, pages: 0, images: 0 }
  }

  const project = buildPrototypeProject({ spec: checked.spec, workspace, catalog: checked.catalog.entries })
  // 先写临时目录再整体替换：写一半失败时不会留下可被误用的半成品
  const stagingDir = `${projectDir}.staging-${process.pid}`
  rmSync(stagingDir, { recursive: true, force: true })
  try {
    for (const entry of project.entries) {
      const full = join(stagingDir, ...entry.path.split('/'))
      if (Buffer.isBuffer(entry.content)) {
        mkdirSync(dirname(full), { recursive: true })
        writeFileSync(full, entry.content)
      } else {
        atomicWriteText(full, entry.content)
      }
    }
    rmSync(projectDir, { recursive: true, force: true })
    renameSync(stagingDir, projectDir)
  } catch (error) {
    rmSync(stagingDir, { recursive: true, force: true })
    throw error
  }
  const zip = createZip(project.entries.map((entry) => ({ name: `${PROJECT_DIR_NAME}/${entry.path}`, data: entry.content })))

  return {
    ...checked,
    wrote: true,
    projectDir,
    zipName,
    entries: project.entries,
    zip,
    pages: project.pages,
    images: project.images,
  }
}
