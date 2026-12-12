import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadCatalog } from '../assets/editor-template/lib/model.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')

/** 真实内置目录（不附加本期层） */
async function builtinCatalog() {
  return loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-invariants') })
}

/** 点路径取值（与编辑器属性面板同一语义） */
function getByPath(obj, path) {
  let cur = obj
  for (const part of String(path).split('.')) {
    if (cur == null) return undefined
    cur = cur[part]
  }
  return cur
}

/** 去掉合法的 SVG 命名空间声明后再查外部资源 */
function withoutXmlns(html) {
  return String(html).replace(/xmlns(?::\w+)?="https?:\/\/[^"]*"/g, '')
}

const EXTERNAL = /https?:\/\/|(?:src|href)\s*=\s*["']\/\/|javascript:|<script\b/i

test('目录条目元数据与 propSchema 全覆盖（106 条）', async () => {
  const catalog = await builtinCatalog()
  assert.deepEqual(catalog.errors, [])
  assert.equal(catalog.entries.size, 106)

  for (const entry of catalog.entries.values()) {
    assert.match(entry.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${entry.id} 不是 kebab-case`)
    assert.ok(['chart', 'component'].includes(entry.kind), `${entry.id} kind 非法`)
    assert.ok(String(entry.name || '').trim(), `${entry.id} 缺少 name`)
    assert.ok(String(entry.group || '').trim(), `${entry.id} 缺少 group`)
    assert.ok(Number.isInteger(entry.size.w) && entry.size.w > 0, `${entry.id} 宽度非法`)
    assert.ok(Number.isInteger(entry.size.h) && entry.size.h > 0, `${entry.id} 高度非法`)

    // defaultProps 必须可 JSON 往返（会随 spec.json 落盘）
    const roundTrip = JSON.parse(JSON.stringify(entry.defaultProps || {}))
    assert.deepEqual(roundTrip, entry.defaultProps || {}, `${entry.id} 的 defaultProps 不可序列化`)

    for (const field of entry.propSchema) {
      const value = getByPath(entry.defaultProps || {}, field.key)
      assert.notEqual(value, undefined, `${entry.id}.${field.key} 在 defaultProps 中不存在`)
      if (field.type === 'select') {
        assert.ok(Array.isArray(field.options) && field.options.length, `${entry.id}.${field.key} 缺少 options`)
        assert.ok(field.options.every((option) => typeof option === 'string'), `${entry.id}.${field.key} 的 options 必须是字符串`)
      }
    }
  }
})

test('目录条目：渲染确定、任意尺寸不崩溃、非空', async () => {
  const catalog = await builtinCatalog()
  for (const entry of catalog.entries.values()) {
    const props = JSON.parse(JSON.stringify(entry.defaultProps || {}))
    const one = entry.render(JSON.parse(JSON.stringify(props)), { width: entry.size.w, height: entry.size.h, theme: 'light' })
    const two = entry.render(JSON.parse(JSON.stringify(props)), { width: entry.size.w, height: entry.size.h, theme: 'light' })
    assert.equal(one, two, `${entry.id} 的渲染不确定（同一输入应得到同一输出）`)

    for (const size of [{ w: 80, h: 40 }, { w: 1600, h: 1000 }]) {
      for (const theme of ['light', 'dark']) {
        const out = entry.render(JSON.parse(JSON.stringify(props)), { width: size.w, height: size.h, theme })
        assert.equal(typeof out, 'string', `${entry.id} 在 ${size.w}×${size.h}/${theme} 未返回字符串`)
        assert.ok(out.trim().length > 0, `${entry.id} 在 ${size.w}×${size.h}/${theme} 渲染为空`)
      }
    }
  }
})

test('目录条目：导出物不含外部资源、脚本或内联事件', async () => {
  const catalog = await builtinCatalog()
  for (const entry of catalog.entries.values()) {
    const html = withoutXmlns(entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), {
      width: entry.size.w,
      height: entry.size.h,
      theme: 'light',
    }))
    assert.doesNotMatch(html, EXTERNAL, `${entry.id} 渲染出外部资源或脚本`)
    assert.doesNotMatch(html, /\son\w+\s*=/i, `${entry.id} 渲染出内联事件处理器`)
  }
})

test('目录条目：文字字段全部转义，不产生可执行标签', async () => {
  const catalog = await builtinCatalog()
  const payload = '"><img src=x onerror=alert(1)><script>alert(2)</script>'
  const textKeys = ['title', 'text', 'label', 'name', 'subtitle', 'content', 'message', 'trigger', 'placeholder', 'alt', 'description']
  for (const entry of catalog.entries.values()) {
    for (const key of textKeys) {
      if (typeof getByPath(entry.defaultProps || {}, key) !== 'string') continue
      const props = JSON.parse(JSON.stringify(entry.defaultProps))
      const parts = key.split('.')
      let cur = props
      for (const part of parts.slice(0, -1)) cur = cur[part]
      cur[parts[parts.length - 1]] = payload
      const html = entry.render(props, { width: entry.size.w, height: entry.size.h, theme: 'light' })
      assert.ok(!html.includes('<img src=x onerror='), `${entry.id}.${key} 未转义，可注入标签`)
      assert.ok(!html.includes('<script>alert(2)</script>'), `${entry.id}.${key} 未转义，可注入脚本`)
    }
  }
})

test('目录条目：可编辑字段的 data-prop 都能在 defaultProps 中解析', async () => {
  const catalog = await builtinCatalog()
  const failures = []
  for (const entry of catalog.entries.values()) {
    const html = entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), {
      width: entry.size.w,
      height: entry.size.h,
      theme: 'light',
    })
    for (const match of String(html).matchAll(/data-prop="([^"]*)"/g)) {
      const key = match[1]
      if (getByPath(entry.defaultProps || {}, key) === undefined) failures.push(`${entry.id}: ${key}`)
    }
  }
  assert.deepEqual(failures, [], `data-prop 指向了不存在的默认值：\n${failures.join('\n')}`)
})

test('目录条目：interactive 输出真实控件且不外链', async () => {
  const catalog = await builtinCatalog()
  let count = 0
  for (const entry of catalog.entries.values()) {
    if (typeof entry.interactive !== 'function') continue
    count += 1
    const html = entry.interactive(JSON.parse(JSON.stringify(entry.defaultProps || {})), {
      width: entry.size.w,
      height: entry.size.h,
      theme: 'light',
      elementId: 'el-invariant',
    })
    assert.equal(typeof html, 'string', `${entry.id} interactive 未返回字符串`)
    assert.match(html, /<(input|select|textarea|button)/, `${entry.id} interactive 应输出真实原生控件`)
    assert.doesNotMatch(withoutXmlns(html), EXTERNAL, `${entry.id} interactive 渲染出外部资源`)
    assert.doesNotThrow(() => {
      entry.interactive({ items: [null, {}], options: [null, 1], values: 'x', value: {} }, {
        width: 300,
        height: 200,
        theme: 'dark',
      })
    }, `${entry.id} interactive 对畸形 props 崩溃`)
  }
  assert.ok(count >= 12, `应至少有 12 个条目提供 interactive，实际 ${count}`)
})

test('目录条目：任意字符串属性都不能逃出属性 / style 上下文', async () => {
  const catalog = await builtinCatalog()
  const payload = '"><img src=x onerror=alert(1)><script>alert(2)</script>'
  const setByPath = (obj, path, value) => {
    let cur = obj
    for (const part of path.slice(0, -1)) cur = cur[part]
    cur[path[path.length - 1]] = value
  }
  const walk = (value, path, visit) => {
    if (typeof value === 'string') visit(path)
    else if (Array.isArray(value)) value.forEach((item, index) => walk(item, path.concat(String(index)), visit))
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) walk(item, path.concat(key), visit)
  }
  const failures = []
  for (const entry of catalog.entries.values()) {
    const ctx = { width: entry.size.w, height: entry.size.h, theme: 'light', elementId: 'el-invariant' }
    const outputs = [{ name: 'render', run: (props) => entry.render(props, ctx) }]
    if (typeof entry.interactive === 'function') outputs.push({ name: 'interactive', run: (props) => entry.interactive(props, ctx) })
    walk(entry.defaultProps || {}, [], (path) => {
      for (const output of outputs) {
        const props = JSON.parse(JSON.stringify(entry.defaultProps || {}))
        setByPath(props, path, payload)
        let html = ''
        try {
          html = output.run(props)
        } catch (error) {
          failures.push(`${entry.id}.${path.join('.')} (${output.name}) 崩溃：${error.message}`)
          continue
        }
        if (/<img src=x onerror=| <script>alert\(2\)<\/script>/.test(String(html))) failures.push(`${entry.id}.${path.join('.')} (${output.name})`)
      }
    })
  }
  assert.deepEqual(failures, [])
})

test('目录条目：可点处都有 data-ctrl，控件都有 data-label', async () => {
  const catalog = await builtinCatalog()
  const TAG = /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  const issues = []
  for (const entry of catalog.entries.values()) {
    const html = entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), {
      width: entry.size.w,
      height: entry.size.h,
      theme: 'light',
      elementId: 'el-invariant',
    })
    for (const match of String(html).matchAll(TAG)) {
      const attrs = match[2]
      const hasCtrl = /data-ctrl\s*=/.test(attrs)
      const hasLabel = /data-label\s*=/.test(attrs)
      if (hasCtrl && !hasLabel) issues.push(`${entry.id}: data-ctrl 缺少 data-label`)
      if (/cursor\s*:\s*pointer/i.test(attrs) && !hasCtrl) issues.push(`${entry.id}: cursor:pointer 没有 data-ctrl`)
    }
  }
  assert.deepEqual(issues, [])
})

test('图表条目：真实 SVG 图元与合法 viewBox', async () => {
  const catalog = await builtinCatalog()
  const charts = [...catalog.entries.values()].filter((entry) => entry.kind === 'chart')
  assert.equal(charts.length, 14)
  for (const entry of charts) {
    const html = entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), {
      width: entry.size.w,
      height: entry.size.h,
      theme: 'light',
    })
    assert.match(html, /<svg\b/, `${entry.id} 应输出 SVG`)
    assert.match(html, /viewBox="0 0 [\d.]+ [\d.]+"/, `${entry.id} 缺少合法 viewBox`)
    assert.match(html, /<(path|rect|circle|line|polyline|polygon|text)\b/, `${entry.id} 没有真实图元`)
  }
})
