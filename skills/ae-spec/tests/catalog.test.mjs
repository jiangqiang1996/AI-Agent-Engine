import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { loadCatalog, validateCatalogDef, wireControls } from '../assets/editor-template/lib/model.mjs'
import { setByPath } from '../assets/editor-template/src/model.js'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CATALOG_DIR = join(SKILL_DIR, 'assets', 'editor-template', 'catalog')

/** 读取目录模块原始源码里的 id */
function declaredId(file) {
  const text = readFileSync(join(CATALOG_DIR, file), 'utf8')
  const match = text.match(/id:\s*['"]([^'"]+)['"]/)
  return match ? match[1] : null
}

const catalogFiles = readdirSync(CATALOG_DIR).filter((f) => f.endsWith('.js') && !f.startsWith('_')).sort()

test('目录 id 命名统一：全部 kebab-case，且与文件名同源', () => {
  const bad = []
  for (const file of catalogFiles) {
    const id = declaredId(file)
    if (!id) {
      bad.push(`${file} 没有声明 id`)
      continue
    }
    // 约定：id 全小写 kebab-case
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) bad.push(`${file} 的 id="${id}" 不是 kebab-case`)
    // 约定：id 是「可选前缀 + 文件名」，文件名是 id 去掉层级前缀后的部分
    const base = file.replace(/\.js$/, '')
    const allowed = [base, `comp-${base}`, `screen-${base}`]
    if (!allowed.includes(id)) bad.push(`${file} 的 id="${id}" 与文件名不同源`)
  }
  assert.deepEqual(bad, [], `目录命名不一致：\n${bad.join('\n')}`)
})

test('所有 id 全局唯一', () => {
  const seen = new Map()
  for (const file of catalogFiles) {
    const id = declaredId(file)
    if (!id) continue
    assert.equal(seen.has(id), false, `id 重复："${id}" 同时出现在 ${seen.get(id)} 与 ${file}`)
    seen.set(id, file)
  }
})

test('树节点 data-prop 用完整嵌套路径，就地编辑不会写到别的节点', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-tree-path') })
  const tree = catalog.entries.get('comp-tree')
  const html = tree.render(JSON.parse(JSON.stringify(tree.defaultProps)), { width: tree.size.w, height: tree.size.h, theme: 'light' })
  assert.match(html, /data-prop="nodes\.0\.label"/)
  assert.match(html, /data-prop="nodes\.0\.children\.0\.label"/)
  assert.match(html, /data-prop="nodes\.0\.children\.0\.children\.0\.label"/)
  assert.match(html, /data-prop="nodes\.0\.children\.1\.label"/)
  assert.ok(!/data-prop="nodes\.1\.label"/.test(html), '不能把子节点索引当成根节点索引')
})

test('图表图例不与标题叠字：有标题时图例下移，条目多时换行', async () => {
  const { legend } = await import(pathToFileURL(join(CATALOG_DIR, '_helpers.js')).href)
  const pal = ['#000']
  const single = legend(['访问量'], 400, 30, pal)
  assert.match(single, /<rect[^>]*y="22"/, '图例应下移到标题下方')
  assert.match(single, /<text[^>]*y="31"/)

  const many = legend(Array.from({ length: 10 }, (_, i) => `系列${i}`), 300, 30, pal)
  const ys = [...many.matchAll(/<rect[^>]*y="(\d+)"/g)].map((m) => Number(m[1]))
  assert.ok(new Set(ys).size >= 2, '条目过多时应换行而不是溢出画布左侧')
  assert.ok(Math.min(...ys) >= 0, '换行后不得出现负坐标')
})

test('样式辅助：值不能逃出 style 声明或触发外部请求', async () => {
  const { styleString } = await import(pathToFileURL(join(CATALOG_DIR, '_helpers.js')).href)
  const css = styleString({
    bg: 'red" onmouseover="alert(1)',
    color: 'blue; background:url(x)',
    border: '1px solid #000;position:fixed',
  })
  assert.ok(!css.includes('"'), '引号会逃出 style 属性')
  assert.ok(!css.includes('url('), '不能带外部请求')
  assert.ok(!css.includes(';position'), '不能额外插入声明')
  assert.equal(styleString({ weight: 'bold' }), 'font-weight:bold;')
  assert.equal(styleString({ weight: 'bold;color:red' }), '')
  assert.equal(styleString({ align: 'center' }), 'text-align:center;')
  assert.equal(styleString({ align: 'center;position:fixed' }), '')
})

test('组合模板：data-prop 与本地控件 id 都带命名空间', async () => {
  const { compose } = await import(pathToFileURL(join(CATALOG_DIR, '_helpers.js')).href)
  const child = {
    render: () => '<span class="cfield" data-prop="label">x</span><div data-ctrl="tab" data-toggle-group="tabs" data-panel="p1"></div><div data-ctrl-panel="p1"></div>',
  }
  const html = compose(child, {}, {}, 'left')
  assert.match(html, /data-prop="left\.label"/)
  assert.match(html, /data-toggle-group="left-tabs"/)
  assert.match(html, /data-panel="left-p1"/)
  assert.match(html, /data-ctrl-panel="left-p1"/)
})

test('图表组件把图例放在标题下方（避免标题与图例重叠）', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-legend') })
  const cases = [
    ['chart-pie', null],
    ['chart-donut', null],
    ['chart-line', {
      categories: ['一月', '二月'],
      series: [{ name: '访问量', values: [10, 20] }, { name: '登录用户', values: [5, 8] }],
    }],
    ['chart-bar', {
      categories: ['一月', '二月'],
      series: [{ name: '销量', values: [10, 20] }, { name: '退货', values: [1, 2] }],
    }],
  ]
  for (const [id, data] of cases) {
    const entry = catalog.entries.get(id)
    assert.ok(entry, `缺少 ${id}`)
    const props = { ...entry.defaultProps, title: '一个足够长的图表标题' }
    if (data) props.data = data
    const html = entry.render(props, { width: 420, height: 260, theme: 'light' })
    assert.match(html, /<rect[^>]*y="2[0-9]"/, `${id} 的图例应与标题错开`)
  }
})

test('图表坐标轴：最大值贴紧数据，刻度保持整数', async () => {
  const { niceMax, yGrid } = await import(pathToFileURL(join(CATALOG_DIR, '_helpers.js')).href)
  assert.equal(niceMax(57), 60, '纵轴不应给到 100 而把柱子压在下半区')
  const frame = { cfg: {}, x: 36, y: 26, iw: 600, ih: 200 }
  const labels = [...yGrid(frame, niceMax(57), 4).matchAll(/>([\d.]+)<\/text>/g)].map((match) => match[1])
  assert.deepEqual(labels, ['60', '45', '30', '15', '0'])
})

test('图表图例带占用顶部留白，不与网格线重叠', async () => {
  const { chartFrame } = await import(pathToFileURL(join(CATALOG_DIR, '_helpers.js')).href)
  const withLegend = chartFrame(400, 260, { title: '标题', config: { showLegend: true } })
  const withoutLegend = chartFrame(400, 260, { title: '标题', config: { showLegend: false } })
  assert.equal(withLegend.y - withoutLegend.y, 18, '有图例时应为图例预留一行')
})

test('统计卡片组：末行不足时居中排布，不贴左留空', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-stat') })
  const entry = catalog.entries.get('comp-stat')
  const items = Array.from({ length: 9 }, (_, i) => ({ label: `指标${i}`, value: String(i) }))
  const html = entry.render({ items, columns: 5 }, { width: 1208, height: 220, theme: 'light' })
  assert.ok(html.includes('display:flex;flex-wrap:wrap;align-content:stretch;justify-content:center'), '末行应居中')
  assert.ok(html.includes('flex:0 0 calc((100% - 48px) / 5)'), '每张卡片应占固定的五分之一宽度')
})

test('后台外壳：菜单项带 page 时输出 data-goto，没有目标页则不输出', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-goto') })
  const shell = catalog.entries.get('screen-shell')
  const html = shell.render({
    brand: '后台',
    menus: [
      { label: '用户管理', page: 'page-user' },
      { label: '系统管理', children: [{ label: '角色管理', page: 'page-role' }] },
      { label: '无目标' },
    ],
  }, { width: 1440, height: 900, theme: 'light' })
  assert.match(html, /data-goto="page-user"/)
  assert.match(html, /data-goto="page-role"/)
  assert.equal((html.match(/data-goto=/g) || []).length, 2, '只有带 page 的菜单项才声明跳转')
})

test('菜单布局模板是多个目录条目的组合，字段命名空间写回模板 props', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-menu') })
  const ctx = { width: 1440, height: 900, theme: 'light' }
  // 每个模板至少由这些子条目组合而成（data-prop 前缀 == 子条目命名空间）
  const expected = {
    'screen-menu-sidebar': ['sidenav', 'topbar', 'breadcrumb', 'tabs'],
    'screen-menu-top': ['topbar', 'tabs', 'breadcrumb'],
    'screen-menu-hybrid': ['topbar', 'sidenav', 'breadcrumb', 'tabs'],
    'screen-menu-rail': ['topbar', 'sidenav', 'submenu', 'breadcrumb'],
  }
  for (const [id, prefixes] of Object.entries(expected)) {
    const entry = catalog.entries.get(id)
    assert.ok(entry, `缺少 ${id}`)
    const html = entry.render(JSON.parse(JSON.stringify(entry.defaultProps)), ctx)
    for (const prefix of prefixes) {
      assert.ok(html.includes(`data-prop="${prefix}.`), `${id} 没有组合 ${prefix} 子条目`)
    }
    // 组合不是截图：子条目的语义控件原样保留
    assert.match(html, /data-ctrl="menu"/, `${id} 组合后丢了菜单控件语义`)
  }

  // 就地改字写到模板自己的 props，再渲染时子条目显示新文字
  const entry = catalog.entries.get('screen-menu-sidebar')
  const props = JSON.parse(JSON.stringify(entry.defaultProps))
  const before = entry.render(props, ctx)
  assert.ok(before.includes('data-prop="sidenav.items.0.label">工作台<'))
  setByPath(props, 'sidenav.items.0.label', '改过的菜单')
  const after = entry.render(props, ctx)
  assert.ok(after.includes('data-prop="sidenav.items.0.label">改过的菜单<'), '编辑应写回模板 props 并传给子条目')
  assert.ok(!after.includes('data-prop="sidenav.items.0.label">工作台<'), '旧文字不应残留')
})

test('组合模板声明 parts：部件都在目录里，且都在自己的命名空间下渲染', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-parts') })
  const ctx = { width: 1440, height: 900, theme: 'light' }
  const controlPairs = (html) => new Set([...String(html).matchAll(/data-ctrl="([^"]+)" data-label="([^"]*)"/g)].map((m) => `${m[1]}|${m[2]}`))
  let templates = 0
  for (const entry of catalog.entries.values()) {
    const pairs = Object.entries(entry.parts || {})
    if (!pairs.length) continue
    templates += 1
    const props = JSON.parse(JSON.stringify(entry.defaultProps))
    const html = entry.render(props, ctx)
    const rendered = controlPairs(html)
    for (const [prefix, id] of pairs) {
      const child = catalog.entries.get(id)
      assert.ok(child, `${entry.id} 声明的部件 ${id} 不在目录里`)
      const childHtml = child.render(JSON.parse(JSON.stringify(props[prefix] || {})), ctx)
      const childControls = [...controlPairs(childHtml)]
      if (childControls.length) {
        assert.ok(childControls.some((pair) => rendered.has(pair)), `${entry.id} 没有真正组合 ${prefix}（${id}）的控件`)
      } else {
        assert.ok(html.includes(`data-prop="${prefix}.`), `${entry.id} 没有真正组合 ${prefix}（${id}）`)
      }
    }
  }
  assert.ok(templates >= 4, `应有至少 4 个组合模板，实际 ${templates}`)

  // 页面模板按定义就是复杂组件：必须由多个目录条目组合，不能自己画一整页
  const pageTemplates = [...catalog.entries.values()].filter((entry) => entry.group === '页面模板')
  assert.ok(pageTemplates.length >= 6, `页面模板数量不足：${pageTemplates.length}`)
  for (const entry of pageTemplates) {
    assert.ok(Object.keys(entry.parts || {}).length >= 2, `${entry.id} 页面模板必须由多个目录条目组合而成`)
  }
})

test('菜单 / 按钮组件都声明 data-ctrl：可点击处无遗漏，控件都有标签', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-ctrl') })
  const TAG_RE = /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)>/g
  // 这些组件必须至少包含这么多控件；数字是回归下限，不是上限
  const expected = {
    'screen-shell': 10,
    'comp-sidenav': 4,
    'comp-topbar': 3,
    'comp-breadcrumb': 2,
    'comp-tabs': 3,
    'comp-toolbar': 5,
    'comp-pagination': 5,
    'comp-tree': 6,
    'comp-accordion': 2,
    'comp-carousel': 3,
    'comp-form': 2,
    'comp-filter': 2,
    'comp-list': 2,
    'screen-crud': 15,
    'comp-filelist': 9,
    'comp-upload': 1,
    'comp-button': 1,
    'comp-player': 2,
    'comp-audio': 1,
    'comp-videowall': 4,
    'comp-stepper': 2,
    'comp-alert': 1,
    'comp-select': 4,
    'chart-map': 1,
  }

  for (const entry of catalog.entries.values()) {
    const html = entry.render(JSON.parse(JSON.stringify(entry.defaultProps || {})), {
      width: entry.size.w,
      height: entry.size.h,
      theme: 'light',
    })
    const tags = [...html.matchAll(TAG_RE)].map((match) => match[0])
    for (const tag of tags) {
      if (/cursor:pointer/.test(tag)) {
        assert.match(tag, /data-ctrl=/, `${entry.id} 有可点击元素未声明 data-ctrl：${tag.slice(0, 140)}`)
      }
      if (/data-ctrl=/.test(tag)) {
        assert.match(tag, /data-label=/, `${entry.id} 的控件缺少 data-label：${tag.slice(0, 140)}`)
      }
      if (/data-(?:goto|link)=/.test(tag)) {
        assert.match(tag, /data-ctrl=/, `${entry.id} 的跳转元素缺少 data-ctrl：${tag.slice(0, 140)}`)
      }
    }
    const { controls } = wireControls(html, [])
    const floor = expected[entry.id]
    if (floor) assert.ok(controls.length >= floor, `${entry.id} 只渲染出 ${controls.length} 个控件，少于期望的 ${floor}`)
  }
})

test('每个目录条目都有完整的元数据与可用的 propSchema', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog') })
  assert.deepEqual(catalog.errors, [])

  for (const entry of catalog.entries.values()) {
    assert.ok(entry.name && entry.name.trim(), `${entry.id} 缺少 name`)
    assert.ok(['chart', 'component'].includes(entry.kind), `${entry.id} 的 kind 非法`)
    assert.ok(entry.group && entry.group.trim(), `${entry.id} 缺少 group`)
    assert.ok(entry.size && entry.size.w > 0 && entry.size.h > 0, `${entry.id} 的 size 非法`)
    assert.equal(typeof entry.render, 'function', `${entry.id} 缺少 render`)
    assert.ok(Array.isArray(entry.propSchema), `${entry.id} 的 propSchema 必须是数组`)

    for (const field of entry.propSchema) {
      assert.ok(field.key, `${entry.id} 有 propSchema 项缺少 key`)
      assert.ok(
        ['text', 'number', 'color', 'select', 'boolean', 'json', 'list', 'object', 'tree', 'page'].includes(field.type),
        `${entry.id}.${field.key} 的 type 非法：${field.type}`,
      )
      if (field.type === 'select') {
        assert.ok(Array.isArray(field.options) && field.options.length, `${entry.id}.${field.key} 的 select 缺少 options`)
      }
    }

    // propSchema 里的每个 key 都应能在 defaultProps 中找到（否则面板一上手就是空值）
    const missing = entry.propSchema
      .map((field) => field.key)
      .filter((key) => {
        const parts = String(key).split('.')
        let cur = entry.defaultProps
        for (const part of parts) {
          if (cur == null || typeof cur !== 'object') return true
          cur = cur[part]
        }
        return cur === undefined
      })
    assert.deepEqual(missing, [], `${entry.id} 的 propSchema 键在 defaultProps 中不存在：${missing.join(', ')}`)
  }
})

test('图表按文档声明的 data 结构必须真能出图', async () => {
  // references/charts.md 里声明的结构，逐条实现验证
  const DOCS = {
    'chart-line': { categories: ['一月', '二月'], series: [{ name: 'A', values: [1, 2] }] },
    'chart-area': { categories: ['一月', '二月'], series: [{ name: 'A', values: [1, 2] }] },
    'chart-bar': { categories: ['一月', '二月'], series: [{ name: 'A', values: [1, 2] }] },
    'chart-stacked-bar': { categories: ['一月', '二月'], series: [{ name: 'A', values: [1, 2] }] },
    'chart-hbar': { categories: ['华东', '华北'], values: [10, 20] },
    'chart-pie': { items: [{ name: 'A', value: 1 }, { name: 'B', value: 2 }] },
    'chart-donut': { items: [{ name: 'A', value: 1 }, { name: 'B', value: 2 }] },
    'chart-funnel': { items: [{ name: 'A', value: 1 }, { name: 'B', value: 2 }] },
    'chart-gauge': { value: 60, max: 100, name: '完成率' },
    'chart-radar': { indicators: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] },
    'chart-scatter': { points: [[1, 2], [3, 4]], series: [{ name: 'S', points: [[1, 2]] }] },
    'chart-heatmap': { rows: ['X', 'Y'], cols: ['A', 'B'], values: [[1, 2], [3, 4]] },
    'chart-sparkline': { values: [1, 3, 2] },
  }

  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-2') })
  for (const [id, data] of Object.entries(DOCS)) {
    const entry = catalog.entries.get(id)
    assert.ok(entry, `doc 提到的图表 ${id} 不存在`)
    const props = { ...JSON.parse(JSON.stringify(entry.defaultProps)), data, title: 'T' }
    const out = entry.render(props, { width: 440, height: 260, theme: 'light' })
    const shapes = (String(out).match(/<(path|rect|circle|polyline|polygon|line)\b/g) || []).length
    assert.ok(shapes > 0, `${id} 按文档结构 ${JSON.stringify(data)} 渲染后没有任何图元`)
  }
})

test('每个目录条目对畸形 props 都不崩溃（防御式渲染）', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-3') })

  const malformed = [
    {},
    { data: null },
    { data: [] },
    { data: {} },
    { items: null },
    { items: [null, undefined, 0, '', {}] },
    { rows: null, cols: null, values: null },
    { series: [null] },
    { title: 123, label: null, text: {} },
    { config: null },
    { config: { colors: 'not-an-array' } },
    { nodes: [null] },
    { points: [null] },
    { highlight: 'not-an-array' },
    { regionLinks: [] },
    { drill: 'guangdong' },
  ]

  for (const entry of catalog.entries.values()) {
    for (const props of malformed) {
      assert.doesNotThrow(
        () => {
          const out = entry.render(props, { width: 300, height: 200, theme: 'dark' })
          assert.equal(typeof out, 'string', `${entry.id} 渲染结果应为字符串`)
        },
        `${entry.id} 在 props=${JSON.stringify(props)} 时崩溃`,
      )
    }
  }
})

test('目录条目在深浅两种底色下都要有可读性区分（组件除外）', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-4') })
  // 只抽查"跟随底色"的关键组件；装饰件（按钮/图标/二维码）允许品牌色固定
  const followTheme = ['comp-card', 'comp-table', 'comp-text', 'comp-input', 'comp-tabs', 'comp-tree', 'comp-form', 'comp-stat']
  for (const id of followTheme) {
    const entry = catalog.entries.get(id)
    if (!entry) continue
    const light = entry.render(entry.defaultProps, { width: 400, height: 300, theme: 'light' })
    const dark = entry.render(entry.defaultProps, { width: 400, height: 300, theme: 'dark' })
    assert.notEqual(light, dark, `${id} 在深浅底色下渲染完全相同，说明没有跟随页面底色`)
  }
})

test('表单类条目的 interactive 输出真实原生控件，且对畸形 props 不崩溃', async () => {
  const catalog = await loadCatalog({ projectDir: join(SKILL_DIR, 'no-such-project-catalog-native') })
  const nativeIds = [
    'comp-input', 'comp-textarea', 'comp-select', 'comp-checkbox', 'comp-radio',
    'comp-switch', 'comp-date', 'comp-upload', 'comp-form', 'comp-filter', 'comp-button',
  ]
  for (const id of nativeIds) {
    const entry = catalog.entries.get(id)
    assert.ok(entry, `缺少 ${id}`)
    assert.equal(typeof entry.interactive, 'function', `${id} 应提供 interactive`)
    const html = entry.interactive(entry.defaultProps || {}, {
      width: entry.size.w, height: entry.size.h, theme: 'light', elementId: 'el-test',
    })
    assert.match(html, /<(input|select|textarea|button)/, `${id} 应输出真实控件`)
    assert.doesNotThrow(() => {
      const out = entry.interactive({ items: [{}], options: [1, null], values: 'x' }, {
        width: 300, height: 200, theme: 'dark',
      })
      assert.equal(typeof out, 'string')
    }, `${id} 在畸形 props 时崩溃`)
  }

  assert.match(
    validateCatalogDef({ id: 'a', kind: 'component', name: 'n', render: () => '', interactive: 'x' }),
    /interactive/,
  )
})

test('地图数据集完整：三级下钻、区域路径有效、区域名可解析', async () => {
  const geo = await import(pathToFileURL(join(CATALOG_DIR, '_geo.js')).href)
  const { GEO_MAPS } = await import(pathToFileURL(join(CATALOG_DIR, '_geo-data.js')).href)

  assert.equal(GEO_MAPS.china.level, 'country')
  assert.ok(Object.keys(GEO_MAPS).length >= 34, `地图数量不足：${Object.keys(GEO_MAPS).length}`)

  for (const [key, map] of Object.entries(GEO_MAPS)) {
    assert.ok(map.label, `${key} 缺少 label`)
    assert.ok(map.width > 0 && map.height > 0, `${key} 的 viewBox 非法`)
    assert.ok(map.regions.length > 0, `${key} 没有区域`)
    for (const region of map.regions) {
      assert.ok(region.d.startsWith('M'), `${key}/${region.name} 的 path 不是合法起点`)
      assert.ok(region.d.endsWith('Z'), `${key}/${region.name} 的 path 未闭合`)
      assert.ok(Array.isArray(region.center) && region.center.length === 2, `${key}/${region.name} 缺少重心`)
      assert.ok(
        region.center.every((n) => Number.isFinite(n) && n >= 0 && n <= Math.max(map.width, map.height) * 1.5),
        `${key}/${region.name} 的重心坐标越界：${region.center}`,
      )
    }
  }

  // 区域名解析：带不带「省/市」都应命中
  for (const name of ['广东省', '广东', '北京市', '北京', '重庆市', '重庆']) {
    assert.ok(geo.mapForRegion(name), `无法解析区域名「${name}」`)
  }
  assert.equal(geo.mapForRegion('火星省'), null, '未知区域应返回 null')
  assert.ok(geo.childMapsOf('china').length >= 30, '中国地图应可下钻到省级')
})
