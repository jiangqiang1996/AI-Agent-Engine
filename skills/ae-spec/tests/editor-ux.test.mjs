import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE_DIR = join(SKILL_DIR, 'assets', 'editor-template')

function read(rel) {
  return readFileSync(join(TEMPLATE_DIR, rel), 'utf8')
}

test('多选整体缩放：选区包围盒 + 8 向手柄 + 比例映射', () => {
  const stage = read('src/components/CanvasStage.vue')
  assert.match(stage, /selection-frame/)
  assert.match(stage, /start-resize-box/)
  assert.match(stage, /boundsOf\(/)
  const interaction = read('src/composables/useCanvasInteraction.js')
  assert.match(interaction, /function startBoxResize/)
  assert.match(interaction, /scaleElements\(start, box, resized\)/)
  const app = read('src/App.vue')
  assert.match(app, /function startSelectionResize/)
})

test('图层面板：双击改名、隐藏、锁定，App 统一写回', () => {
  const layers = read('src/components/LayerList.vue')
  assert.match(layers, /startRename/)
  assert.match(layers, /layer-rename/)
  assert.match(layers, /hidden: !el\.hidden/)
  assert.match(layers, /locked: !el\.locked/)
  assert.match(layers, /emit\('update'/)
  const app = read('src/App.vue')
  assert.match(app, /function updateLayerElement/)
  assert.match(app, /@update="updateLayerElement"/)
  const element = read('src/components/CanvasElement.vue')
  assert.match(element, /if \(props\.locked\)/)
  assert.match(element, /select-deep/)
})

test('原型连线：属性面板发起、页签作目标、流程面板汇总、转场可配', () => {
  const property = read('src/components/PropertyPanel.vue')
  assert.match(property, /connect-start/)
  assert.match(property, /LINK_TRANSITIONS/)
  assert.match(property, /emit\('distribute'/)
  const app = read('src/App.vue')
  assert.match(app, /function startConnect/)
  assert.match(app, /function connectToPage/)
  assert.match(app, /connectSourceId/)
  const toolbar = read('src/components/ToolBar.vue')
  assert.match(toolbar, /connect-target/)
  const flow = read('src/components/FlowPanel.vue')
  assert.match(flow, /connections/)
  assert.match(flow, /emit\('select'/)
  assert.match(flow, /emit\('open'/)
})

test('预览可点区域提示与转场运行时同源', () => {
  const preview = read('src/components/PreviewOverlay.vue')
  assert.match(preview, /显示可点区域/)
  assert.match(preview, /HINT_CSS/)
  assert.match(preview, /contentDocument/)
  const runtime = read('src/prototype-runtime.js')
  assert.match(runtime, /function playTransition/)
  assert.match(runtime, /function transitionOf/)
  assert.match(runtime, /proto-enter-/)
  const staticFile = read('lib/static.mjs')
  assert.match(staticFile, /proto-enter-slide-left/)
  assert.match(staticFile, /data-transition/)
})

test('对齐与分布：多选对齐到选区，Shift+2 缩放到选区', () => {
  const app = read('src/App.vue')
  assert.match(app, /boundsOf\(selectedEls\.value\)/)
  assert.match(app, /function distributeSelection/)
  assert.match(app, /function zoomToSelection/)
  assert.match(app, /case ACTIONS\.ZOOM_SELECTION/)
})
