/**
 * Markdown 与 Mermaid 离线渲染的契约测试
 *
 * 覆盖编辑器预览与静态导出共用的同一份实现：
 * - Mermaid 四种图（flowchart / sequenceDiagram / stateDiagram / pie）及不支持类型的降级
 * - 图内文字转义（不执行文档里的 HTML / 脚本）
 * - Markdown 块级语法、行内语法、表格、链接 / 图片安全、图片收集与替换
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  collectMarkdownImages,
  mapMarkdownImages,
  renderInline,
  renderMarkdown,
  renderMermaid,
} from '../assets/editor-template/src/markdown.js'

/* ----------------------------- Mermaid ----------------------------- */

test('Mermaid flowchart：方向、节点形状与节点文字', () => {
  const vertical = renderMermaid('flowchart TD\n  A[开始] --> B(处理)\n  B --> C{判断}\n  C --> D((结束))')
  assert.equal(vertical.ok, true)
  assert.equal(vertical.type, 'flowchart')
  assert.match(vertical.svg, /^<svg class="mermaid-svg" viewBox="0 0 \d+ \d+"/)
  assert.match(vertical.svg, /<rect [^>]*rx="8"/, '矩形节点')
  assert.match(vertical.svg, /<rect [^>]*rx="19"/, '圆角节点按半高圆角')
  assert.match(vertical.svg, /<polygon /, '菱形节点')
  assert.match(vertical.svg, /<ellipse /, '圆形节点')
  for (const label of ['开始', '处理', '判断', '结束']) assert.ok(vertical.svg.includes(label), `缺少节点文字 ${label}`)

  const sizeOf = (svg) => {
    const match = /viewBox="0 0 (\d+) (\d+)"/.exec(svg)
    return { w: Number(match[1]), h: Number(match[2]) }
  }
  const verticalSize = sizeOf(vertical.svg)
  const horizontalSize = sizeOf(renderMermaid('flowchart LR\n  A --> B').svg)
  assert.ok(verticalSize.h > verticalSize.w, `TD 应纵向排布：${JSON.stringify(verticalSize)}`)
  assert.ok(horizontalSize.w > horizontalSize.h, `LR 应横向排布：${JSON.stringify(horizontalSize)}`)
})

test('Mermaid flowchart：带文字的箭头（|文字| / -- 文字 --> / 虚线）', () => {
  const result = renderMermaid('flowchart TD\n  A -->|失败| B\n  B -- 成功 --> C\n  C -.-> D')
  assert.equal(result.ok, true)
  assert.ok(result.svg.includes('失败'))
  assert.ok(result.svg.includes('成功'))
  assert.equal((result.svg.match(/<line /g) || []).length, 3, '三条边')
})

test('Mermaid flowchart：graph 关键字、别名节点、忽略 subgraph / classDef / style / click', () => {
  const result = renderMermaid([
    'graph TD',
    '  subgraph one',
    '  A[第一] --> B',
    '  end',
    '  classDef hot fill:#f00',
    '  class A hot',
    '  style B fill:#0f0',
    '  click A "https://example.com"',
    '  %% 注释行',
    '  A --> C',
  ].join('\n'))
  assert.equal(result.ok, true)
  assert.equal((result.svg.match(/<text /g) || []).length, 3, 'A / B / C 三个节点各一次')
  assert.ok(!result.svg.includes('classDef'))
  assert.ok(!result.svg.includes('注释行'))
})

test('Mermaid flowchart：重复定义以最后一次标签为准，自环与畸形行不崩溃', () => {
  const renamed = renderMermaid('flowchart TD\n  A[第一] --> B\n  A[第二] --> C')
  assert.ok(renamed.svg.includes('第二'))
  assert.ok(!renamed.svg.includes('第一'))

  assert.doesNotThrow(() => renderMermaid('flowchart TD\n  ???\n  A -->\n  --> B'))
  const selfLoop = renderMermaid('flowchart TD\n  A --> A')
  assert.equal(selfLoop.ok, true)

  const empty = renderMermaid('flowchart TD')
  assert.equal(empty.ok, false)
  assert.match(empty.reason, /没有可渲染的内容/)
})

test('Mermaid 时序图：participant / actor 别名、实线与虚线消息、注释', () => {
  const result = renderMermaid('sequenceDiagram\n  participant U as 用户\n  actor S as 系统\n  U->>S: 提交\n  S-->>U: 返回\n  Note over U,S: 说明')
  assert.equal(result.ok, true)
  assert.equal(result.type, 'sequenceDiagram')
  for (const text of ['用户', '系统', '提交', '返回', '说明']) assert.ok(result.svg.includes(text), `缺少 ${text}`)
  assert.ok(result.svg.includes('stroke-dasharray="5 4"'), '虚线消息')
  assert.ok(result.svg.includes('stroke-dasharray="4 4"'), '生命线')
  assert.equal(renderMermaid('sequenceDiagram').ok, false)
})

test('Mermaid 状态图：起始 / 结束圆点与转移文字', () => {
  const result = renderMermaid('stateDiagram-v2\n  [*] --> 待处理\n  待处理 --> 完成: 提交\n  完成 --> [*]')
  assert.equal(result.ok, true)
  assert.equal(result.type, 'stateDiagram')
  assert.ok(result.svg.includes('待处理'))
  assert.ok(result.svg.includes('提交'))
  assert.equal((result.svg.match(/<ellipse /g) || []).length, 2, '起始与结束各一个圆点')
  assert.equal(renderMermaid('stateDiagram-v2').ok, false)
})

test('Mermaid 饼图：标题、百分比图例、单片整圆与空数据', () => {
  const result = renderMermaid('pie title 流量\n  "问答" : 30\n  "文章" : 70')
  assert.equal(result.ok, true)
  assert.equal(result.type, 'pie')
  assert.ok(result.svg.includes('流量'))
  assert.ok(result.svg.includes('问答 30.0%'))
  assert.ok(result.svg.includes('文章 70.0%'))

  const one = renderMermaid('pie\n  "全部" : 5')
  assert.match(one.svg, /<circle /, '单片应画整圆而不是弧')

  assert.equal(renderMermaid('pie title 空').ok, false)
  assert.equal(renderMermaid('pie\n  "A" : 0').ok, false)
})

test('Mermaid：不支持的图类型明确说明，并在 Markdown 中保留源码', () => {
  const result = renderMermaid('gantt\n  title 排期')
  assert.equal(result.ok, false)
  assert.equal(result.type, 'gantt')
  assert.match(result.reason, /暂不支持离线渲染/)

  const html = renderMarkdown('```mermaid\ngantt\n  title 排期\n```')
  assert.ok(html.includes('md-mermaid-fallback'))
  assert.ok(html.includes('data-lang="mermaid"'))
  assert.ok(html.includes('gantt'))
  assert.ok(html.includes('暂不支持离线渲染'))
})

test('Mermaid 图内文字一律转义，不执行文档里的 HTML / 脚本', () => {
  const flowchart = renderMermaid('flowchart TD\n  A["<script>alert(1)</script><img src=x onerror=1>"] --> B[<b>x</b>]')
  assert.equal(flowchart.ok, true)
  assert.ok(!flowchart.svg.includes('<script>'))
  assert.ok(!flowchart.svg.includes('<img'))
  assert.ok(flowchart.svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))

  const sequence = renderMermaid('sequenceDiagram\n  A->>B: <img src=x onerror=1>')
  assert.ok(!sequence.svg.includes('<img'))
  assert.ok(sequence.svg.includes('&lt;img'))

  const pie = renderMermaid('pie\n  "<b>A</b>" : 1')
  assert.ok(!pie.svg.includes('<b>'))
  assert.ok(pie.svg.includes('&lt;b&gt;A&lt;/b&gt;'))
})

test('Mermaid：marker id 唯一、稳定、同页多图不重复', () => {
  const idOf = (svg) => /id="(mmd-arrow-[a-z0-9]+)"/.exec(svg)[1]
  const first = idOf(renderMermaid('sequenceDiagram\n  A->>B: x').svg)
  const again = idOf(renderMermaid('sequenceDiagram\n  A->>B: x').svg)
  assert.equal(first, again, '同一张图重复渲染必须得到同一个 id（构建可复现）')
  const second = idOf(renderMermaid('sequenceDiagram\n  A->>B: y').svg)
  assert.notEqual(first, second, '不同图不能共用 marker id')

  const html = renderMarkdown('```mermaid\nsequenceDiagram\n  A->>B: x\n```\n\n```mermaid\nsequenceDiagram\n  A->>B: y\n```')
  const ids = [...html.matchAll(/id="(mmd-arrow-[a-z0-9]+)"/g)].map((match) => match[1])
  assert.equal(ids.length, 2)
  assert.equal(new Set(ids).size, 2, '同页 marker id 不能重复')
})

test('Mermaid 围栏：成功时输出 figure 与 data-diagram，失败时降级', () => {
  const ok = renderMarkdown('```mermaid\nflowchart TD\n  A --> B\n```')
  assert.ok(ok.includes('<figure class="md-mermaid" data-diagram="flowchart">'))
  assert.ok(ok.includes('</figure>'))
})

/* ----------------------------- Markdown ----------------------------- */

test('Markdown：1–6 级标题、分隔线；# 后没有空格不算标题', () => {
  const html = renderMarkdown('# h1\n## h2\n### h3\n#### h4\n##### h5\n###### h6\n#nospace\n\n---\n\n***\n\n___')
  for (let level = 1; level <= 6; level += 1) {
    assert.ok(html.includes(`<h${level}>h${level}</h${level}>`), `缺少 ${level} 级标题`)
  }
  assert.ok(html.includes('<p>#nospace</p>'))
  assert.equal((html.match(/<hr>/g) || []).length, 3)
})

test('Markdown：嵌套无序列表、有序列表与列表类型切换', () => {
  const html = renderMarkdown('- a\n  - b\n  - c\n1. d\n2. e')
  assert.ok(html.includes('<ul><li>a<ul><li>b</li><li>c</li></ul></li></ul>'))
  assert.ok(html.includes('<ol><li>d</li><li>e</li></ol>'))
})

test('Markdown：引用可嵌套，内部继续按 Markdown 渲染', () => {
  const html = renderMarkdown('> # 标题\n> - x\n>\n> > 内层')
  assert.ok(html.includes('<blockquote><h1>标题</h1>'))
  assert.ok(html.includes('<ul><li>x</li></ul>'))
  assert.ok(html.includes('<blockquote><p>内层</p></blockquote>'))
})

test('Markdown：围栏代码块支持语言标记、~~~ 与未闭合到文件末尾', () => {
  const html = renderMarkdown('```js\nconst a = 1 < 2\n```\n\n~~~\nx\n~~~\n\n```\nunclosed')
  assert.ok(html.includes('<pre class="md-code" data-lang="js"><code>const a = 1 &lt; 2</code></pre>'))
  assert.ok(html.includes('<pre class="md-code"><code>x</code></pre>'))
  assert.ok(html.includes('<pre class="md-code"><code>unclosed</code></pre>'))
})

test('Markdown：表格对齐、转义竖线与缺列补空', () => {
  const html = renderMarkdown('| 左 | 中 | 右 |\n|:---|:---:|---:|\n| 1 \\| 2 | 3 |')
  assert.ok(html.includes('<th style="text-align:left">左</th>'))
  assert.ok(html.includes('<th style="text-align:center">中</th>'))
  assert.ok(html.includes('<th style="text-align:right">右</th>'))
  assert.ok(html.includes('<td style="text-align:left">1 | 2</td>'), '转义竖线应留在单元格内')
  assert.ok(html.includes('<td style="text-align:center">3</td>'))
  assert.ok(html.includes('<td style="text-align:right"></td>'), '缺列补空单元格')

  const noTrailingPipe = renderMarkdown('a | b\n--- | ---\n1 | 2')
  assert.ok(noTrailingPipe.includes('<th>a</th>'))
  assert.ok(noTrailingPipe.includes('<td>2</td>'))
})

test('Markdown：链接只放行 http(s) / mailto / #，危险协议只留文字', () => {
  const html = renderMarkdown('[ok](https://a.com/x_(y)) [mail](mailto:a@b.c) [anchor](#sec) [bad](javascript:alert(1)) [file](file:///etc/passwd)')
  assert.ok(html.includes('<a href="https://a.com/x_(y)" rel="noreferrer">ok</a>'), 'URL 内的平衡括号应保留')
  assert.ok(html.includes('<a href="mailto:a@b.c" rel="noreferrer">mail</a>'))
  assert.ok(html.includes('<a href="#sec" rel="noreferrer">anchor</a>'))
  assert.ok(!html.includes('javascript:'))
  assert.ok(!html.includes('file:///'))
  assert.ok(html.includes('bad'))
  assert.ok(html.includes('file'))
})

test('Markdown：图片只放行 data:image 与工作区 assets/ 相对路径', () => {
  const html = renderMarkdown('![rel](assets/a.png) ![dot](./b.png) ![data](data:image/png;base64,AA) ![http](https://x/y.png) ![abs](C:/x.png) ![up](../x.png) ![root](/etc/passwd)')
  assert.ok(html.includes('src="assets/a.png"'))
  assert.ok(!html.includes('src="./b.png"'), '工作区 assets/ 之外的文件不渲染')
  assert.ok(html.includes('src="data:image/png;base64,AA"'))
  assert.ok(!html.includes('https://x/y.png'), '外链图片会让导出物依赖网络，不渲染')
  assert.ok(!html.includes('C:/x.png'))
  assert.ok(!html.includes('../x.png'))
  assert.ok(!html.includes('/etc/passwd'))
  for (const label of ['dot', 'http', 'abs', 'up', 'root']) assert.ok(html.includes(label), `被拒绝的图片保留说明文字 ${label}`)
})

test('Markdown：代码块与行内代码里的图片语法不参与收集 / 替换', () => {
  const markdown = [
    '```',
    '![code](assets/code.png)',
    '```',
    '',
    '`![inline](assets/inline.png)`',
    '',
    '![real](assets/real.png)',
  ].join('\n')
  assert.deepEqual(collectMarkdownImages(markdown), ['assets/real.png'])
  const mapped = mapMarkdownImages(markdown, (src) => `data:image/png;base64,${src}`)
  assert.ok(mapped.includes('![code](assets/code.png)'), '代码块原样保留')
  assert.ok(mapped.includes('`![inline](assets/inline.png)`'), '行内代码原样保留')
  assert.ok(mapped.includes('![real](data:image/png;base64,assets/real.png)'))
})
test('Markdown：中文 / 空格 / 括号的图片路径在渲染、收集与替换三处一致', () => {
  const markdown = '![图](assets/界面 截图(1).png)'
  assert.ok(renderMarkdown(markdown).includes('src="assets/界面 截图(1).png"'))
  assert.deepEqual(collectMarkdownImages(markdown), ['assets/界面 截图(1).png'])
  assert.equal(mapMarkdownImages(markdown, () => 'data:image/png;base64,AA'), '![图](data:image/png;base64,AA)')
})

test('Markdown：resolveImage 可替换图片地址（导出内联同一入口）', () => {
  const html = renderMarkdown('![i](assets/x.png)', {
    resolveImage: (src) => `data:image/png;base64,${src}`,
  })
  assert.ok(html.includes('src="data:image/png;base64,assets/x.png"'))
  // 返回空串 = 不渲染该图片，退化为说明文字（不会留下会发请求的 src）
  const blocked = renderMarkdown('![远端](https://example.com/x.png)', { resolveImage: () => '' })
  assert.equal(blocked, '<p>远端</p>')
})

test('Markdown：行内粗体 / 斜体 / 删除线 / 代码，且代码内容不被二次解析', () => {
  assert.equal(
    renderInline('**粗** __粗2__ ~~删~~ *斜* _斜2_ `a<b`'),
    '<strong>粗</strong> <strong>粗2</strong> <del>删</del> <em>斜</em> <em>斜2</em> <code>a&lt;b</code>',
  )
  assert.equal(renderInline('foo_bar_baz 和 _yes_ 和 (__x__)'), 'foo_bar_baz 和 <em>yes</em> 和 (<strong>x</strong>)')
  assert.equal(renderInline('**`code`**'), '<strong><code>code</code></strong>')
})

test('Markdown：原始 HTML 一律转义，不进入 DOM', () => {
  const html = renderMarkdown('<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>')
  assert.ok(!html.includes('<img src=x'))
  assert.ok(!html.includes('<script>'))
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
})

test('Markdown：段落会被标题 / 列表 / 引用 / 围栏 / 表格打断', () => {
  const html = renderMarkdown('text\n# h\nmore\n- item\nend\n> quote\n```\ncode\n```\n| a |\n|---|\n| 1 |')
  assert.ok(html.includes('<p>text</p>'))
  assert.ok(html.includes('<h1>h</h1>'))
  assert.ok(html.includes('<p>more</p>'))
  assert.ok(html.includes('<ul><li>item</li></ul>'))
  assert.ok(html.includes('<p>end</p>'))
  assert.ok(html.includes('<blockquote><p>quote</p></blockquote>'))
  assert.ok(html.includes('<pre class="md-code"><code>code</code></pre>'))
  assert.ok(html.includes('<div class="md-table">'))
})

test('Markdown：CRLF 与 CR 行尾统一按 LF 处理', () => {
  const html = renderMarkdown('# 标题\r\n\r\n- a\r- b')
  assert.ok(html.includes('<h1>标题</h1>'))
  assert.ok(html.includes('<ul><li>a</li><li>b</li></ul>'))
})

test('Markdown：图片地址可收集（去重、跳过 data URL）并按 mapper 替换（保留 alt / title）', () => {
  const markdown = '![a](x.png) ![b](x.png) ![c](data:image/png;base64,AA) ![d](y.png "标题")'
  assert.deepEqual(collectMarkdownImages(markdown), ['x.png', 'y.png'])
  const mapped = mapMarkdownImages(markdown, (src) => (src.startsWith('data:') ? src : `assets/${src}`))
  assert.equal(mapped, '![a](assets/x.png) ![b](assets/x.png) ![c](data:image/png;base64,AA) ![d](assets/y.png "标题")')
})
