import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { scaffoldComponent, componentSource, COMPONENT_ID_RE } from '../assets/editor-template/lib/scaffold.mjs'
import { loadCatalog } from '../assets/editor-template/lib/model.mjs'
import { workspaceDirs } from '../assets/editor-template/lib/paths.mjs'
import { runBuild } from '../assets/editor-template/lib/build.mjs'

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'spec-component-'))
}

const WORK = { slug: 'spec', date: '20260101', name: 'req-a' }

test('组件 id 规则与脚手架源码：字段齐全、语法可编译', () => {
  assert.equal(COMPONENT_ID_RE.test('comp-my-panel'), true)
  assert.equal(COMPONENT_ID_RE.test('MyPanel'), false)
  assert.equal(COMPONENT_ID_RE.test('comp--x'), false)

  const source = componentSource({ id: 'comp-my-panel', name: '我的面板', group: '本期自定义', width: 360, height: 220 })
  assert.match(source, /id: "comp-my-panel"/)
  assert.match(source, /name: "我的面板"/)
  assert.match(source, /group: "本期自定义"/)
  assert.match(source, /size: \{ w: 360, h: 220 \}/)
  assert.match(source, /data-prop/)
  assert.ok(!/import\s+/.test(source), '生成的组件应自包含，不 import 技能内部文件')
})

test('组件显示名含引号 / 注释符时，生成的模块仍是合法 JS', async () => {
  const root = tempRoot()
  try {
    const dirs = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-a' })
    const name = "Bob's */ 面板"
    const result = scaffoldComponent({ dir: dirs.catalogDir, id: 'comp-tricky', name, group: "组's" })

    const check = spawnSync(process.execPath, ['--check', result.file], { encoding: 'utf8' })
    assert.equal(check.status, 0, check.stderr)

    const mod = await import(`${pathToFileURL(result.file).href}?t=${Date.now()}`)
    assert.equal(mod.default.name, name)
    assert.equal(mod.default.group, "组's")
    assert.equal(mod.default.defaultProps.title, name)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('scaffoldComponent 在需求工作区生成组件，拒绝覆盖与非法 id', () => {
  const root = tempRoot()
  try {
    const dirs = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-a' })
    const result = scaffoldComponent({ dir: dirs.catalogDir, id: 'comp-my-panel', name: '我的面板' })
    assert.equal(result.file, join(dirs.catalogDir, 'comp-my-panel.js'))
    assert.ok(existsSync(result.file))
    assert.match(readFileSync(result.file, 'utf8'), /comp-my-panel/)

    assert.throws(() => scaffoldComponent({ dir: dirs.catalogDir, id: 'comp-my-panel' }), /已存在/)
    assert.throws(() => scaffoldComponent({ dir: dirs.catalogDir, id: 'Bad Id' }), /kebab-case/)
    assert.throws(() => scaffoldComponent({ dir: '', id: 'comp-x' }), /缺少组件目录/)

    // 生成的文件必须能被 node 编译
    const check = spawnSync(process.execPath, ['--check', result.file], { encoding: 'utf8' })
    assert.equal(check.status, 0, check.stderr)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工作区目录隔离：同一项目的不同日期 / 需求互不覆盖', () => {
  const root = tempRoot()
  try {
    const a = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'phase-a' })
    const b = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'phase-b' })
    const c = workspaceDirs(root, { slug: 'spec', date: '20260202', name: 'phase-a' })
    const dirs = new Set([a.dir, b.dir, c.dir])
    assert.equal(dirs.size, 3)
    assert.equal(a.catalogDir.includes(join('20260101', 'phase-a', 'catalog')), true)
    assert.equal(c.catalogDir.includes(join('20260202', 'phase-a', 'catalog')), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('本期自定义组件参与目录合并，并能在导出里按 catalogId 预渲染', async () => {
  const root = tempRoot()
  try {
    const dirs = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-a' })
    mkdirSync(dirs.dir, { recursive: true })
    scaffoldComponent({ dir: dirs.catalogDir, id: 'comp-my-panel', name: '我的面板' })

    const catalog = await loadCatalog({ projectDir: dirs.catalogDir })
    const entry = catalog.entries.get('comp-my-panel')
    assert.ok(entry, '自定义组件应被加载')
    assert.equal(entry.layer, 'project')
    const html = entry.render(entry.defaultProps, { width: 320, height: 200, theme: 'light' })
    assert.match(html, /我的面板/)
    assert.match(html, /data-prop="title"/)

    const spec = {
      meta: { title: '自定义组件用例', version: '1.0.0' },
      sections: [],
      prototype: {
        startPageId: 'p1',
        pages: [{
          id: 'p1',
          name: '首页',
          width: 800,
          height: 600,
          theme: 'light',
          bg: 'light',
          present: 'page',
          elements: [{
            id: 'el-1',
            kind: 'catalog',
            catalogId: 'comp-my-panel',
            type: 'catalog:comp-my-panel',
            x: 20,
            y: 20,
            w: 320,
            h: 200,
            props: { title: '面板标题', text: '面板正文' },
          }],
        }],
      },
      annotations: [],
    }
    writeFileSync(dirs.specPath, JSON.stringify(spec, null, 2))
    const built = await runBuild({ workspace: dirs })
    assert.equal(built.render.problems.length, 0)
    assert.ok(built.htmlPath.startsWith(dirs.distDir))
    assert.match(readFileSync(built.htmlPath, 'utf8'), /面板标题/)

    // 另一个工作区不受影响
    const other = workspaceDirs(root, { slug: 'spec', date: '20260101', name: 'req-b' })
    assert.equal(existsSync(other.specPath), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})