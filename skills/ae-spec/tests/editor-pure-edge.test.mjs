import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  MIN_SIZE, alignWithin, clampResized, distributePatches, scaleElements,
} from '../assets/editor-template/src/geometry.js'
import { collectSnapTargets, snapBounds } from '../assets/editor-template/src/snapping.js'
import {
  cycleSelection, marqueeSelection, selectAll, selectedElements,
} from '../assets/editor-template/src/selection.js'
import {
  parseClipboard, pasteElements, serializeClipboard,
} from '../assets/editor-template/src/clipboard.js'
import {
  canRedo, canUndo, createHistory, historyDepth, pushHistory, redoHistory, undoHistory,
} from '../assets/editor-template/src/history.js'
import { pageTargetIds, pruneAnnotations } from '../assets/editor-template/src/annotations.js'
import {
  DOC_SNIPPETS, detectVisualTerms, insertSnippet, markdownWordCount, newSection, sectionTitleOf,
} from '../assets/editor-template/src/document.js'
import {
  ACTIONS, SHORTCUT_HELP, allowedWhileEditing, nudgeDelta, resolveShortcut, shortcutLabel,
} from '../assets/editor-template/src/shortcuts.js'
import {
  GROUP_HINTS, GROUP_ORDER, groupEntries, groupOf, groupRank,
} from '../assets/editor-template/src/catalog-layout.js'
import { clamp, findElement, getByPath, setByPath } from '../assets/editor-template/src/model.js'
import { applyTextStyles, collectFields, elementHtml } from '../assets/editor-template/src/render.js'
import { cloneElementsWithGroups, clonePage, groupSelected } from '../assets/editor-template/src/grouping.js'

/* ----------------------------- 几何 ----------------------------- */

test('整体缩放：空输入、零尺寸包围盒、负坐标都不产生 NaN', () => {
  assert.deepEqual(scaleElements([], { x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 20 }), [])
  const zero = scaleElements([{ id: 'a', x: 10, y: 10, w: 20, h: 20 }], { x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 100, h: 100 })
  assert.ok(Number.isFinite(zero[0].x) && Number.isFinite(zero[0].w))

  const negative = scaleElements([{ id: 'a', x: -50, y: -20, w: 100, h: 40 }], { x: -50, y: -20, w: 100, h: 40 }, { x: -50, y: -20, w: 200, h: 80 })
  assert.deepEqual(negative[0], { id: 'a', x: -50, y: -20, w: 200, h: 80 })
})

test('对齐到包围盒：未知模式保持原样，缺参数返回 null', () => {
  const el = { id: 'a', x: 1, y: 2, w: 10, h: 10 }
  assert.deepEqual(alignWithin(el, { x: 0, y: 0, w: 100, h: 100 }, 'bogus'), el)
  assert.equal(alignWithin(el, null, 'left'), null)
  assert.equal(alignWithin(null, { x: 0, y: 0, w: 1, h: 1 }, 'left'), null)
})

test('等距分布：乱序输入、负坐标、重叠（负间距）、垂直方向', () => {
  const unsorted = [
    { id: 'c', x: 100, y: 0, w: 10, h: 10 },
    { id: 'a', x: 0, y: 0, w: 10, h: 10 },
    { id: 'b', x: 30, y: 0, w: 10, h: 10 },
  ]
  assert.deepEqual(distributePatches(unsorted, 'x'), [{ id: 'b', x: 50 }])

  const negative = [
    { id: 'a', x: -100, y: 0, w: 10, h: 10 },
    { id: 'b', x: -50, y: 0, w: 10, h: 10 },
    { id: 'c', x: 20, y: 0, w: 10, h: 10 },
  ]
  assert.deepEqual(distributePatches(negative, 'x'), [{ id: 'b', x: -40 }])

  const overlapping = [
    { id: 'a', x: 0, y: 0, w: 100, h: 10 },
    { id: 'b', x: 10, y: 0, w: 10, h: 10 },
    { id: 'c', x: 20, y: 0, w: 10, h: 10 },
  ]
  assert.deepEqual(distributePatches(overlapping, 'x'), [{ id: 'b', x: 55 }], '空间不足时允许负间距')

  const vertical = [
    { id: 'a', x: 0, y: 0, w: 10, h: 10 },
    { id: 'b', x: 0, y: 30, w: 10, h: 10 },
    { id: 'c', x: 0, y: 100, w: 10, h: 10 },
  ]
  assert.deepEqual(distributePatches(vertical, 'y'), [{ id: 'b', y: 50 }])
})

test('缩放夹取：没有页面尺寸时仍保证最小尺寸', () => {
  assert.deepEqual(clampResized({ x: 5, y: 6, w: 100, h: 50 }, {}, 'se'), { x: 5, y: 6, w: 100, h: 50 })
  assert.deepEqual(clampResized({ x: 5, y: 6, w: -5, h: 0 }, null, 'se'), { x: 5, y: 6, w: MIN_SIZE, h: MIN_SIZE })
})

/* ----------------------------- 吸附 ----------------------------- */

test('吸附：多个候选取最近，双轴同时吸附，阈值为 0 时只认精确命中', () => {
  const elements = [
    { id: 'near', x: 100, y: 100, w: 20, h: 20 },
    { id: 'far', x: 104, y: 104, w: 20, h: 20 },
  ]
  const targets = collectSnapTargets(elements, [], { width: 0, height: 0 })
  const one = snapBounds({ x: 101, y: 500, w: 10, h: 10 }, targets, 6)
  assert.equal(one.dx, -1, '应吸到最近的 100')
  assert.equal(one.guides[0].pos, 100)

  const both = snapBounds({ x: 98, y: 98, w: 10, h: 10 }, targets, 6)
  assert.equal(both.dx, 1)
  assert.equal(both.dy, 1)
  assert.equal(both.guides.length, 2)

  const exact = snapBounds({ x: 100, y: 100, w: 10, h: 10 }, targets, 0)
  assert.equal(exact.dx, 0)
  assert.equal(exact.guides.length, 2, '精确命中仍然给出参考线')
  const miss = snapBounds({ x: 106, y: 106, w: 10, h: 10 }, targets, 0)
  assert.equal(miss.dx, 0)
  assert.equal(miss.guides.length, 0, '阈值为 0 时差 1px 也不吸附')
})

/* ----------------------------- 选择 ----------------------------- */

test('选择：空矩形、贴边不算相交、选中顺序按页面层叠', () => {
  const list = [{ id: 'a', x: 0, y: 0, w: 10, h: 10 }, { id: 'b', x: 10, y: 0, w: 10, h: 10 }]
  assert.deepEqual(marqueeSelection(list, null, () => true), [])
  assert.deepEqual(marqueeSelection(list, { x: 0, y: 0, w: 10, h: 10 }, (rect, el) => rect.x < el.x + el.w && rect.x + rect.w > el.x && rect.y < el.y + el.h && rect.y + rect.h > el.y), ['a'])
  assert.deepEqual(selectedElements(list, ['b', 'a']).map((el) => el.id), ['a', 'b'])
  assert.deepEqual(selectAll([null, { id: 'a' }]), ['a'])
  assert.equal(cycleSelection(list, ['missing'], 1), 'a')
  assert.equal(cycleSelection(list, ['missing'], -1), 'b')
})

/* ----------------------------- 剪贴板 ----------------------------- */

test('剪贴板：载荷过滤非法元素与空页面，Unicode 往返不变', () => {
  assert.equal(parseClipboard('{"aeSpec":1,"elements":[null,{"kind":"catalog","id":"a"}],"page":{"elements":"x"}}').elements.length, 1)
  assert.equal(parseClipboard('{"aeSpec":1,"elements":[],"page":{"elements":"x"}}'), null)
  const payload = { elements: [{ id: 'a', kind: 'catalog', props: { text: '中文 🚀' } }], page: null }
  const round = parseClipboard(serializeClipboard(payload))
  assert.equal(round.elements[0].props.text, '中文 🚀')
  assert.equal(parseClipboard('{"aeSpec":2,"elements":[]}'), null)
})

test('粘贴：负坐标也夹回页面内，尺寸大于页面时贴左上角', () => {
  const page = { width: 300, height: 200 }
  const [pasted] = pasteElements([{ id: 'a', kind: 'catalog', x: -100, y: -80, w: 50, h: 50 }], page)
  assert.ok(pasted.x >= 0 && pasted.y >= 0, `粘贴件不能落在页面外：${pasted.x},${pasted.y}`)
  const [huge] = pasteElements([{ id: 'b', kind: 'catalog', x: 10, y: 10, w: 400, h: 300 }], page)
  assert.deepEqual([huge.x, huge.y], [0, 0], '比页面还大时贴左上角')
  assert.deepEqual(cloneElementsWithGroups([]), [])
})

/* ----------------------------- 历史 ----------------------------- */

test('历史：上限为 1、窗口边界恰好合并、连续重做', () => {
  const one = createHistory({ limit: 1 })
  pushHistory(one, { v: 1 }, { now: 1 })
  pushHistory(one, { v: 2 }, { now: 2 })
  assert.equal(historyDepth(one).undo, 1)

  const edge = createHistory()
  pushHistory(edge, { v: 1 }, { key: 'k', now: 1000, windowMs: 500 })
  pushHistory(edge, { v: 2 }, { key: 'k', now: 1500, windowMs: 500 })
  assert.equal(historyDepth(edge).undo, 1, '恰好等于时间窗仍算同一步')

  const chain = createHistory()
  pushHistory(chain, { v: 1 }, { now: 1 })
  pushHistory(chain, { v: 2 }, { now: 2 })
  assert.deepEqual(undoHistory(chain, { v: 3 }), { v: 2 })
  assert.deepEqual(undoHistory(chain, { v: 2 }), { v: 1 })
  assert.deepEqual(redoHistory(chain, { v: 1 }), { v: 2 })
  assert.deepEqual(redoHistory(chain, { v: 2 }), { v: 3 })
  assert.equal(canUndo(chain), true)
  assert.equal(canRedo(chain), false)
  assert.equal(pushHistory(chain, null), false)
})

/* ----------------------------- 批注 ----------------------------- */

test('批注清理：重复目标、空 id、页面内元素都正确处理', () => {
  const list = [{ id: 'a', targetId: 'x' }, { id: 'b', targetId: 'x' }, { id: 'c', targetId: 'y' }]
  assert.deepEqual(pruneAnnotations(list, ['x', 'x']).map((item) => item.id), ['c'])
  assert.deepEqual(pageTargetIds({ id: 'p', elements: [{ id: 'e1' }, null, { id: 'e2' }] }), ['p', 'e1', 'e2'])
})

/* ----------------------------- 文档 ----------------------------- */

test('文档：模板 id 唯一，插入越界光标被夹取', () => {
  assert.equal(new Set(DOC_SNIPPETS.map((item) => item.id)).size, DOC_SNIPPETS.length)
  for (const item of DOC_SNIPPETS) assert.ok(item.label && item.text, `${item.id} 模板不完整`)

  const atEnd = insertSnippet('abc', 'S', 999)
  assert.equal(atEnd.text, 'abc\nS', '越界光标追加到末尾，且与上一行之间补换行')
  const atStart = insertSnippet('abc', 'S', -5)
  assert.equal(atStart.text, 'Sabc')
  assert.equal(atStart.caret, 1)
  const noCaret = insertSnippet('abc', 'S', undefined)
  assert.equal(noCaret.text, 'abc\nS')

  assert.equal(markdownWordCount(''), 0)
  assert.equal(markdownWordCount(' 中 文  a b '), 4)
  assert.equal(sectionTitleOf({ title: '  ' }), '未命名章节')
  assert.equal(newSection('', 'x').title, '新章节')
  assert.deepEqual(detectVisualTerms('宽 120px，主色 #fff，两列布局'), ['像素尺寸', '颜色配色', '布局摆放'])
  assert.deepEqual(detectVisualTerms('纯业务规则：删除后 30 天可恢复'), [])
})

/* ----------------------------- 快捷键 ----------------------------- */

test('快捷键：动作唯一，帮助条目都指向真实动作且有文案', () => {
  const values = Object.values(ACTIONS)
  assert.equal(new Set(values).size, values.length, '动作名不能重复')
  for (const item of SHORTCUT_HELP) {
    assert.ok(values.includes(item.action), `帮助项引用了不存在的动作：${item.action}`)
    assert.ok(item.text, `帮助项缺少说明：${item.action}`)
    assert.ok(shortcutLabel(item.action), `帮助项缺少快捷键文案：${item.action}`)
  }
  assert.equal(allowedWhileEditing(ACTIONS.ZOOM_SELECTION), false, '输入时 Shift+2 应留给输入框')
  assert.deepEqual(nudgeDelta('unknown', true), [0, 0])
  assert.equal(resolveShortcut({ key: '2', shiftKey: true, platform: 'darwin' }), ACTIONS.ZOOM_SELECTION)
})

/* ----------------------------- 组件库分组 ----------------------------- */

test('组件库分组：顺序唯一，说明只挂在已登记分组上，搜索忽略大小写', () => {
  assert.equal(new Set(GROUP_ORDER).size, GROUP_ORDER.length)
  for (const key of Object.keys(GROUP_HINTS)) assert.ok(GROUP_ORDER.includes(key), `${key} 未登记顺序`)
  assert.ok(groupRank('表单') < groupRank('图表'))
  assert.equal(groupRank('未登记'), GROUP_ORDER.length)
  assert.equal(groupOf(null), '基础')
  assert.equal(groupOf({ kind: 'chart' }), '图表')

  const entries = [{ id: 'a', name: 'Button', group: 'Form' }]
  assert.equal(groupEntries(entries, 'button').length, 1)
  assert.equal(groupEntries(entries, 'FORM').length, 1)
  assert.equal(groupEntries(entries, 'none').length, 0)
})

/* ----------------------------- 编辑模型 / 渲染 ----------------------------- */

test('编辑模型：点路径可建数组、覆盖标量、读取空值', () => {
  const obj = { list: [], config: 'old' }
  setByPath(obj, 'list.0.name', '第一')
  setByPath(obj, 'config.deep.value', 1)
  assert.equal(getByPath(obj, 'list.0.name'), '第一')
  assert.equal(getByPath(obj, 'config.deep.value'), 1)
  assert.equal(getByPath(null, 'a.b'), undefined)
  assert.equal(getByPath(obj, 'missing.path'), undefined)
  assert.equal(clamp(-5, 0, 10), 0)
  assert.equal(clamp(50, 0, 10), 10)

  const spec = { prototype: { pages: [{ elements: [{ id: 'e1', x: 1 }] }] } }
  assert.equal(findElement(spec, 'e1').x, 1)
  assert.equal(findElement(spec, 'missing'), null)
  assert.equal(findElement(null, 'e1'), null)
})

test('渲染：collectFields 去重，图片占位与组件异常都有可见提示', () => {
  const fields = collectFields('<span class="cfield" data-prop="a">1</span><span class="cfield" data-prop="a">2</span><span class="cfield" data-prop="b">3</span>')
  assert.deepEqual(fields, [{ key: 'a', text: '1' }, { key: 'b', text: '3' }])

  assert.match(elementHtml({ kind: 'image', alt: '图' }, null, {}, ''), /图片占位 图/)
  assert.match(elementHtml({ kind: 'catalog', catalogId: 'x', props: {} }, { render: () => { throw new Error('boom') } }, {}), /渲染失败/)
  assert.match(elementHtml({ kind: 'catalog', catalogId: 'x', props: {} }, { render: () => '' }, {}), /空渲染/)
  assert.match(elementHtml({ kind: 'catalog', catalogId: 'x', props: {} }, null, {}), /未知目录部件/)

  const existing = '<span class="cfield" data-prop="a" style="color:red">1</span>'
  assert.equal(
    applyTextStyles(existing, { a: { fs: 20 } }),
    '<span class="cfield" data-prop="a" style="color:red;font-size:20px">1</span>',
    '已有 style 时追加覆盖，而不是整段丢弃',
  )
})

test('组合：空页面 / 缺失字段复制时补齐默认值，重复 id 不误组合', () => {
  const { page } = clonePage(null)
  assert.equal(page.width, 1440)
  assert.equal(page.height, 900)
  assert.equal(page.theme, 'light')
  assert.equal(page.bg, 'light')
  assert.equal(page.present, 'page')
  assert.deepEqual(page.elements, [])
  assert.match(page.name, /副本$/)

  const duplicate = groupSelected([{ id: 'a' }], ['a', 'a'])
  assert.equal(duplicate.changed, false, '去重后不足 2 个')
})
