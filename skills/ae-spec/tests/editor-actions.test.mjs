import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(SKILL_DIR, 'assets', 'editor-template', 'src')

const load = (name) => import(pathToFileURL(join(SRC, name)).href)

const history = await load('history.js')
const clipboard = await load('clipboard.js')
const shortcuts = await load('shortcuts.js')
const layout = await load('catalog-layout.js')
const grouping = await load('grouping.js')
const selection = await load('selection.js')
const geometry = await load('geometry.js')
const snapping = await load('snapping.js')
const annotations = await load('annotations.js')
const documentModel = await load('document.js')
const markdown = await load('markdown.js')
const editorRender = await load('render.js')
const specModel = await import(pathToFileURL(join(SKILL_DIR, 'assets', 'editor-template', 'lib', 'model.mjs')).href)

/* ----------------------------- 文字样式 ----------------------------- */

const FIELD_HTML = '<div><span class="cfield" data-prop="title">标题</span><span class="cfield" data-prop="items.0.text">按钮</span></div>'

test('文字样式：字号 / 颜色 / 字重 只作用到对应文字', () => {
  const html = editorRender.applyTextStyles(FIELD_HTML, { title: { fs: 20, color: '#ff0000', weight: 'bold' } })
  assert.match(html, /data-prop="title" style="font-size:20px;color:#ff0000;font-weight:bold"/)
  assert.match(html, /data-prop="items.0.text">按钮/, '没覆盖的文字不应被改')
})

test('文字样式：保留组件给 cfield 附加的 class', () => {
  const html = editorRender.applyTextStyles(
    '<span class="cfield cfield-strong" data-prop="title">标题</span>',
    { title: { fs: 18 } },
  )
  assert.match(html, /class="cfield cfield-strong"/, '附加 class 不能在覆盖样式时丢失')
  assert.match(html, /data-prop="title" style="font-size:18px"/)
})

test('文字样式：非法值被丢弃，避免注入与离谱字号', () => {
  assert.equal(editorRender.textStyleCss({ fs: 3 }), '', '过小字号丢弃')
  assert.equal(editorRender.textStyleCss({ fs: 9999 }), '', '过大字号丢弃')
  assert.equal(editorRender.textStyleCss({ fs: 'abc' }), '')
  assert.equal(editorRender.textStyleCss({ color: 'url(javascript:alert(1))' }), '')
  assert.equal(editorRender.textStyleCss({ color: 'red' }), 'color:red')
  assert.equal(editorRender.textStyleCss({ color: 'rgba(0,0,0,.5)' }), 'color:rgba(0,0,0,.5)')
  assert.equal(editorRender.textStyleCss({ weight: '900' }), 'font-weight:900')
  assert.equal(editorRender.textStyleCss({ weight: 'heavy' }), '')
})

test('文字样式：没有覆盖时输出与输入完全一致', () => {
  assert.equal(editorRender.applyTextStyles(FIELD_HTML, null), FIELD_HTML)
  assert.equal(editorRender.applyTextStyles(FIELD_HTML, {}), FIELD_HTML)
  assert.equal(editorRender.applyTextStyles(FIELD_HTML, { unknown: { fs: 20 } }), FIELD_HTML)
})

test('文字样式：collectFields 列出全部可编辑文字，供面板逐项修改', () => {
  const fields = editorRender.collectFields(FIELD_HTML)
  assert.deepEqual(fields.map((f) => f.key), ['title', 'items.0.text'])
  assert.deepEqual(fields.map((f) => f.text), ['标题', '按钮'])
  assert.deepEqual(editorRender.collectFields(''), [])
  assert.deepEqual(editorRender.collectFields('<div>没有字段</div>'), [])
})

test('文字样式：编辑器与静态导出实现完全一致（同一份契约）', () => {
  const styles = { title: { fs: 18, color: '#3b6ef5' }, 'items.0.text': { color: '#0a7a3d', weight: '600' } }
  assert.equal(editorRender.applyTextStyles(FIELD_HTML, styles), specModel.applyTextStyles(FIELD_HTML, styles))
  const extraClass = '<span class="cfield cfield-strong" data-prop="title">标题</span>'
  assert.equal(editorRender.applyTextStyles(extraClass, styles), specModel.applyTextStyles(extraClass, styles))
  for (const style of [{ fs: 0 }, { fs: 12 }, { color: 'nope(' }, { weight: '700' }]) {
    assert.equal(editorRender.textStyleCss(style), specModel.textStyleCss(style), JSON.stringify(style))
  }
})

test('文字样式：渲染目录部件时带上元素上的 textStyles', () => {
  const def = {
    id: 'x',
    kind: 'component',
    name: 'X',
    render: () => FIELD_HTML,
  }
  const catalog = new Map([['x', def]])
  const el = { id: 'e1', kind: 'catalog', catalogId: 'x', props: {}, textStyles: { title: { fs: 30 } } }
  const html = specModel.renderCatalogElement(el, {}, catalog)
  assert.match(html, /data-prop="title" style="font-size:30px"/)
})


/* ----------------------------- 撤销 / 重做 ----------------------------- */

test('history：空历史不可撤销不可重做', () => {
  const h = history.createHistory()
  assert.equal(history.canUndo(h), false)
  assert.equal(history.canRedo(h), false)
  assert.equal(history.undoHistory(h, { v: 1 }), null)
  assert.equal(history.redoHistory(h, { v: 1 }), null)
})

test('history：压栈后可逐步撤销与重做', () => {
  const h = history.createHistory()
  history.pushHistory(h, { v: 1 }, { now: 1000 })
  assert.equal(history.canUndo(h), true)

  const undone = history.undoHistory(h, { v: 2 }, { now: 2000 })
  assert.deepEqual(undone, { v: 1 }, '撤销应回到改动前的快照')
  assert.equal(history.canUndo(h), false)
  assert.equal(history.canRedo(h), true)

  const redone = history.redoHistory(h, { v: 1 }, { now: 3000 })
  assert.deepEqual(redone, { v: 2 }, '重做应回到被撤销前的新状态')
  assert.equal(history.canRedo(h), false)
})

test('history：同一 key 的连续改动合并成一步', () => {
  const h = history.createHistory()
  history.pushHistory(h, { text: '' }, { key: 'field:title', now: 1000 })
  history.pushHistory(h, { text: 'a' }, { key: 'field:title', now: 1300 })
  history.pushHistory(h, { text: 'ab' }, { key: 'field:title', now: 1600 })
  assert.equal(history.historyDepth(h).undo, 1, '连续输入只应留下一步')
  assert.deepEqual(history.undoHistory(h, { text: 'abc' }, { now: 1700 }), { text: '' }, '撤销一次回到输入起点')
})

test('history：不同 key 或超出时间窗会分开成多步', () => {
  const h = history.createHistory()
  history.pushHistory(h, { v: 1 }, { key: 'a', now: 1000, windowMs: 500 })
  history.pushHistory(h, { v: 2 }, { key: 'b', now: 1100, windowMs: 500 })
  history.pushHistory(h, { v: 3 }, { key: 'a', now: 3000, windowMs: 500 })
  assert.equal(history.historyDepth(h).undo, 3)
})

test('history：新改动会清空重做栈，且深度受上限约束', () => {
  const h = history.createHistory({ limit: 3 })
  history.pushHistory(h, { v: 1 }, { now: 1000 })
  history.undoHistory(h, { v: 2 }, { now: 2000 })
  assert.equal(history.canRedo(h), true)
  history.pushHistory(h, { v: 9 }, { now: 3000 })
  assert.equal(history.canRedo(h), false, '新改动后重做应失效')

  for (let i = 0; i < 6; i += 1) history.pushHistory(h, { v: i }, { now: 4000 + i * 1000 })
  assert.equal(history.historyDepth(h).undo, 3, '历史上限应生效')
})

test('history：撤销后的新改动不会被并进被撤销的那串动作', () => {
  const h = history.createHistory()
  history.pushHistory(h, { v: 1 }, { key: 'typing', now: 1000 })
  history.undoHistory(h, { v: 2 }, { now: 1100 })
  history.pushHistory(h, { v: 3 }, { key: 'typing', now: 1200 })
  assert.equal(history.historyDepth(h).undo, 1, '撤销后应重新开一步，而不是被合并')
})

/* ----------------------------- 需求文档 ----------------------------- */

test('Markdown：标题 / 列表 / 表格 / 代码块 / 引用 / 图片 / 链接', () => {
  const html = markdown.renderMarkdown([
    '# 标题',
    '',
    '一段 **粗体** 与 *斜体*，`code`，[链接](https://example.com)。',
    '',
    '- 项目一',
    '  - 子项目',
    '- 项目二',
    '',
    '| 字段 | 类型 |',
    '| --- | :---: |',
    '| id | string |',
    '',
    '> 待确认：软删除？',
    '',
    '```json',
    '{"a":1}',
    '```',
    '',
    '![图](assets/a.png)',
  ].join('\n'))
  assert.ok(html.includes('<h1>标题</h1>'))
  assert.ok(html.includes('<strong>粗体</strong>') && html.includes('<em>斜体</em>'))
  assert.ok(html.includes('<code>code</code>'))
  assert.ok(html.includes('<a href="https://example.com" rel="noreferrer">链接</a>'))
  assert.ok(html.includes('<ul><li>项目一<ul><li>子项目</li></ul></li><li>项目二</li></ul>'))
  assert.ok(html.includes('<div class="md-table"><table>'))
  assert.ok(html.includes('style="text-align:center"'))
  assert.ok(html.includes('<blockquote>'))
  assert.ok(html.includes('<pre class="md-code" data-lang="json">'))
  assert.ok(html.includes('<img class="md-img" src="assets/a.png" alt="图">'))
})

test('Markdown：原始 HTML 与危险链接被转义 / 丢弃', () => {
  const html = markdown.renderMarkdown('<script>alert(1)</script>')
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.equal(html.includes('<script>'), false)

  assert.equal(markdown.renderInline('[x](javascript:alert(1))'), 'x')
  assert.equal(markdown.renderInline('![a](javascript:alert(1))'), 'a')
  assert.equal(markdown.renderInline('[x](https://ok.test)').includes('href="https://ok.test"'), true)
  assert.equal(markdown.renderInline('![a](data:image/png;base64,AA)').includes('src="data:image/png;base64,AA"'), true)
  const traversal = markdown.renderInline('![secret](../../secret.png)')
  assert.equal(traversal.includes('<img'), false, '越界图片路径不得渲染成 img')
  assert.equal(traversal.includes('secret'), true, '保留可读说明')
})

test('Markdown：图片地址可收集与替换（导出内联）', () => {
  const source = '![a](assets/a.png)\n\n![b](data:image/png;base64,AA)\n\n![a2](assets/a.png)'
  assert.deepEqual(markdown.collectMarkdownImages(source), ['assets/a.png'])
  const replaced = markdown.mapMarkdownImages(source, (src) => (src.startsWith('data:') ? src : `data:image/png;base64,${src.length}`))
  assert.ok(replaced.includes(`![a](data:image/png;base64,${'assets/a.png'.length})`))
  assert.ok(replaced.includes('data:image/png;base64,AA'), 'data URL 不能被替换')
})

test('document：章节正文是 Markdown，可统计字数并在光标处插入模板', () => {
  const section = documentModel.newSection('用户管理', 's1')
  assert.equal(section.id, 's1')
  assert.equal(section.title, '用户管理')
  assert.match(section.markdown, /## 用户管理/)
  assert.equal('blocks' in section, false, '章节不再带区块')
  assert.equal(documentModel.sectionTitleOf({ title: '  ' }), '未命名章节')
  assert.equal(documentModel.markdownWordCount(' # 标题\n\n正文 '), 5)

  const snippet = documentModel.DOC_SNIPPETS.find((item) => item.id === 'acceptance')
  const inserted = documentModel.insertSnippet('## 需求\n\n', snippet.text, 0)
  assert.ok(inserted.text.startsWith('### 验收标准'), '插入内容应出现在光标处')
  assert.ok(inserted.text.endsWith('## 需求\n\n'))
  assert.equal(inserted.caret, snippet.text.length)
})

/* ----------------------------- 批注同步 ----------------------------- */

test('批注：删除锚点时同步剔除批注，保留其它批注', () => {
  const list = [
    { id: 'a1', targetId: 'el-1' },
    { id: 'a2', targetId: 'el-2' },
    { id: 'a3', targetId: 'page-1' },
  ]
  assert.deepEqual(annotations.pruneAnnotations(list, ['el-1']).map((a) => a.id), ['a2', 'a3'])
  assert.deepEqual(annotations.pruneAnnotations(list, ['el-1', 'page-1']).map((a) => a.id), ['a2'])
  assert.equal(annotations.pruneAnnotations(list, []).length, 3, '没有删除目标时原样返回')
  assert.deepEqual(annotations.pruneAnnotations(null, ['el-1']), [])
  assert.deepEqual(annotations.pruneAnnotations(list, [null, '']).length, 3, '空 id 不应误删')
})

test('批注：删除页面时连带清掉页内元素的批注', () => {
  const page = { id: 'page-1', elements: [{ id: 'el-1' }, { id: 'el-2' }] }
  assert.deepEqual(annotations.pageTargetIds(page), ['page-1', 'el-1', 'el-2'])
  assert.deepEqual(annotations.pageTargetIds(null), [])
  assert.deepEqual(annotations.pageTargetIds({ id: 'p', elements: null }), ['p'])
})

/* ----------------------------- 剪贴板 ----------------------------- */

function sample(id = 'el-1') {
  return {
    id,
    kind: 'catalog',
    catalogId: 'comp-button',
    type: 'catalog:comp-button',
    x: 100,
    y: 80,
    w: 120,
    h: 36,
    props: { text: '按钮', style: { fs: 14 } },
    link: { type: 'page', pageId: 'p-2' },
    hotspots: [{ id: 'hs-old', label: '编辑', x: 0, y: 0, w: 40, h: 20 }],
  }
}

test('clipboard：粘贴生成新 id、保留源元素不变', () => {
  const source = sample()
  const [clone] = clipboard.pasteElements([source], null, { dx: 10, dy: 20 })
  assert.notEqual(clone.id, source.id)
  assert.equal(clone.x, 110)
  assert.equal(clone.y, 100)
  assert.equal(clone.catalogId, 'comp-button')
  assert.deepEqual(clone.link, source.link)
  assert.notEqual(clone.hotspots[0].id, 'hs-old', '热区 id 也要换新')
  assert.equal(source.x, 100, '不得改动源元素')
})

test('clipboard：pasteElements 重新定位且不超出页面', () => {
  const page = { width: 300, height: 200 }
  const source = { ...sample(), x: 280, y: 190, w: 120, h: 36 }
  const [pasted] = clipboard.pasteElements([source], page)
  assert.ok(pasted.x + pasted.w <= 300, '粘贴件不能越过右边界')
  assert.ok(pasted.y + pasted.h <= 200, '粘贴件不能越过下边界')
  assert.notEqual(pasted.id, source.id)
})

test('clipboard：pasteElements 多元素各自换 id，空输入返回空数组', () => {
  const page = { width: 1440, height: 900 }
  const pasted = clipboard.pasteElements([sample(), sample('el-2')], page)
  assert.equal(pasted.length, 2)
  assert.equal(new Set(pasted.map((el) => el.id)).size, 2, 'id 必须互不相同')
  assert.deepEqual(clipboard.pasteElements([], page), [])
  assert.deepEqual(clipboard.pasteElements(null, page), [])
})

test('clipboard：载荷格式只有本技能能解析', () => {
  const text = clipboard.serializeClipboard({ elements: [sample()], page: null })
  const parsed = clipboard.parseClipboard(text)
  assert.equal(parsed.elements.length, 1)
  assert.equal(parsed.page, null)
  assert.equal(clipboard.parseClipboard('随便一段文字'), null)
  assert.equal(clipboard.parseClipboard('{"elements":[]}'), null, '缺少版本标记不认')
  assert.equal(clipboard.parseClipboard(''), null)
})

test('clipboard：整页载荷可往返解析', () => {
  const page = { name: '首页', width: 800, height: 600, theme: 'light', bg: 'light', present: 'page', elements: [sample()] }
  const parsed = clipboard.parseClipboard(clipboard.serializeClipboard({ elements: [], page }))
  assert.equal(parsed.page.name, '首页')
  assert.equal(parsed.page.elements.length, 1)
  assert.deepEqual(parsed.elements, [])
})

test('clipboard：alignElement / reorderElement', () => {
  const page = { width: 1000, height: 600 }
  const el = { ...sample(), x: 100, y: 100, w: 200, h: 100 }

  assert.equal(clipboard.alignElement(el, page, 'left').x, 0)
  assert.equal(clipboard.alignElement(el, page, 'center').x, 400)
  assert.equal(clipboard.alignElement(el, page, 'right').x, 800)
  assert.equal(clipboard.alignElement(el, page, 'top').y, 0)
  assert.equal(clipboard.alignElement(el, page, 'middle').y, 250)
  assert.equal(clipboard.alignElement(el, page, 'bottom').y, 500)

  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual(clipboard.reorderElement(list, 'a', 'front').map((x) => x.id), ['b', 'c', 'a'])
  assert.deepEqual(clipboard.reorderElement(list, 'c', 'back').map((x) => x.id), ['c', 'a', 'b'])
  assert.deepEqual(clipboard.reorderElement(list, 'b', 'forward').map((x) => x.id), ['a', 'c', 'b'])
  assert.deepEqual(clipboard.reorderElement(list, 'b', 'backward').map((x) => x.id), ['b', 'a', 'c'])
  assert.deepEqual(clipboard.reorderElement(list, 'missing', 'front').map((x) => x.id), ['a', 'b', 'c'])
})

/* ----------------------------- 组合 ----------------------------- */

function groupSample() {
  return [
    { id: 'panel', kind: 'catalog', catalogId: 'comp-card', x: 0, y: 0, w: 300, h: 200 },
    { id: 'btn-1', kind: 'catalog', catalogId: 'comp-button', x: 20, y: 160, w: 80, h: 32, groupId: 'grp-a' },
    { id: 'btn-2', kind: 'catalog', catalogId: 'comp-button', x: 120, y: 160, w: 80, h: 32, groupId: 'grp-a' },
    { id: 'free', kind: 'catalog', catalogId: 'comp-button', x: 400, y: 40, w: 80, h: 32 },
  ]
}

test('grouping：点组合任一成员 → 整个组合', () => {
  const list = groupSample()
  assert.deepEqual(grouping.groupMemberIds(list, 'btn-1'), ['btn-1', 'btn-2'])
  assert.deepEqual(grouping.groupMemberIds(list, 'free'), ['free'])
  assert.deepEqual(grouping.groupMemberIds(list, 'nope'), [])
})

test('grouping：展开选择时把组合成员一并纳入', () => {
  const list = groupSample()
  assert.deepEqual(grouping.expandSelectionToGroups(list, ['btn-1']).sort(), ['btn-1', 'btn-2'])
  assert.deepEqual(grouping.expandSelectionToGroups(list, ['free']), ['free'])
  assert.deepEqual(grouping.expandSelectionToGroups(list, ['btn-1', 'free']).sort(), ['btn-1', 'btn-2', 'free'])
})

test('grouping：组合至少需要 2 个元素，解散只影响被选中的组合', () => {
  const list = groupSample()
  const single = grouping.groupSelected(list, ['free'])
  assert.equal(single.changed, false, '单个元素不能组合')

  const created = grouping.groupSelected(list, ['panel', 'free'], 'grp-new')
  assert.equal(created.changed, true)
  assert.equal(created.elements.find((el) => el.id === 'panel').groupId, 'grp-new')
  assert.equal(created.elements.find((el) => el.id === 'free').groupId, 'grp-new')

  const kept = grouping.ungroupSelected(list, ['panel'])
  assert.equal(kept.changed, false, '选中未组合元素时不应改动')

  const removed = grouping.ungroupSelected(list, ['btn-1'])
  assert.equal(removed.changed, true)
  assert.equal(removed.elements.find((el) => el.id === 'btn-1').groupId, undefined)
  assert.equal(removed.elements.find((el) => el.id === 'btn-2').groupId, undefined, '整组一起解散')
})

test('grouping：整体复制保留组合关系但 id 全部换新', () => {
  const list = groupSample().filter((el) => el.groupId === 'grp-a')
  const clones = grouping.cloneElementsWithGroups(list, { dx: 10, dy: 10, page: { width: 1440, height: 900 } })
  assert.equal(clones.length, 2)
  assert.notEqual(clones[0].id, list[0].id)
  assert.equal(clones[0].groupId, clones[1].groupId, '复制出来的两个按钮仍属于同一组')
  assert.notEqual(clones[0].groupId, 'grp-a', '新组合不能和源组合共用一个 id')
  assert.equal(clones[0].x, list[0].x + 10)
})

test('grouping：整页复制保留内部组合、换新页 id', () => {
  const page = { id: 'p1', name: '首页', width: 800, height: 600, theme: 'light', bg: 'light', present: 'page', elements: groupSample() }
  const { page: copy, sourcePageId } = grouping.clonePage(page)
  assert.notEqual(copy.id, 'p1')
  assert.equal(sourcePageId, 'p1')
  assert.match(copy.name, /副本$/)
  assert.equal(copy.elements.length, page.elements.length)
  assert.equal(new Set(copy.elements.map((el) => el.id)).size, page.elements.length, '元素 id 必须全换')
  const copiedGroup = copy.elements.filter((el) => el.groupId)
  assert.equal(copiedGroup.length, 2)
  assert.equal(copiedGroup[0].groupId, copiedGroup[1].groupId)
  assert.notEqual(copiedGroup[0].groupId, 'grp-a')
})

test('grouping：页面快照是深拷贝，改动快照不影响原页', () => {
  const page = { id: 'p1', name: 'A', elements: [{ id: 'a', kind: 'catalog', x: 1 }] }
  const snapshot = grouping.pageSnapshot(page)
  snapshot.elements[0].x = 999
  assert.equal(page.elements[0].x, 1)
  assert.equal(grouping.pageSnapshot(null), null)
})

/* ----------------------------- 选择 ----------------------------- */

test('selection：单选（含组合展开）、全选', () => {
  const list = groupSample()
  assert.deepEqual(selection.selectSingle(list, 'btn-1').sort(), ['btn-1', 'btn-2'])
  assert.deepEqual(selection.selectSingle(list, 'free'), ['free'])
  assert.deepEqual(selection.selectSingle(list, ''), [])
  assert.equal(selection.selectAll(list).length, 4)
  assert.deepEqual(selection.selectAll(null), [])
})

test('selection：Tab 轮换按层叠顺序循环', () => {
  const list = groupSample()
  assert.equal(selection.cycleSelection(list, [], 1), 'panel')
  assert.equal(selection.cycleSelection(list, ['panel'], 1), 'btn-1')
  assert.equal(selection.cycleSelection(list, ['free'], 1), 'panel', '到末尾应回到开头')
  assert.equal(selection.cycleSelection(list, ['panel'], -1), 'free', '反向应到末尾')
  assert.equal(selection.cycleSelection([], [], 1), '')
})

test('selection：框选命中判定', () => {
  const list = groupSample()
  const rect = { x: 0, y: 0, w: 260, h: 260 }
  const hits = selection.marqueeSelection(list, rect, geometry.rectsIntersect)
  assert.deepEqual(hits.sort(), ['btn-1', 'btn-2', 'panel'])
  // 组合成员被框住时，选中集合应扩到整组
  assert.deepEqual(grouping.expandSelectionToGroups(list, hits).sort(), ['btn-1', 'btn-2', 'panel'])
  assert.deepEqual(selection.selectedElements(list, ['free']).map((el) => el.id), ['free'])
})

test('selection：整组是否被完整选中', () => {
  const list = groupSample()
  assert.equal(selection.isWholeGroupSelected(list, ['btn-1', 'btn-2']), true)
  assert.equal(selection.isWholeGroupSelected(list, ['btn-1']), false)
  assert.equal(selection.isWholeGroupSelected(list, ['panel']), false, '未组合元素不算整组')
  assert.equal(selection.isWholeGroupSelected(list, []), false)
})

test('selection：Esc 从组合子元素回到整组，其余情况取消选择', () => {
  const list = groupSample()
  assert.deepEqual(selection.escapeSelection(list, ['btn-1']).sort(), ['btn-1', 'btn-2'], '深选成员回到整组')
  assert.deepEqual(selection.escapeSelection(list, ['btn-1', 'btn-2']), [], '整组再按 Esc 取消选择')
  assert.deepEqual(selection.escapeSelection(list, ['free']), [], '未组合元素直接取消')
  assert.deepEqual(selection.escapeSelection(list, []), [])
})

/* ----------------------------- 几何 ----------------------------- */

test('geometry：8 向手柄缩放', () => {
  const start = { x: 100, y: 100, w: 200, h: 100 }
  assert.deepEqual(geometry.resizeBounds(start, 'se', 20, 10), { x: 100, y: 100, w: 220, h: 110 })
  assert.deepEqual(geometry.resizeBounds(start, 'nw', 20, 10), { x: 120, y: 110, w: 180, h: 90 })
  assert.deepEqual(geometry.resizeBounds(start, 'n', 0, -20), { x: 100, y: 80, w: 200, h: 120 })
  assert.deepEqual(geometry.resizeBounds(start, 'w', 40, 0), { x: 140, y: 100, w: 160, h: 100 })
  assert.deepEqual(geometry.resizeBounds(start, 'e', 30, 0), { x: 100, y: 100, w: 230, h: 100 })
})

test('geometry：缩放不小于最小尺寸，Shift 保持比例', () => {
  const start = { x: 0, y: 0, w: 200, h: 100 }
  const tiny = geometry.resizeBounds(start, 'se', -500, -500)
  assert.equal(tiny.w, geometry.MIN_SIZE)
  assert.equal(tiny.h, geometry.MIN_SIZE)

  const ratio = geometry.resizeBounds(start, 'se', 200, 0, { keepRatio: true })
  assert.ok(Math.abs(ratio.w / ratio.h - 2) < 0.06, '等比缩放应保持 2:1')
})

test('geometry：框选矩形规范化与相交判定', () => {
  assert.deepEqual(geometry.rectFromPoints({ x: 100, y: 100 }, { x: 20, y: 40 }), { x: 20, y: 40, w: 80, h: 60 })
  assert.equal(geometry.rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), true)
  assert.equal(geometry.rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 5, h: 5 }), false)
  assert.equal(geometry.rectsIntersect(null, null), false)
})

test('geometry：包围盒与页面约束', () => {
  const bounds = geometry.boundsOf([{ x: 10, y: 20, w: 30, h: 40 }, { x: 100, y: 50, w: 20, h: 20 }])
  assert.deepEqual(bounds, { x: 10, y: 20, w: 110, h: 50 })
  assert.equal(geometry.boundsOf([]), null)
  assert.deepEqual(
    geometry.clampToPage({ x: 500, y: 400, w: 200, h: 100 }, { width: 600, height: 450 }),
    { x: 400, y: 350, w: 200, h: 100 },
  )
})

test('geometry：新增元素自动避开已有元素', () => {
  const page = { width: 400, height: 300 }
  const obstacle = { x: 100, y: 100, w: 100, h: 60 }
  const spot = geometry.findFreeSpot({ x: 110, y: 110, w: 80, h: 40 }, [obstacle], page)
  assert.equal(geometry.rectsIntersect(spot, obstacle), false, '落点不应与已有元素相交')
  assert.ok(spot.y >= 172 || spot.x >= 212, '应移动到障碍物的下方或右侧')
  assert.deepEqual(geometry.findFreeSpot({ x: 30, y: 20, w: 80, h: 40 }, [], page), { x: 30, y: 20, w: 80, h: 40 })
  assert.deepEqual(
    geometry.findFreeSpot({ x: 390, y: 290, w: 80, h: 40 }, [], page),
    { x: 320, y: 260, w: 80, h: 40 },
    '期望位置越界时先夹回页面',
  )
})

test('geometry：缩放手柄拖出页面时夹住移动边，固定边不动', () => {
  const page = { width: 600, height: 400 }
  // 右下角拖出页面：起点不变，宽高截到页面边界
  assert.deepEqual(
    geometry.clampResized({ x: 500, y: 300, w: 300, h: 200 }, page, 'se'),
    { x: 500, y: 300, w: 100, h: 100 },
  )
  // 左上角拖出页面：右下角固定，起点归零并缩减尺寸
  assert.deepEqual(
    geometry.clampResized({ x: -50, y: -20, w: 200, h: 120 }, page, 'nw'),
    { x: 0, y: 0, w: 150, h: 100 },
  )
  // 右边手柄：只夹宽，高不变
  assert.deepEqual(
    geometry.clampResized({ x: 500, y: 100, w: 300, h: 80 }, page, 'e'),
    { x: 500, y: 100, w: 100, h: 80 },
  )
})

/* ----------------------------- 吸附 ----------------------------- */

test('snapping：吸附到其它元素边缘并给出参考线', () => {
  const elements = [
    { id: 'fixed', x: 200, y: 100, w: 100, h: 50 },
    { id: 'moving', x: 0, y: 0, w: 50, h: 50 },
  ]
  const targets = snapping.collectSnapTargets(elements, ['moving'], { width: 1000, height: 800 })
  // 左边缘落在 198，离 200 只差 2px → 应吸附
  const result = snapping.snapBounds({ x: 198, y: 300, w: 50, h: 50 }, targets, 6)
  assert.equal(result.dx, 2)
  assert.equal(result.guides.some((guide) => guide.axis === 'x' && guide.pos === 200), true)
})

test('snapping：超出阈值不吸附，页面中心可吸附', () => {
  const targets = snapping.collectSnapTargets([], [], { width: 1000, height: 800 })
  const far = snapping.snapBounds({ x: 100, y: 100, w: 50, h: 50 }, targets, 6)
  assert.equal(far.dx, 0)
  assert.equal(far.dy, 0)

  // 中心 x = 495 → 离 500 差 5px，吸附后中心对齐
  const center = snapping.snapBounds({ x: 470, y: 20, w: 50, h: 50 }, targets, 6)
  assert.equal(center.dx, 5)
  assert.equal(center.guides[0].kind, 'page')
})

test('snapping：隐藏元素不产生吸附参考线', () => {
  const targets = snapping.collectSnapTargets([
    { id: 'hidden', x: 300, y: 300, w: 100, h: 50, hidden: true },
    { id: 'shown', x: 120, y: 10, w: 60, h: 30 },
  ], [], { width: 400, height: 300 })
  assert.equal(targets.x.some((item) => item.pos === 300), false)
  assert.equal(targets.x.some((item) => item.pos === 120), true)
})

test('snapping：被排除的元素不参与吸附', () => {
  const elements = [{ id: 'self', x: 100, y: 100, w: 50, h: 50 }]
  const targets = snapping.collectSnapTargets(elements, ['self'], { width: 0, height: 0 })
  assert.deepEqual(targets, { x: [], y: [] })
})

/* ----------------------------- 快捷键 ----------------------------- */

test('shortcuts：Ctrl 组合覆盖撤销/重做/复制/剪切/粘贴/保存/组合/全选', () => {
  const at = (key, extra = {}) => shortcuts.resolveShortcut({ key, ctrlKey: true, ...extra })
  assert.equal(at('z'), shortcuts.ACTIONS.UNDO)
  assert.equal(at('Z', { shiftKey: true }), shortcuts.ACTIONS.REDO)
  assert.equal(at('y'), shortcuts.ACTIONS.REDO)
  assert.equal(at('c'), shortcuts.ACTIONS.COPY)
  assert.equal(at('x'), shortcuts.ACTIONS.CUT)
  assert.equal(at('v'), shortcuts.ACTIONS.PASTE)
  assert.equal(at('d'), shortcuts.ACTIONS.DUPLICATE)
  assert.equal(at('g'), shortcuts.ACTIONS.GROUP)
  assert.equal(at('G', { shiftKey: true }), shortcuts.ACTIONS.UNGROUP)
  assert.equal(at('a'), shortcuts.ACTIONS.SELECT_ALL)
  assert.equal(at('s'), shortcuts.ACTIONS.SAVE)
})

test('shortcuts：整页复制粘贴单独占用 Shift 组合', () => {
  const at = (key, extra = {}) => shortcuts.resolveShortcut({ key, ctrlKey: true, shiftKey: true, ...extra })
  assert.equal(at('c'), shortcuts.ACTIONS.COPY_PAGE)
  assert.equal(at('v'), shortcuts.ACTIONS.PASTE_PAGE)
  assert.equal(at('x'), null, '其余 Shift 组合不劫持')
})

test('shortcuts：mac 用 ⌘，Windows 用 Ctrl', () => {
  assert.equal(shortcuts.resolveShortcut({ key: 'z', metaKey: true, platform: 'darwin' }), shortcuts.ACTIONS.UNDO)
  assert.equal(shortcuts.resolveShortcut({ key: 'z', ctrlKey: true, platform: 'darwin' }), null, 'mac 上 Ctrl+Z 不是撤销')
  assert.equal(shortcuts.resolveShortcut({ key: 'z', metaKey: true, platform: 'win32' }), null, 'Windows 上 Win 键不触发撤销')
  assert.equal(shortcuts.modLabel('darwin'), '⌘')
  assert.equal(shortcuts.modLabel('win32'), 'Ctrl')
})

test('shortcuts：方向键微调、删除、Esc、Tab 与缩放', () => {
  assert.equal(shortcuts.resolveShortcut({ key: 'ArrowLeft' }), shortcuts.ACTIONS.NUDGE_LEFT)
  assert.equal(shortcuts.resolveShortcut({ key: 'ArrowDown' }), shortcuts.ACTIONS.NUDGE_DOWN)
  assert.equal(shortcuts.resolveShortcut({ key: 'Delete' }), shortcuts.ACTIONS.DELETE)
  assert.equal(shortcuts.resolveShortcut({ key: 'Backspace' }), shortcuts.ACTIONS.DELETE)
  assert.equal(shortcuts.resolveShortcut({ key: 'Escape' }), shortcuts.ACTIONS.ESCAPE)
  assert.equal(shortcuts.resolveShortcut({ key: 'Tab' }), shortcuts.ACTIONS.SELECT_NEXT)
  assert.equal(shortcuts.resolveShortcut({ key: 'Tab', shiftKey: true }), shortcuts.ACTIONS.SELECT_PREV)
  assert.equal(shortcuts.resolveShortcut({ key: '=', ctrlKey: true }), shortcuts.ACTIONS.ZOOM_IN)
  assert.equal(shortcuts.resolveShortcut({ key: '-', ctrlKey: true }), shortcuts.ACTIONS.ZOOM_OUT)
  assert.equal(shortcuts.resolveShortcut({ key: '0', ctrlKey: true }), shortcuts.ACTIONS.ZOOM_FIT)
  assert.equal(shortcuts.resolveShortcut({ key: '1', ctrlKey: true }), shortcuts.ACTIONS.ZOOM_RESET)
})

test('shortcuts：不劫持无关按键与 Alt 组合（避免和浏览器/输入法冲突）', () => {
  assert.equal(shortcuts.resolveShortcut({ key: 'a' }), null)
  assert.equal(shortcuts.resolveShortcut({ key: 'F5' }), null)
  assert.equal(shortcuts.resolveShortcut({ key: 'z', altKey: true, ctrlKey: true }), null)
  assert.equal(shortcuts.resolveShortcut({ key: 'ArrowLeft', altKey: true }), null, 'Alt+方向键留给浏览器')
})

test('shortcuts：正在输入时只放行保存与缩放', () => {
  assert.equal(shortcuts.allowedWhileEditing(shortcuts.ACTIONS.SAVE), true)
  assert.equal(shortcuts.allowedWhileEditing(shortcuts.ACTIONS.ZOOM_FIT), true)
  assert.equal(shortcuts.allowedWhileEditing(shortcuts.ACTIONS.DELETE), false)
  assert.equal(shortcuts.allowedWhileEditing(shortcuts.ACTIONS.UNDO), false, '输入框内 Ctrl+Z 交给输入框')
  assert.equal(shortcuts.allowedWhileEditing(shortcuts.ACTIONS.PASTE), false)
})

test('shortcuts：可编辑目标的判定', () => {
  assert.equal(shortcuts.isEditableTarget({ tagName: 'INPUT' }), true)
  assert.equal(shortcuts.isEditableTarget({ tagName: 'TEXTAREA' }), true)
  assert.equal(shortcuts.isEditableTarget({ tagName: 'SELECT' }), true)
  assert.equal(shortcuts.isEditableTarget({ tagName: 'SPAN', isContentEditable: true }), true)
  assert.equal(shortcuts.isEditableTarget({ tagName: 'DIV' }), false)
  assert.equal(shortcuts.isEditableTarget(null), false)
})

test('shortcuts：微调步长与文案', () => {
  assert.deepEqual(shortcuts.nudgeDelta(shortcuts.ACTIONS.NUDGE_RIGHT, false), [1, 0])
  assert.deepEqual(shortcuts.nudgeDelta(shortcuts.ACTIONS.NUDGE_RIGHT, true), [10, 0])
  assert.deepEqual(shortcuts.nudgeDelta(shortcuts.ACTIONS.NUDGE_UP, false), [0, -1])
  assert.equal(shortcuts.shortcutLabel(shortcuts.ACTIONS.UNDO, 'win32'), 'Ctrl+Z')
  assert.equal(shortcuts.shortcutLabel(shortcuts.ACTIONS.UNDO, 'darwin'), '⌘+Z')
  assert.ok(shortcuts.SHORTCUT_HELP.length >= 10, '帮助面板应列出主要快捷键')
  for (const item of shortcuts.SHORTCUT_HELP) {
    assert.ok(item.action && item.text, '帮助项需有动作与说明')
    assert.ok(shortcuts.shortcutLabel(item.action), `帮助项缺快捷键文案：${item.action}`)
  }
})

/* ----------------------------- 组件库分组 ----------------------------- */

test('catalog-layout：分组按固定顺序，未知分组排在最后', () => {
  const entries = [
    { id: 'chart-line', name: '折线图', group: '图表', kind: 'chart' },
    { id: 'comp-card', name: '卡片', group: '数据展示', kind: 'component' },
    { id: 'custom-x', name: '自定义', group: '我的组件', kind: 'component' },
    { id: 'screen-crud', name: '列表页', group: '页面模板', kind: 'component' },
    { id: 'comp-rule', name: '规则标注', group: '需求标注', kind: 'component' },
  ]
  const groups = layout.groupEntries(entries)
  assert.deepEqual(groups.map((g) => g.name), ['页面模板', '数据展示', '图表', '需求标注', '我的组件'])
  assert.equal(groups[0].items[0].id, 'screen-crud')
  assert.ok(groups[0].hint, '已知分组应有说明')
})

test('catalog-layout：缺 group 时按 kind 兜底，搜索按名称/分组过滤', () => {
  const entries = [
    { id: 'a', name: '按钮', kind: 'component' },
    { id: 'b', name: '折线图', kind: 'chart' },
    { id: 'c', name: '筛选栏', group: '导航与布局', kind: 'component' },
  ]
  assert.deepEqual(layout.groupEntries(entries).map((g) => g.name), ['基础', '导航与布局', '图表'])

  assert.deepEqual(layout.groupEntries(entries, '筛选').map((g) => g.name), ['导航与布局'])
  assert.deepEqual(layout.groupEntries(entries, '图表').map((g) => g.name), ['图表'])
  assert.deepEqual(layout.groupEntries(entries, '不存在的词'), [])
})

test('catalog-layout：分组内保持条目原有顺序，空输入返回空', () => {
  const entries = [
    { id: 'a1', name: 'A1', group: '基础' },
    { id: 'a2', name: 'A2', group: '基础' },
  ]
  assert.deepEqual(layout.groupEntries(entries)[0].items.map((e) => e.id), ['a1', 'a2'])
  assert.deepEqual(layout.groupEntries([]), [])
  assert.deepEqual(layout.groupEntries(null), [])
  assert.equal(layout.groupOf({ kind: 'chart' }), '图表')
  assert.equal(layout.groupOf({ kind: 'component' }), '基础')
})
