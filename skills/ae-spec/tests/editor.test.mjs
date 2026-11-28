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

/** 递归列出 src 下所有文件 */
function listSrc(dir = SRC_DIR, base = SRC_DIR) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listSrc(full, base))
    else out.push(full.slice(base.length + 1).split('\\').join('/'))
  }
  return out.sort()
}

test('Vue 编辑项目模板文件齐全，且不残留 React 痕迹', () => {
  for (const rel of [
    'package.json',
    'vite.config.js',
    'index.html',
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
    'src/styles.css',
    'src/components/CanvasElement.vue',
    'src/components/CanvasStage.vue',
    'src/components/CatalogPanel.vue',
    'src/components/ContextMenu.vue',
    'src/components/DocumentPanel.vue',
    'src/components/AnnotationPanel.vue',
    'src/components/LayerList.vue',
    'src/components/PropertyPanel.vue',
    'src/components/ShortcutHelp.vue',
    'src/components/ToolBar.vue',
    'src/composables/useSpec.js',
    'src/composables/useCanvasInteraction.js',
    'src/composables/useExport.js',
    'tools/build.mjs',
    'tools/check.mjs',
    'tools/preview.mjs',
    'tools/workspace.mjs',
    '.gitignore',
  ]) {
    assert.ok(existsSync(join(TEMPLATE_DIR, rel)), `缺少模板文件 ${rel}`)
  }

  assert.ok(!existsSync(join(SRC_DIR, 'main.jsx')), 'React 入口应已删除')
  for (const file of listSrc()) {
    assert.ok(!file.endsWith('.jsx'), `不应残留 jsx：${file}`)
  }
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.dependencies.react, undefined, '不应依赖 React')
  assert.equal(pkg.dependencies['react-dom'], undefined, '不应依赖 React DOM')
  assert.ok(pkg.dependencies.vue, '应依赖 Vue')
})

test('package.json 只依赖 Vue/Vite，并提供 dev/build/check/preview 脚本', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.ok(pkg.dependencies.vue, '依赖 Vue')
  assert.ok(pkg.devDependencies['@vitejs/plugin-vue'], '需要 Vue 的 Vite 插件')
  assert.ok(pkg.devDependencies.vite, '依赖 Vite')
  for (const script of ['dev', 'build', 'check', 'preview']) assert.ok(pkg.scripts[script], `缺少脚本 ${script}`)
  assert.match(pkg.scripts.dev, /vite/)
})

test('npm run check 不自作主张开浏览器，预览走 npm run preview', () => {
  const check = read('tools/check.mjs')
  assert.ok(!/openPreview|open-browser/.test(check), 'check 只做构建 + 自检，不打开浏览器')
  assert.match(check, /runPreviewCheck/)
  const preview = read('tools/preview.mjs')
  assert.match(preview, /openPreview/, '预览入口复用唯一的预览窗口')
})


test('vite 配置注册 Vue 插件而非 React 插件', () => {
  const config = read('vite.config.js')
  assert.match(config, /from '@vitejs\/plugin-vue'/)
  assert.match(config, /plugins:\s*\[vue\(\),/)
  assert.ok(!/plugin-react/.test(config), '不应再引用 React 插件')
})

test('所有 SFC 结构与脚本语法正确（不装 vue 也能拦住白屏）', async () => {
  const vm = await import('node:vm')

  const components = listSrc().filter((file) => file.endsWith('.vue'))
  assert.ok(components.length >= 5, '应至少包含 5 个 SFC 组件')

  for (const file of components) {
    const source = readFileSync(join(SRC_DIR, file), 'utf8')

    // 1) 必须有且仅有一段 <script setup> 或 <script>，以及一段 <template>
    const scriptMatch = source.match(/<script(?:\s+setup)?>([\s\S]*?)<\/script>/)
    assert.ok(scriptMatch, `${file} 缺少 <script>`)
    const templateMatch = source.match(/<template>([\s\S]*)<\/template>/)
    assert.ok(templateMatch, `${file} 缺少 <template>`)
    assert.equal((source.match(/<template>/g) || []).length, 1, `${file} 只应有 1 段 template`)

    // 2) 脚本语法必须能被 JS 引擎解析（import 语句先剔除）
    const js = scriptMatch[1]
      .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*$/gm, '')
      .replace(/^\s*import\s+['"][^'"]+['"]\s*$/gm, '')
    assert.doesNotThrow(
      () => new vm.Script(`(async function(){\n${js}\n})`),
      `${file} 的 script 存在语法错误`,
    )

    // 3) 模板里的标签必须成对闭合（最常见的结构错误）
    const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'track', 'wbr'])
    const stack = []
    // 先剔除 {{ }} 插值与属性里的尖括号噪音，再逐个标签配对
    const templateBody = templateMatch[1].replace(/\{\{[\s\S]*?\}\}/g, '')
    const tagRe = /<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
    let match
    while ((match = tagRe.exec(templateBody))) {
      const [, closing, tag, attrs, selfClose] = match
      if (voidTags.has(tag.toLowerCase())) continue
      if (selfClose || /\/\s*$/.test(attrs)) continue
      if (closing) {
        const last = stack.pop()
        assert.equal(last, tag, `${file} 模板标签不匹配：</${tag}> 对应的是 <${last}>`)
      } else {
        stack.push(tag)
      }
    }
    assert.deepEqual(stack, [], `${file} 模板有未闭合标签：${stack.join(', ')}`)
  }
})

test('若安装了 vue，则用官方编译器再编译一遍（更严格）', async (t) => {
  let compiler
  try {
    compiler = await import('vue/compiler-sfc')
  } catch {
    // 技能仓库不装前端依赖；上面的结构校验已覆盖常见的白屏成因
    t.diagnostic('未安装 vue，跳过官方编译器交叉验证（结构校验已执行）')
    return
  }
  const { parse, compileScript, compileTemplate } = compiler
  for (const file of listSrc().filter((f) => f.endsWith('.vue'))) {
    const { descriptor, errors } = parse(readFileSync(join(SRC_DIR, file), 'utf8'), { filename: file })
    assert.deepEqual(errors, [], `${file} 解析失败`)
    const result = compileTemplate({ source: descriptor.template.content, filename: file, id: file })
    assert.deepEqual(result.errors, [], `${file} 模板编译失败`)
    if (descriptor.script || descriptor.scriptSetup) compileScript(descriptor, { id: file })
  }
})

test('SFC 内相对导入路径都真实存在（防止白屏型路径错误）', () => {
  const files = listSrc()
  const missing = []
  for (const file of files) {
    if (!/\.(vue|js)$/.test(file)) continue
    const dir = dirname(join(SRC_DIR, file))
    const text = readFileSync(join(SRC_DIR, file), 'utf8')
    const re = /from\s+['"](\.[^'"]+)['"]/g
    let match
    while ((match = re.exec(text))) {
      const target = join(dir, match[1])
      if (!existsSync(target)) missing.push(`${file} → ${match[1]}`)
    }
  }
  assert.deepEqual(missing, [], `存在失效的相对导入：\n${missing.join('\n')}`)
})

test('模块顶层没有「先用后定义」与粘连语句（会导致整页白屏）', () => {
  const app = read('src/App.vue')
  assert.ok(app.includes('useExport({'), '应调用 useExport')
  // 两段语句之间必须换行
  assert.ok(!/\}\s*useExport\(/.test(app), '语句之间不能丢失换行')
  assert.ok(!/\)\(?\w+ = useExport/.test(app), '语句之间不能粘连')
})

test('组合式函数只在需要时引入响应式 API，且不残留 React', () => {
  const spec = read('src/composables/useSpec.js')
  assert.match(spec, /from 'vue'/, 'useSpec 应从 vue 引入响应式 API')
  const interaction = read('src/composables/useCanvasInteraction.js')
  assert.match(interaction, /from 'vue'/, 'useCanvasInteraction 应从 vue 引入 ref')

  for (const file of Object.values({
    useSpec: 'src/composables/useSpec.js',
    useCanvasInteraction: 'src/composables/useCanvasInteraction.js',
    useExport: 'src/composables/useExport.js',
  })) {
    const text = read(file)
    assert.ok(!/React|useState|useRef|useCallback/.test(text), `${file} 不应残留 React API`)
  }
})

test('属性点路径读写', () => {
  const obj = {}
  setByPath(obj, 'config.showGrid', false)
  setByPath(obj, 'items.0.title', '首项')
  assert.equal(getByPath(obj, 'config.showGrid'), false)
  assert.equal(getByPath(obj, 'items.0.title'), '首项')
})

test('页面底色工具：预设、任意颜色与主题推导', () => {
  assert.ok(Object.keys(PAGE_BACKGROUNDS).length >= 7)
  assert.equal(pageBackground({ bg: 'blue' }), PAGE_BACKGROUNDS.blue.bg)
  assert.equal(pageBackground({ bg: '#123456' }), '#123456')
  assert.equal(pageBackground({ theme: 'dark' }), PAGE_BACKGROUNDS.dark.bg)
  assert.equal(pageTheme({ bg: 'slate' }), 'dark')
  assert.equal(pageTheme({ bg: 'light' }), 'light')
  assert.equal(pageTheme({ bg: '#000000' }), 'dark', '自定义深色必须判为深色，否则组件配色会错')
  assert.equal(pageTheme({ bg: '#ffffff' }), 'light')
  assert.equal(pageTheme({ bg: 'linear-gradient(#000,#111)', theme: 'dark' }), 'dark', '无法解析的颜色回退 theme')
  assert.equal(presetOf({ width: 1440, height: 900 }), 'desktop')
  assert.equal(presetOf({ width: 1000, height: 700 }), '')
})

test('刷新时不闪「未知目录部件」：目录先就绪，工作区再渲染', () => {
  const app = read('src/App.vue')
  assert.match(app, /await catalog\.load\(\)/, '必须先加载目录')
  assert.match(app, /v-if="ready && view === 'document'"/, '就绪前不渲染文档工作区')
  assert.match(app, /v-else-if="ready"/, '就绪前不渲染原型工作区')
  assert.match(app, /app-loading/, '就绪前显示加载态')
  const catalog = read('src/catalog.js')
  assert.match(catalog, /Promise\.all/, '目录模块应并行 import，不能串行排队')
})

test('目录部件渲染为真实 DOM，并保留可就地改字的 data-prop 标记', () => {
  const def = {
    id: 'comp-button',
    render: (props) => `<div><span class="cfield" data-prop="text">${props.text}</span></div>`,
  }
  const html = elementHtml({ id: 'e1', kind: 'catalog', catalogId: 'comp-button', props: { text: '提交' } }, def, { width: 100, height: 40 })
  assert.match(html, /<div>/)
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
  assert.match(svg, /原型/)
  assert.match(svgDataUrl(svg), /^data:image\/svg\+xml;charset=utf-8,/)
})

test('拖拽放置、就地改字、移动缩放与三种导出都在模板中实现', () => {
  const panel = read('src/components/CatalogPanel.vue')
  assert.match(panel, /setData\(DND_TYPE/, '组件库应可拖拽')

  const stage = read('src/components/CanvasStage.vue')
  assert.match(stage, /@drop="onDrop"/, '画布应接收拖放')

  const element = read('src/components/CanvasElement.vue')
  assert.match(element, /contentEditable = 'true'/, 'data-prop 字段应可就地编辑')
  assert.match(element, /emit\('field-commit'/, '编辑结果应写回规格')
  assert.match(element, /resize-handle/, '应有缩放手柄')
  assert.match(element, /v-html="html"/, '应渲染真实 DOM')

  const interaction = read('src/composables/useCanvasInteraction.js')
  assert.match(interaction, /pointermove/, '拖动应实时更新')
  assert.match(interaction, /onPatch\(/, '松手才写回规格（一次批量提交）')

  const exporter = read('src/composables/useExport.js')
  assert.match(exporter, /exportHtml/)
  assert.match(exporter, /exportPng/)
  assert.match(exporter, /exportSvg/)
  assert.match(exporter, /exportBundle/)
})

test('本地服务提供构建、导出压缩包与产物下载路由', () => {
  const config = read('vite.config.js')
  assert.match(config, /path === '\/api\/build'/, '应提供构建路由')
  assert.match(config, /path === '\/api\/export-bundle'/, '应提供压缩包路由')
  assert.match(config, /path\.startsWith\('\/api\/dist\/'\)/, '应提供产物下载路由')
  assert.match(config, /Content-Disposition/, '下载应带附件头')
})

test('技能正文只保留 Vue 设计画布这一条编辑路径', () => {
  const body = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.match(body, /npm run dev/)
  assert.match(body, /npm run build/)
  assert.match(body, /npm run check/)
  assert.match(body, /Vue/)
  assert.match(body, /拖拽/)
  assert.match(body, /就地改字/)
  assert.match(body, /PNG/)
  assert.match(body, /SVG/)
  assert.ok(!/React/.test(body), '不应残留 React 技术栈描述')
  assert.ok(!body.includes('assets/editor.html'), '不应残留旧编辑器路径')
  assert.ok(!body.includes('scripts/dev.mjs'), '不应残留旧服务路径')
})

test('布局为组件库 + 画布 + 属性面板，属性面板不遮挡画布', () => {
  const css = read('src/styles.css')
  const app = read('src/App.vue')
  assert.match(app, /class="workspace"/)
  assert.match(app, /CatalogPanel/)
  assert.match(app, /CanvasStage/)
  assert.match(app, /PropertyPanel/)
  assert.match(app, /LayerList/, '右侧应有图层列表')
  assert.match(css, /\.workspace\s*\{[^}]*display:\s*flex/)
  assert.match(css, /\.side\s*\{[^}]*flex:\s*0 0 300px/)
  assert.match(css, /\.catalog-panel\s*\{[^}]*flex:\s*0 0 224px/)
  assert.ok(!/\.props\s*\{[^}]*position:\s*absolute/.test(css), '属性面板不应绝对定位覆盖画布')
})

test('工具栏覆盖呈现方式、底色、分辨率、缩放、撤销重做与四种导出', () => {
  const toolbar = read('src/components/ToolBar.vue')
  for (const key of ['page', 'modal', 'drawer-right', 'drawer-left']) {
    assert.ok(toolbar.includes(`PAGE_PRESENTS`) || toolbar.includes(key), `应支持呈现方式 ${key}`)
  }
  assert.match(toolbar, /PAGE_BACKGROUNDS/, '应能选择页面底色')
  assert.match(toolbar, /PAGE_PRESETS/, '应能选择分辨率')
  assert.match(toolbar, /zoom-in/)
  assert.match(toolbar, /export-bundle/)
  assert.match(toolbar, /export-html/)
  assert.match(toolbar, /export-png/)
  assert.match(toolbar, /export-svg/)
  assert.match(toolbar, /emit\('undo'\)/, '工具栏应有撤销按钮')
  assert.match(toolbar, /emit\('redo'\)/, '工具栏应有重做按钮')
  assert.match(toolbar, /:disabled="!canUndo"/, '无可撤销内容时按钮应禁用')
  assert.match(toolbar, /toggle-help/, '工具栏应有快捷键入口')
  assert.ok(!/emit\('check'\)/.test(toolbar), '构建/自检属于 CLI 能力，工具栏不再放「验收」按钮')
})

test('页面页签在页面很多时横向滚动，不换行挤压工具栏', () => {
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /class="topbar-main"/, '第一行承载品牌、页签与状态')
  assert.match(toolbar, /class="topbar-tools"/, '第二行承载编辑与导出操作')
  assert.match(toolbar, /class="pages"/)
  const css = read('src/styles.css')
  assert.match(css, /\.pages\s*\{[^}]*overflow-x:\s*auto/, '页签过多时应横向滚动')
  assert.match(css, /\.pages\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(css, /\.page-tab\s*\{[^}]*flex:\s*0 0 auto/, '页签不应被压缩')
})

test('编辑态支持原型与需求文档两种视图', () => {
  const app = read('src/App.vue')
  assert.match(app, /DocumentPanel/)
  assert.match(app, /AnnotationPanel/)
  assert.match(app, /view === 'document'/)
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /view-change/)
  assert.match(toolbar, /原型/)
  assert.match(toolbar, /文档/)
})

test('文档编辑：Markdown 正文可写、可预览、可插入模板', () => {
  const doc = read('src/components/DocumentPanel.vue')
  for (const event of ['add-section', 'rename-section', 'remove-section', 'update-markdown', 'select-section', 'link-page', 'unlink-page', 'open-page', 'toggle-annotations']) {
    assert.match(doc, new RegExp(`emit\\('${event}'`), `文档面板应提供 ${event}`)
  }
  assert.match(doc, /renderMarkdown/, '预览要用共享 Markdown 渲染器')
  assert.match(doc, /mode === 'preview'/, '应有预览模式')
  assert.match(doc, /DOC_SNIPPETS/, '应能插入结构化模板')
  assert.match(doc, /docAnnotations/, '大纲应显示文档批注数')
  const app = read('src/App.vue')
  for (const fn of ['addSection', 'renameSection', 'removeSection', 'updateMarkdown', 'linkPage', 'unlinkPage', 'openPage']) {
    assert.match(app, new RegExp(`function ${fn}`), `应用层应提供 ${fn}`)
  }
  assert.ok(!/next\.outline/.test(app), '不再维护冗余 outline 字段')
})

test('需求文档与原型页双向关联，可互相跳转（关联是可选的）', () => {
  const doc = read('src/components/DocumentPanel.vue')
  assert.match(doc, /linkedPages/)
  assert.match(doc, /emit\('open-page'/)
  const app = read('src/App.vue')
  assert.match(app, /pageSections/, '原型页应能反查所属需求章节')
  assert.match(app, /openSection/)
  const model = readFileSync(join(SKILL_DIR, 'scripts', 'spec-model.mjs'), 'utf8')
  assert.match(model, /checkConsistency/, '构建时要检查坏引用')
  assert.ok(!/section-unlinked/.test(model), '独立文档章节不是缺陷')
  assert.ok(!/page-unlinked/.test(model), '独立原型页不是缺陷')
  assert.match(model, /missing-annotation-page/)
  assert.match(model, /sec-page-link/, '导出页文档章节可跳到对应原型')
})

test('批注编辑：文档批注与元素批注分开，文档批注可关联页面跳转', () => {
  const anno = read('src/components/AnnotationPanel.vue')
  for (const event of ['add', 'update', 'remove', 'reply', 'open-page']) {
    assert.match(anno, new RegExp(`emit\\('${event}'`), `批注面板应提供 ${event}`)
  }
  assert.match(anno, /scope/, '批注面板应区分文档 / 原型作用域')
  assert.match(anno, /pageId/, '文档批注应能记录关联页面')
  assert.match(anno, /anno-page-chip/, '文档批注卡片应有页面跳转入口')
  const app = read('src/App.vue')
  for (const fn of ['addAnnotation', 'updateAnnotation', 'removeAnnotation', 'replyAnnotation']) {
    assert.match(app, new RegExp(`function ${fn}`), `应用层应提供 ${fn}`)
  }
  assert.match(app, /docAnnotations/, '文档视图只显示文档批注')
  assert.match(app, /protoAnnotations/, '原型视图只显示元素批注')
  assert.match(app, /docAnnoOpen/, '文档批注抽屉可收起')
})

test('工具栏提供剪切，页面元素可剪切', () => {
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /emit\('cut'\)/)
  assert.match(toolbar, /剪切/)
  const app = read('src/App.vue')
  assert.match(app, /function cutSelection/)
  assert.match(app, /case ACTIONS\.CUT/)
})

test('自定义组件：组件库可新建，写入本期 catalog', () => {
  const panel = read('src/components/CatalogPanel.vue')
  assert.match(panel, /create-component/)
  const app = read('src/App.vue')
  assert.match(app, /\/api\/component/)
  const vite = read('vite.config.js')
  assert.match(vite, /\/api\/component/)
  const tools = read('tools/build.mjs')
  assert.match(tools, /date: ctx\.date/, '构建要按当前工作区导出')
})

test('组件库按类型分组并支持折叠与搜索', () => {
  const panel = read('src/components/CatalogPanel.vue')
  assert.match(panel, /groupEntries/, '分组逻辑应来自 catalog-layout')
  assert.match(panel, /group-head/, '每组应有可点击的组头')
  assert.match(panel, /toggleGroup/, '分组应可折叠')
  assert.match(panel, /collapseAll|expandAll/, '应能一键展开/收起')
  assert.match(panel, /v-model="keyword"/, '应能搜索')
  const layout = read('src/catalog-layout.js')
  assert.match(layout, /GROUP_ORDER/, '分组顺序应显式声明')
  assert.ok(layout.includes('页面模板') && layout.includes('图表'), '分组顺序应覆盖主要类型')
})

test('快捷键与按钮共用同一套动作，输入时不劫持', () => {
  const app = read('src/App.vue')
  assert.match(app, /resolveShortcut/, '键盘事件应走统一的快捷键解析')
  assert.match(app, /isEditableTarget/, '输入控件里不能劫持快捷键')
  assert.match(app, /allowedWhileEditing/, '输入时只放行保存与缩放')
  assert.match(app, /case ACTIONS\.UNDO/, '动作分发应覆盖撤销')
  assert.match(app, /case ACTIONS\.PASTE/, '动作分发应覆盖粘贴')
  assert.match(app, /case ACTIONS\.GROUP/, '动作分发应覆盖组合')
  assert.match(app, /updateElements\(/, '批量改动应一次落盘')
  const shortcuts = read('src/shortcuts.js')
  for (const key of ['UNDO', 'REDO', 'COPY', 'CUT', 'PASTE', 'DUPLICATE', 'DELETE', 'SAVE', 'GROUP', 'UNGROUP', 'COPY_PAGE', 'PASTE_PAGE', 'SELECT_ALL']) {
    assert.ok(shortcuts.includes(key), `动作表应含 ${key}`)
  }
})

test('Figma 式画布交互：多选、框选、吸附参考线、8 向手柄、平移缩放', () => {
  const stage = read('src/components/CanvasStage.vue')
  assert.match(stage, /marquee-select/, '空白处拖拽应框选')
  assert.match(stage, /startPan|scrollLeft/, '空格 / 中键应可平移画布')
  assert.match(stage, /zoom-at/, 'Ctrl+滚轮应以指针为中心缩放')
  assert.match(stage, /guide/, '应渲染对齐参考线')
  const element = read('src/components/CanvasElement.vue')
  assert.match(element, /HANDLES/, '应有 8 向缩放手柄')
  assert.match(element, /toggle-select/, 'Shift + 点击应加选')
  assert.match(element, /contextmenu/, '右键应能呼出菜单')
  const interaction = read('src/composables/useCanvasInteraction.js')
  assert.match(interaction, /snapBounds/, '拖动时应吸附')
  assert.match(interaction, /onDuplicateForDrag/, 'Alt 拖拽应复制')
  assert.match(interaction, /resizeBounds/, '手柄缩放走几何计算')
  assert.match(interaction, /selectedElements/, '多选/组合应整体移动')
  assert.match(interaction, /clampResized/, '缩放手柄应被页面边界夹住')
  // 框选事件传的是矩形，必须经 marqueeSelection 命中判定，不能直接当 id 数组
  const app = read('src/App.vue')
  assert.match(app, /marqueeSelection\(elements\.value, rect, rectsIntersect\)/, '框选必须按矩形命中元素')
})

test('复制粘贴支持单个、组合与整页三种粒度', () => {
  const app = read('src/App.vue')
  assert.match(app, /clipboard = ref\(\{ elements: \[\], page: null \}\)/, '内部剪贴板同时存元素与页面')
  assert.match(app, /navigator\.clipboard\?\.writeText/, '尽力写系统剪贴板')
  assert.match(app, /parseClipboard/, '粘贴时先尝试解析本技能格式')
  assert.match(app, /pasteElements/, '粘贴应重新生成 id 并错开位置')
  assert.match(app, /copyPage/, '应支持复制整页')
  assert.match(app, /pastePage/, '应支持粘贴为新页')
  assert.match(app, /duplicateSelection/, '应支持原地再复制一份')
  assert.match(app, /groupSelection/, '应支持组合')
  assert.match(app, /ungroupSelection/, '应支持取消组合')
  const grouping = read('src/grouping.js')
  assert.match(grouping, /clonePage/, '整页复制应换新 id 并保留组合')
  assert.match(grouping, /groupId/, '组合关系应持久化在元素上')
})

test('属性面板提供快捷操作、对齐与层叠顺序', () => {
  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /quick-actions/, '应有快捷操作区')
  assert.match(panel, /emit\('copy'\)/)
  assert.match(panel, /emit\('paste'\)/)
  assert.match(panel, /emit\('align'/)
  assert.match(panel, /emit\('reorder'/)
  assert.match(panel, /shortcutLabel/, '按钮 tooltip 应带快捷键')
})

test('每一处可编辑文字都能改字号 / 颜色 / 字重', () => {
  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /text-style-change/, '属性面板应能提交文字样式覆盖')
  assert.match(panel, /text-style-reset/, '应能恢复默认样式')
  assert.match(panel, /字号/, '应有字号输入')
  assert.match(panel, /颜色/, '应有颜色输入')
  assert.match(panel, /字重/, '应有字重选择')
  assert.ok(!/v-if="hasStyle"/.test(panel), '不应只在带 style 字段的组件上开放')

  const app = read('src/App.vue')
  assert.match(app, /function changeTextStyle/, '应按 selectedProp 写入 textStyles')
  assert.match(app, /function resetTextStyle/)

  const render = read('src/render.js')
  assert.match(render, /applyTextStyles/, '画布渲染应应用文字覆盖')
  const model = readFileSync(join(SKILL_DIR, 'scripts', 'spec-model.mjs'), 'utf8')
  assert.match(model, /applyTextStyles/, '静态导出同样应用文字覆盖，保证所见即所得')
  assert.match(model, /textStyles/, '元素上的 textStyles 是持久化字段')
})

test('页面增删改与 JSON 输入防串值', () => {
  const app = read('src/App.vue')
  assert.match(app, /function removePage/)
  assert.match(app, /window\.confirm\(/, '删除含元素的页面需要确认')
  assert.match(app, /function renamePage/)
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /@dblclick="emit\('rename-page'/, '页面应可双击重命名')
  assert.match(app, /function setPresent/)
  assert.match(app, /function setBg/)
  assert.match(app, /function setResolution/)

  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /jsonDrafts/, 'JSON 输入应就地草稿，避免串值')
  assert.match(panel, /invalid/, '非法 JSON 应标红')
  const styles = read('src/styles.css')
  assert.equal(/\.el\.is-selected[^{]*\{[^}]*z-index/s.test(styles), false, '选中元素不得靠 z-index 抬层')
})

test('热区交互与文字工具：每个按钮可独立配置跳转，文字可改内容与字号', () => {
  const panel = read('src/components/PropertyPanel.vue')
  assert.match(panel, /hotspot-from-items/, '组件内每一项按钮应自动生成独立热区')
  assert.match(panel, /hotspot-change/)
  assert.match(panel, /按钮 \/ 热区交互/)
  assert.match(panel, /文字内容/)
  assert.match(panel, /textStyle\.fs/, '应能配置字号')
  assert.match(panel, /textColor/, '应能配置颜色')

  const app = read('src/App.vue')
  assert.match(app, /function addHotspotsFromItems/)
  assert.match(app, /select-prop/)
})

test('删除锚点时同步删除批注，不留孤立批注', () => {
  const app = read('src/App.vue')
  assert.match(app, /pruneAnnotations/, '删除页面时要清理批注')
  assert.match(app, /pageTargetIds/, '删除页面要连带页内元素的批注')
  const spec = read('src/composables/useSpec.js')
  assert.match(spec, /pruneAnnotations/, '删除元素时要清理批注')
  const model = readFileSync(join(SKILL_DIR, 'scripts', 'spec-model.mjs'), 'utf8')
  assert.match(model, /orphans/, '导出仍能标记历史孤立批注（导入的旧规格）')
})

test('自动预览不调用真实全屏 API，用户点击才调用', () => {
  const model = readFileSync(join(SKILL_DIR, 'scripts', 'spec-model.mjs'), 'utf8')
  const runtime = model.match(/export const PROTOTYPE_RUNTIME = \[([\s\S]*?)\]\.join\('\\n'\)/)
  assert.ok(runtime, '应能提取 PROTOTYPE_RUNTIME 源码')
  const src = runtime[1]
  assert.match(src, /function setFs\(on, gesture\)/)
  assert.match(src, /if\(!gesture\) return/)
  assert.match(src, /function toggleFs\(\)\{setFs\(!root\.classList\.contains\('proto-fs'\), true\)\}/)
  assert.match(src, /\[data-proto-fs-exit\].*setFs\(false, true\)/)
  assert.match(src, /location\.search\.indexOf\('preview'\)>=0\) setFs\(true\)/, '自动预览仍应用全屏样式')
})
