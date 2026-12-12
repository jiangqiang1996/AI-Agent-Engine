import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { getByPath, setByPath } from '../assets/editor-template/src/model.js'
import { elementHtml } from '../assets/editor-template/src/render.js'
import { buildDesignSvg, svgDataUrl } from '../assets/editor-template/src/export-image.js'
import { PAGE_BACKGROUNDS, pageBackground, pageTheme, presetOf } from '../assets/editor-template/src/constants.js'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE_DIR = join(SKILL_DIR, 'assets', 'editor-template')
const SRC_DIR = join(TEMPLATE_DIR, 'src')

function read(rel) {
  return readFileSync(join(TEMPLATE_DIR, rel), 'utf8')
}

function listSrc(dir = SRC_DIR, base = SRC_DIR) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listSrc(full, base))
    else out.push(full.slice(base.length + 1).split('\\').join('/'))
  }
  return out.sort()
}

test('Vue 编辑项目模板齐全，且不残留 React 痕迹', () => {
  for (const rel of [
    'package.json',
    'vite.config.js',
    'index.html',
    'lib/check.mjs',
    'lib/build.mjs',
    'lib/bundle.mjs',
    'lib/model.mjs',
    'lib/docs.mjs',
    'lib/paths.mjs',
    'lib/scaffold.mjs',
    'lib/static.mjs',
    'lib/report.mjs',
    'catalog/rule.js',
    'src/main.js',
    'src/App.vue',
    'src/model.js',
    'src/constants.js',
    'src/render.js',
    'src/export-image.js',
    'src/catalog.js',
    'src/catalog-layout.js',
    'src/history.js',
    'src/clipboard.js',
    'src/shortcuts.js',
    'src/selection.js',
    'src/grouping.js',
    'src/geometry.js',
    'src/snapping.js',
    'src/annotations.js',
    'src/document.js',
    'src/markdown.js',
    'src/prototype-runtime.js',
    'src/interaction.js',
    'src/styles.css',
    'src/components/CanvasElement.vue',
    'src/components/CanvasStage.vue',
    'src/components/CatalogPanel.vue',
    'src/components/ContextMenu.vue',
    'src/components/DocumentPanel.vue',
    'src/components/AnnotationPanel.vue',
    'src/components/FlowPanel.vue',
    'src/components/LayerList.vue',
    'src/components/PreviewOverlay.vue',
    'src/components/PropField.vue',
    'src/components/PropertyPanel.vue',
    'src/components/ShortcutHelp.vue',
    'src/components/ToolBar.vue',
    'src/composables/useSpec.js',
    'src/composables/useCanvasInteraction.js',
    'src/composables/useExport.js',
    'src/composables/usePreview.js',
    'tools/build.mjs',
    'tools/check.mjs',
    'tools/context.mjs',
    '.gitignore',
  ]) {
    assert.ok(existsSync(join(TEMPLATE_DIR, rel)), `缺少模板文件 ${rel}`)
  }

  assert.ok(!existsSync(join(SRC_DIR, 'main.jsx')), 'React 入口应已删除')
  for (const file of listSrc()) assert.ok(!file.endsWith('.jsx'), `不应残留 jsx：${file}`)
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.dependencies.react, undefined)
  assert.equal(pkg.dependencies['react-dom'], undefined)
  assert.ok(pkg.dependencies.vue)
})

test('package.json 只依赖 Vue/Vite，并提供 dev/build/check/prototype 脚本', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.dependencies.vue)
  assert.ok(pkg.devDependencies['@vitejs/plugin-vue'])
  assert.ok(pkg.devDependencies.vite)
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['build', 'check', 'dev', 'prototype'])
  assert.match(pkg.scripts.dev, /vite/)
  assert.match(pkg.scripts.prototype, /tools\/prototype\.mjs/)
})

test('npm run check 只读，npm run build 才写产物', () => {
  const check = read('tools/check.mjs')
  assert.match(check, /lib\/check\.mjs/)
  assert.ok(!/lib\/build\.mjs/.test(check))
  const build = read('tools/build.mjs')
  assert.match(build, /lib\/build\.mjs/)
})

test('vite 配置注册 Vue 插件，本地 API 覆盖加载 / 保存 / 目录 / 素材 / 组件 / 交付包', () => {
  const config = read('vite.config.js')
  assert.match(config, /from '@vitejs\/plugin-vue'/)
  assert.match(config, /plugins:\s*\[vue\(\),/)
  assert.ok(!/plugin-react/.test(config))
  for (const route of ['/api/load', '/api/save', '/api/catalog', '/api/upload', '/api/asset/', '/api/component', '/api/export-bundle', '/api/export-prototype', '/api/preview']) {
    assert.ok(config.includes(route), `缺少路由 ${route}`)
  }
  assert.ok(!config.includes("path === '/api/file'"), '图片只走工作区 assets 路由，不再暴露任意项目文件')
  assert.match(config, /safeAssetPath/, '素材路径按段校验，允许中文 / 空格 / 子目录')
  assert.ok(!config.includes('^[A-Za-z0-9._-]+$'), '素材名不能退回只允许 ASCII')
  assert.match(config, /readWorkspaceSpec/)
  assert.match(config, /writeWorkspaceSpec/)
  assert.match(config, /assets\/\$\{finalName\}/, '上传后 src 必须是工作区相对路径')
})

test('所有 SFC 结构与脚本语法正确（不装 vue 也能拦住白屏）', async () => {
  const vm = await import('node:vm')
  const components = listSrc().filter((file) => file.endsWith('.vue'))
  assert.ok(components.length >= 5)

  for (const file of components) {
    const source = readFileSync(join(SRC_DIR, file), 'utf8')
    const scriptMatch = source.match(/<script(?:\s+setup)?>([\s\S]*?)<\/script>/)
    assert.ok(scriptMatch, `${file} 缺少 <script>`)
    const templateMatch = source.match(/<template>([\s\S]*)<\/template>/)
    assert.ok(templateMatch, `${file} 缺少 <template>`)
    assert.equal((source.match(/<template>/g) || []).length, 1, `${file} 只应有 1 段 template`)

    const js = scriptMatch[1]
      .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*$/gm, '')
      .replace(/^\s*import\s+['"][^'"]+['"]\s*$/gm, '')
    assert.doesNotThrow(() => new vm.Script(`(async function(){\n${js}\n})`), `${file} script 存在语法错误`)

    const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'track', 'wbr'])
    const stack = []
    const body = templateMatch[1].replace(/\{\{[\s\S]*?\}\}/g, '')
    const tagRe = /<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
    let match
    while ((match = tagRe.exec(body))) {
      const [, closing, tag, attrs, selfClose] = match
      if (voidTags.has(tag.toLowerCase()) || selfClose || /\/\s*$/.test(attrs)) continue
      if (closing) assert.equal(stack.pop(), tag, `${file} 标签不匹配：</${tag}>`)
      else stack.push(tag)
    }
    assert.deepEqual(stack, [], `${file} 有未闭合标签：${stack.join(', ')}`)
  }
})

test('SFC 内相对导入路径都真实存在（防止白屏型路径错误）', () => {
  const missing = []
  for (const file of listSrc()) {
    if (!/\.(vue|js)$/.test(file)) continue
    const dir = dirname(join(SRC_DIR, file))
    const text = readFileSync(join(SRC_DIR, file), 'utf8')
    const re = /from\s+['"](\.[^'"]+)['"]/g
    let match
    while ((match = re.exec(text))) {
      if (!existsSync(join(dir, match[1]))) missing.push(`${file} → ${match[1]}`)
    }
  }
  assert.deepEqual(missing, [], `存在失效的相对导入：\n${missing.join('\n')}`)
})

test('属性点路径读写与页面底色工具', () => {
  const obj = {}
  setByPath(obj, 'config.showGrid', false)
  setByPath(obj, 'items.0.title', '首项')
  assert.equal(getByPath(obj, 'config.showGrid'), false)
  assert.equal(getByPath(obj, 'items.0.title'), '首项')

  assert.equal(pageBackground({ bg: 'blue' }), PAGE_BACKGROUNDS.blue.bg)
  assert.equal(pageTheme({ bg: '#000000' }), 'dark')
  assert.equal(pageTheme({ bg: '#ffffff' }), 'light')
  assert.equal(presetOf({ width: 1440, height: 900 }), 'desktop')
  assert.equal(presetOf({ width: 1000, height: 700 }), '')
})

test('目录部件渲染为真实 DOM，并保留可就地改字的 data-prop 标记', () => {
  const def = {
    id: 'comp-button',
    render: (props) => `<div><span class="cfield" data-prop="text">${props.text}</span></div>`,
  }
  const html = elementHtml({ id: 'e1', kind: 'catalog', catalogId: 'comp-button', props: { text: '提交' } }, def, { width: 100, height: 40 })
  assert.match(html, /data-prop="text"/)
  assert.match(html, /提交/)
})

test('图片元素使用解析后的真实地址，未知部件给出可见占位', () => {
  const image = elementHtml({ id: 'e2', kind: 'image', alt: '图', fit: 'contain' }, null, {}, 'data:image/png;base64,AA')
  assert.match(image, /<img src="data:image\/png;base64,AA"/)
  assert.match(image, /object-fit:contain/)
  const unknown = elementHtml({ id: 'e3', kind: 'catalog', catalogId: 'no-such' }, null, {})
  assert.match(unknown, /未知目录部件/)
})

test('设计图导出把真实 DOM 包进 foreignObject，SVG 地址可用于 PNG 转换', () => {
  const svg = buildDesignSvg({ width: 390, height: 844, background: '#fff', innerHtml: '<div>原型</div>' })
  assert.match(svg, /viewBox="0 0 390 844"/)
  assert.match(svg, /<foreignObject/)
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/)
  assert.match(svgDataUrl(svg), /^data:image\/svg\+xml;charset=utf-8,/)

  // 独立文档拿不到编辑器 CSS：基础样式、字体、图片都要随图带上
  const exporter = read('src/composables/useExport.js')
  assert.match(exporter, /\.el\{position:absolute\}/, '设计图必须保留元素的绝对定位')
  assert.match(exporter, /\.el-inner\{width:100%;height:100%;overflow:hidden\}/, '元素内层必须铺满')
  assert.match(exporter, /font:14px\/1\.5/, '设计图必须带上页面字体')
  assert.match(exporter, /\.resize-handle, \.hotspot, \.el-badge, \.el-group-flag, \.guide, \.marquee/, '导出前应清掉编辑器装饰')
  assert.match(exporter, /inlineImages/, '图片应内联为 data URL')
})

test('拖拽放置、就地改字、移动缩放与三种导出都在模板中实现', () => {
  const panel = read('src/components/CatalogPanel.vue')
  assert.match(panel, /setData\(DND_TYPE/)
  assert.match(panel, /create-component/)
  assert.match(panel, /submitCreate/)

  const stage = read('src/components/CanvasStage.vue')
  assert.match(stage, /@drop="onDrop"/)

  const element = read('src/components/CanvasElement.vue')
  assert.match(element, /contentEditable = props\.locked \? 'false' : 'true'/)
  assert.match(element, /emit\('field-commit'/)
  assert.match(element, /resize-handle/)
  assert.match(element, /v-html="html"/)

  const interaction = read('src/composables/useCanvasInteraction.js')
  assert.match(interaction, /pointermove/)
  assert.match(interaction, /onPatch\(/)

  const exporter = read('src/composables/useExport.js')
  assert.match(exporter, /exportBundle/)
  assert.match(exporter, /exportPng/)
  assert.match(exporter, /exportSvg/)
  assert.ok(!/exportHtml/.test(exporter))
})

test('技能正文只保留 Vue 设计画布这一条编辑路径', () => {
  const body = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.match(body, /npm run dev/)
  assert.match(body, /npm run build/)
  assert.match(body, /npm run check/)
  assert.match(body, /Vue/)
  assert.match(body, /拖拽/)
  assert.match(body, /就地改字/)
  assert.ok(!/React/.test(body))
})

test('布局为组件库 + 画布 + 属性面板，属性面板不遮挡画布', () => {
  const css = read('src/styles.css')
  const app = read('src/App.vue')
  assert.match(app, /class="workspace"/)
  assert.match(app, /CatalogPanel/)
  assert.match(app, /CanvasStage/)
  assert.match(app, /PropertyPanel/)
  assert.match(app, /LayerList/)
  assert.match(css, /\.workspace\s*\{[^}]*display:\s*flex/)
  assert.match(css, /\.side\s*\{[^}]*flex:\s*0 0 300px/)
  assert.match(css, /\.catalog-panel\s*\{[^}]*flex:\s*0 0 224px/)
  assert.ok(!/\.props\s*\{[^}]*position:\s*absolute/.test(css))
  assert.match(css, /\.create-component/)
})

test('工具栏按视图分流：文档视图不显示页面与画布专属操作', () => {
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /isPrototype/)
  assert.match(toolbar, /v-if="isPrototype"/)
  assert.match(toolbar, /PAGE_PRESENTS/)
  assert.match(toolbar, /PAGE_BACKGROUNDS/)
  assert.match(toolbar, /PAGE_PRESETS/)
  assert.match(toolbar, /emit\('size-change'/, '分辨率可自定义，不只预设')
  assert.match(toolbar, /emit\('preview'\)/)
  assert.match(toolbar, /emit\('export-bundle'\)/)
  assert.match(toolbar, /emit\('save'\)/)
  assert.match(toolbar, /emit\('undo'\)/)
  assert.match(toolbar, /emit\('redo'\)/)
  assert.match(toolbar, /toggle-help/)
  assert.ok(!toolbar.includes('__custom" :value'), '不再保留点了没反应的自定义底色选项')
  assert.ok(toolbar.includes("@change=\"$event.target.value !== '__custom'"), '自定义底色下也能切回预设')
})

test('导出预览复用构建渲染链，不另写一套实现', () => {
  const config = read('vite.config.js')
  assert.match(config, /renderStaticHtml/)
  assert.match(config, /inlineSpecImages/)
  assert.match(config, /path === '\/api\/preview'/)
  const preview = read('src/composables/usePreview.js')
  assert.match(preview, /\/api\/preview/)
  assert.match(preview, /startPageId/, '预览应从当前页起步')
  const overlay = read('src/components/PreviewOverlay.vue')
  assert.match(overlay, /srcdoc/)
  assert.match(overlay, /allowfullscreen/)
  assert.match(overlay, /emit\('export'\)/, '预览浮层应有导出 zip 按钮')
  const app = read('src/App.vue')
  assert.match(app, /PreviewOverlay/)
  assert.match(app, /usePreview/)
  assert.match(app, /if \(previewOpen\.value\)/, '预览浮层打开时快捷键不能落到后面的画布')
  assert.match(app, /async function exportBundle\(\)/, '导出前必须先把内存改动落盘')
  assert.match(app, /@export-bundle="exportBundle"/)
  assert.match(app, /@preview="openPreview"/)
  assert.match(app, /@export="exportBundle"/, '预览里的导出接回交付包动作')
  assert.match(app, /exporter\.exportBundle/, '预览导出复用同一个打包入口')
})

test('原型页签在页面很多时横向滚动，不换行挤压工具栏', () => {
  const css = read('src/styles.css')
  assert.match(css, /\.pages\s*\{[^}]*overflow-x:\s*auto/)
  assert.match(css, /\.pages\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(css, /\.page-tab\s*\{[^}]*flex:\s*0 0 auto/)
})

test('文档编辑：Markdown 正文可写、可预览、可插入模板', () => {
  const doc = read('src/components/DocumentPanel.vue')
  for (const event of ['add-section', 'rename-section', 'remove-section', 'update-markdown', 'select-section', 'link-page', 'unlink-page', 'open-page', 'toggle-annotations']) {
    assert.match(doc, new RegExp(`emit\\('${event}'`), `文档面板应提供 ${event}`)
  }
  assert.match(doc, /renderMarkdown/)
  assert.match(doc, /mode === 'preview'/)
  assert.match(doc, /DOC_SNIPPETS/)
  assert.match(doc, /assetUrl/, '预览图片与编辑器共用工作区素材路由')
  assert.match(read('src/catalog.js'), /\/api\/asset\//, '素材地址只在 catalog.js 里拼一次')
  assert.match(doc, /@scroll="syncFromMarkdown"/, '编辑区滚动应驱动同步')
  assert.match(doc, /@scroll="syncFromPreview"/, '预览区滚动应驱动同步')
  assert.match(doc, /scrollTop \/ sourceMax/, '分栏同步按滚动比例对齐，而非绝对像素')
})

test('批注面板只认 targetId：没有 scope / 关联页面双写', () => {
  const anno = read('src/components/AnnotationPanel.vue')
  for (const event of ['add', 'update', 'remove', 'reply']) {
    assert.match(anno, new RegExp(`emit\\('${event}'`))
  }
  assert.match(anno, /targetId/)
  assert.match(anno, /documentScope/)
  assert.ok(!/pageId/.test(anno), '批注不再单独记录关联页面')
  assert.ok(!/anno-page-chip/.test(anno), '页面跳转由章节↔页面关系承载')

  const app = read('src/App.vue')
  assert.match(app, /function addAnnotation/)
  assert.match(app, /function updateAnnotation/)
  assert.match(app, /function removeAnnotation/)
  assert.match(app, /function replyAnnotation/)
  assert.match(app, /docAnnotations/)
  assert.match(app, /protoAnnotations/)
  assert.match(app, /targetKindById/, '作用域由锚点派生')
  assert.ok(!/a\.scope === 'document'/.test(app), '不再按手填 scope 过滤')
})

test('自定义组件：组件库内联表单提交 id + 显示名', () => {
  const app = read('src/App.vue')
  assert.match(app, /\/api\/component/)
  assert.match(app, /createComponent\(payload\)/)
  const createFn = app.match(/async function createComponent[\s\S]*?\n\}/)
  assert.ok(createFn, '应有 createComponent')
  assert.ok(!/window\.prompt/.test(createFn[0]), '新建组件不再用连续两次原生 prompt')
})

test('组件库按类型分组并支持折叠与搜索', () => {
  const panel = read('src/components/CatalogPanel.vue')
  assert.match(panel, /groupEntries/)
  assert.match(panel, /group-head/)
  assert.match(panel, /toggleGroup/)
  assert.match(panel, /collapseAll|expandAll/)
  assert.match(panel, /v-model="keyword"/)
  const layout = read('src/catalog-layout.js')
  assert.match(layout, /GROUP_ORDER/)
  assert.ok(layout.includes('页面模板') && layout.includes('图表'))
})

test('快捷键与按钮共用同一套动作，输入时不劫持', () => {
  const app = read('src/App.vue')
  assert.match(app, /resolveShortcut/)
  assert.match(app, /isEditableTarget/)
  assert.match(app, /allowedWhileEditing/)
  assert.match(app, /case ACTIONS\.UNDO/)
  assert.match(app, /case ACTIONS\.PASTE/)
  assert.match(app, /case ACTIONS\.GROUP/)
  const shortcuts = read('src/shortcuts.js')
  for (const key of ['UNDO', 'REDO', 'COPY', 'CUT', 'PASTE', 'DUPLICATE', 'DELETE', 'SAVE', 'GROUP', 'UNGROUP', 'COPY_PAGE', 'PASTE_PAGE', 'SELECT_ALL']) {
    assert.ok(shortcuts.includes(key))
  }
})

test('Figma 式画布交互：多选、框选、吸附参考线、8 向手柄、平移缩放', () => {
  const stage = read('src/components/CanvasStage.vue')
  assert.match(stage, /marquee-select/)
  assert.match(stage, /startPan|scrollLeft/)
  assert.match(stage, /zoom-at/)
  assert.match(stage, /guide/)
  const element = read('src/components/CanvasElement.vue')
  assert.match(element, /HANDLES/)
  assert.match(element, /toggle-select/)
  assert.match(element, /contextmenu/)
  const interaction = read('src/composables/useCanvasInteraction.js')
  assert.match(interaction, /snapBounds/)
  assert.match(interaction, /onDuplicateForDrag/)
  assert.match(interaction, /resizeBounds/)
  assert.match(interaction, /clampResized/)
  const app = read('src/App.vue')
  assert.match(app, /const candidates = elements\.value\.filter\(\(el\) => el && !el\.hidden && !el\.locked\)/)
  assert.match(app, /marqueeSelection\(candidates, rect, rectsIntersect\)/)
  assert.match(app, /startBoxResize/, '多选应能整体缩放')
  assert.match(app, /zoomToSelection/, 'Shift+2 缩放到选区')
})

test('复制粘贴支持单个、组合与整页三种粒度', () => {
  const app = read('src/App.vue')
  assert.match(app, /clipboard = ref\(\{ elements: \[\], page: null \}\)/)
  assert.match(app, /navigator\.clipboard\?\.writeText/)
  assert.match(app, /parseClipboard/)
  assert.match(app, /pasteElements/)
  assert.match(app, /copyPage/)
  assert.match(app, /pastePage/)
  assert.match(app, /duplicateSelection/)
  assert.match(app, /groupSelection/)
  assert.match(app, /ungroupSelection/)
  const grouping = read('src/grouping.js')
  assert.match(grouping, /clonePage/)
  assert.match(grouping, /groupId/)
})

test('属性面板提供快捷操作、对齐与层叠顺序', () => {
  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /quick-actions/)
  assert.match(panel, /emit\('copy'\)/)
  assert.match(panel, /emit\('paste'\)/)
  assert.match(panel, /emit\('align'/)
  assert.match(panel, /emit\('reorder'/)
  assert.match(panel, /shortcutLabel/)
})

test('每一处可编辑文字都能改字号 / 颜色 / 字重（画布与导出同一实现）', () => {
  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /text-style-change/)
  assert.match(panel, /text-style-reset/)
  assert.match(panel, /字号/)
  assert.match(panel, /颜色/)
  assert.match(panel, /字重/)

  const app = read('src/App.vue')
  assert.match(app, /function changeTextStyle/)
  assert.match(app, /function resetTextStyle/)

  const render = read('src/render.js')
  assert.match(render, /applyTextStyles/)
  const lib = read('lib/model.mjs')
  assert.match(lib, /applyTextStyles/)
  assert.match(lib, /textStyles/)
})

test('页面增删改与 JSON 输入防串值', () => {
  const app = read('src/App.vue')
  assert.match(app, /function removePage/)
  assert.match(app, /window\.confirm\(/)
  assert.match(app, /function renamePage/)
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /@dblclick="emit\('rename-page'/)
  assert.match(app, /function setPresent/)
  assert.match(app, /function setBg/)
  assert.match(app, /function setResolution/)
  assert.match(app, /function changeGeometry/)
  assert.match(app, /MIN_SIZE/, '手填几何也要走最小尺寸 / 页面边界')
  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /PropField/)
  const fieldEditor = read('src/components/PropField.vue')
  assert.match(fieldEditor, /jsonDraft/)
  assert.match(fieldEditor, /invalid/)
})

test('删除锚点时同步删除批注，不留孤立批注', () => {
  const app = read('src/App.vue')
  assert.match(app, /pruneAnnotations/)
  assert.match(app, /pageTargetIds/)
  const spec = read('src/composables/useSpec.js')
  assert.match(spec, /pruneAnnotations/)
})

test('编辑安全：未保存离开有提示，并发保存等到内容真正落盘', () => {
  const app = read('src/App.vue')
  assert.match(app, /beforeunload/)
  assert.match(app, /onBeforeUnload/)
  const spec = read('src/composables/useSpec.js')
  assert.match(spec, /savedRevision/)
  assert.match(spec, /while \(savedRevision < revision\)/)
})
