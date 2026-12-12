import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  MIN_SIZE, alignWithin, boundsOf, distributePatches, scaleElements,
} from '../assets/editor-template/src/geometry.js'
import {
  ACTIONS, resolveShortcut, shortcutLabel, nudgeDelta,
} from '../assets/editor-template/src/shortcuts.js'
import { normalizeLink, elementLinkValue } from '../assets/editor-template/lib/model.mjs'
import { renderPageMarkup } from '../assets/editor-template/lib/static.mjs'

test('选区整体缩放：元素按包围盒比例映射位置与尺寸', () => {
  const from = { x: 0, y: 0, w: 100, h: 100 }
  const to = { x: 0, y: 0, w: 200, h: 50 }
  const scaled = scaleElements([
    { id: 'a', x: 10, y: 20, w: 20, h: 40 },
    { id: 'b', x: 50, y: 50, w: 50, h: 50 },
  ], from, to)
  assert.deepEqual(scaled[0], { id: 'a', x: 20, y: 10, w: 40, h: 20 })
  assert.deepEqual(scaled[1], { id: 'b', x: 100, y: 25, w: 100, h: 25 })
})

test('选区整体缩放：最小尺寸兜底，空输入安全返回', () => {
  const scaled = scaleElements([{ id: 'a', x: 0, y: 0, w: 40, h: 40 }], { x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 1, h: 1 })
  assert.equal(scaled[0].w, MIN_SIZE)
  assert.equal(scaled[0].h, MIN_SIZE)
  assert.deepEqual(scaleElements([], { x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 20 }), [])
  assert.deepEqual(scaleElements([{ id: 'a' }], null, null), [])
})

test('对齐到任意包围盒：六种模式', () => {
  const box = { x: 100, y: 50, w: 400, h: 200 }
  const el = { id: 'a', x: 0, y: 0, w: 80, h: 40 }
  assert.equal(alignWithin(el, box, 'left').x, 100)
  assert.equal(alignWithin(el, box, 'center').x, 260)
  assert.equal(alignWithin(el, box, 'right').x, 420)
  assert.equal(alignWithin(el, box, 'top').y, 50)
  assert.equal(alignWithin(el, box, 'middle').y, 130)
  assert.equal(alignWithin(el, box, 'bottom').y, 210)
  assert.equal(alignWithin(null, box, 'left'), null)
})

test('等距分布：首尾不动、中间均匀、少于 3 个不变', () => {
  const list = [
    { id: 'a', x: 0, y: 0, w: 10, h: 10 },
    { id: 'b', x: 30, y: 30, w: 10, h: 10 },
    { id: 'c', x: 100, y: 100, w: 10, h: 10 },
  ]
  assert.deepEqual(distributePatches(list, 'x'), [{ id: 'b', x: 50 }])
  // 垂直方向按 y 排序后同样只动中间
  assert.deepEqual(distributePatches(list, 'y'), [{ id: 'b', y: 50 }])
  assert.deepEqual(distributePatches(list.slice(0, 2), 'x'), [])
})

test('快捷键：Shift+2 缩放到选区，动作与展示文案同源', () => {
  assert.equal(resolveShortcut({ key: '2', shiftKey: true }), ACTIONS.ZOOM_SELECTION)
  assert.equal(resolveShortcut({ key: '@', shiftKey: true }), ACTIONS.ZOOM_SELECTION)
  assert.equal(resolveShortcut({ key: '+', shiftKey: true, ctrlKey: true }), ACTIONS.ZOOM_IN, 'Ctrl+Shift+= 等同 Ctrl++')
  assert.equal(shortcutLabel(ACTIONS.ZOOM_SELECTION, 'win32'), 'Shift+2')
  assert.deepEqual(nudgeDelta(ACTIONS.NUDGE_RIGHT, true), [10, 0])
  assert.deepEqual(nudgeDelta(ACTIONS.NUDGE_UP, false), [0, -1])
})

test('跳转链接保留合法转场，丢弃非法值', () => {
  assert.deepEqual(normalizeLink({ type: 'page', pageId: 'p1', transition: 'slide-left' }), { type: 'page', pageId: 'p1', transition: 'slide-left' })
  assert.deepEqual(normalizeLink({ type: 'page', pageId: 'p1', transition: 'explode' }), { type: 'page', pageId: 'p1' })
  assert.equal(elementLinkValue({ link: { type: 'page', pageId: 'p1', transition: 'dissolve' } }), 'page:p1')
})

test('静态页：隐藏元素不导出，跳转带上 data-transition', () => {
  const catalog = new Map([['comp-x', {
    id: 'comp-x',
    render: (props) => `<div>${props.text || ''}</div>`,
  }]])
  const page = {
    id: 'p1',
    name: '首页',
    width: 400,
    height: 300,
    theme: 'light',
    bg: 'light',
    present: 'page',
    elements: [
      { id: 'el-hidden', kind: 'catalog', catalogId: 'comp-x', x: 0, y: 0, w: 100, h: 40, hidden: true, props: { text: '不该出现' } },
      { id: 'el-a', kind: 'catalog', catalogId: 'comp-x', x: 0, y: 0, w: 100, h: 40, props: { text: '跳转按钮' }, link: { type: 'page', pageId: 'p2', transition: 'slide-up' } },
    ],
  }
  const html = renderPageMarkup(page, new Map(), catalog, [{ id: 'p1', name: '首页' }, { id: 'p2', name: '详情' }])
  assert.ok(!html.includes('不该出现'), '隐藏元素不参与导出')
  assert.match(html, /data-transition="slide-up"/)
  assert.match(html, /data-link="page:p2"/)
})

test('包围盒计算覆盖空列表与负坐标', () => {
  assert.equal(boundsOf([]), null)
  assert.deepEqual(boundsOf([{ x: -10, y: 5, w: 20, h: 10 }, { x: 20, y: -5, w: 10, h: 30 }]), { x: -10, y: -5, w: 40, h: 30 })
})
