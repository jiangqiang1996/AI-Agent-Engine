# 目录（catalog）模块契约与扩展

图表与原型组件**不在编辑器里硬编码**，而是以一个个 `.js` 模块（目录条目）提供。
浏览器启动时经 `/api/catalog` 拉取元数据并动态 `import()` 各模块，用它构建调色板、渲染画布与生成属性面板；
静态导出时由 `lib/` 加载同一批模块并预渲染为静态 HTML/SVG。

## 目录位置与覆盖规则

| 层 | 位置 | 说明 |
|---|---|---|
| 内置层 | 编辑器模板 `assets/editor-template/catalog/*.js` | 随编辑器一起复制到 `<工作区>/.editor/catalog/` |
| 本期层 | `<工作区>/catalog/*.js` | 用户扩展；**同名 `id` 覆盖内置层** |

- 加载顺序：先内置层、后本期层，后加载者覆盖先加载者的同名 `id`。
- 工作区 `catalog/` 自带一个最小 `package.json`（`{"type":"module"}`）：无论用户项目本身是 ESM 还是 CommonJS，目录模块都按 ESM 解析。
- 只扫描目录下的 `*.js` 文件；以 `_` 或 `.` 开头的文件不是条目（如公共辅助 `_helpers.js`）。
- 禁止目录穿越：文件名必须匹配 `^[A-Za-z0-9._-]+\.js$`，服务端会再次校验目标位于目录内。
- 查看真实清单：`node scripts/spec.mjs catalog`（可按 `--date/--name` 附加本期覆盖条目），
  清单直接由模块生成，不维护手写表格。
- 生成新组件：`node scripts/spec.mjs component --id comp-my-panel --label 我的面板 --date YYYYMMDD --name <需求名>`，
  写入 `<工作区>/catalog/<id>.js`；脚手架自带主题适配、可编辑文字与语义控件骨架，
  编辑器组件库底部「＋ 新建自定义组件」走同一个脚手架。

## 什么时候必须自定义组件

先查目录，再决定；**不要用不相干的组件硬凑业务界面**，也不要只写一段文字规则代替可交互界面。

| 情况 | 做法 |
|---|---|
| 已有条目能表达该业务对象与交互 | 直接拖入，只改 `props` |
| 差异只是数据 / 文案 / 列数 | 改 `defaultProps` 或属性面板里的 JSON |
| 需要把多个条目拼成一个业务对象 | 用同一 `groupId` 组合，或做成一个自定义条目 |
| 需要整页骨架 / 菜单布局模板 | 优先用 `compose()` 组合现有条目（见「组合模板」），不重写一遍菜单 |
| 现有条目无法表达业务名词、状态或操作 | **必须按下面的规范自定义组件，并在原型里实际使用** |
| 只是配色 / 圆角等外观差异 | 优先用 `textStyles` / `config` / 页面底色，不新建条目 |

判断标准：需求里的**名词**（业务对象）和**动词**（可做的操作）是否都能在画布上找到对应物。
例如「审批流卡片」要有当前节点、审批人、通过 / 驳回按钮；目录里没有这样的组合时，就自定义一个，
而不是拿一张通用卡片加几行文字。

## 自定义组件规范

自定义组件是本期工作区的目录条目，和内置条目走完全相同的加载、渲染、检查与导出链路。

### 文件与命名

- 位置：`<工作区>/catalog/<id>.js`；一个文件可 `export default` 一个定义或一个定义数组。
- `id` 小写 kebab-case、全局唯一；业务组件用 `comp-` 前缀，整页骨架用 `screen-` 前缀。
- 文件名与 id 同源（`comp-approval-card.js` → `comp-approval-card`），便于查找。
- 以 `_` 或 `.` 开头的文件不是条目，可放本期公共辅助。

### 模块骨架

```js
// <工作区>/catalog/comp-approval-card.js
export default {
  id: 'comp-approval-card',
  kind: 'component',
  group: '本期自定义',
  name: '审批流卡片',
  size: { w: 360, h: 200 },
  defaultProps: {
    title: '采购申请 #2024-018',
    status: 'pending',
    approver: '王小明',
    actions: ['驳回', '通过'],
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'status', label: '状态', type: 'select', options: ['pending', 'approved', 'rejected'] },
    { key: 'approver', label: '审批人', type: 'text' },
    { key: 'actions', label: '操作按钮 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    // 返回 HTML 或 SVG 字符串；必须防御 null / 类型错误的 props
  },
}
```

### 渲染契约（硬性）

1. **纯函数**：`render(props, ctx)` 只根据入参返回字符串；不读文件、不发请求、不依赖全局状态。
2. **占满元素框**：最外层 `width:100%;height:100%;box-sizing:border-box`，内部自己滚动 / 裁切。
3. **防御式**：`props` 可能是 `{}`、数组项可能是 `null`、字段可能是错类型；全部先归一化再使用。
4. **转义一切用户文本**：HTML 里用 `esc()`；不要拼接未转义的 props。
5. **跟随底色**：用 `ctx.theme`（`light` / `dark`）选择前景 / 面板 / 边框色，深底页上不能出现白底黑字硬块。
6. **尺寸自适应**：按 `ctx.width` / `ctx.height` 布局，不假设固定像素；图表类必须按宽高计算坐标。
7. **可编辑文字**：需要就地改写的文字用 `field('<点路径>', value)` 包一层，键与 `propSchema` 对齐。
8. **可交互子部件**：菜单项、按钮、页签、分页、折叠头等用 `ctrl(kind, label, options)` 标记；
   带跳转的用 `page` / `link`，本地切换用 `act: 'toggle'`。每个 `data-ctrl` 必须有 `data-label`。
9. **不写外部资源**：图片由元素 `src`（`assets/`）承载；组件内不得引 CDN、字体或远程图片。
10. **组合优先**：复杂组件（整页骨架、菜单布局、列表页等）由基础条目组合而成，声明 `parts` 并用 `compose()` 复用它们的 `render`，不重画一套看起来像的 UI；只有基础条目本身才直接绘制。
11. **不输出脚本 / 样式标签 / 外部资源**：`render()` 结果里不能有 `<script>`、`<style>`、内联事件处理器或外链资源（`checkRender` 报 `unsafe-render`）；样式写在元素的 `style` 上，图片由元素 `src`（`assets/`）承载。

### propSchema 与 defaultProps

- `propSchema` 的每个 `key`（含点路径）都必须能在 `defaultProps` 里取到值，否则属性面板一上手就是空的。
- 类型只用 `text / number / color / select / boolean / json / list / object / tree / page`；`select` 必须给 `options`。
- 业务枚举放 `select`；固定形状的列表 / 对象 / 树用 `list / object / tree` 生成表单，`json` 只做自由结构兜底，并在 `defaultProps` 里给一份可直接渲染的样例。
- 属性名用业务语言（`approver` 而不是 `text2`），面板就是需求的一部分。

### interactive（可选）

需要「导出原型工程」时输出真实原生控件（输入框、下拉、按钮）的条目，再提供：

```js
interactive(props, ctx) {
  return '<input …>'
}
```

- 画布与 `spec.html` 始终用 `render()`；只有 `prototype-html` 工程优先用 `interactive()`。
- 原生控件同样要转义、跟随主题、防御畸形 props。

### 组合模板（compose）

「菜单布局」「页面骨架」这类模板应当由现有条目组合而成，而不是把菜单再实现一遍：

```js
import { compose } from './_helpers.js'
import sidenav from './sidenav.js'
import topbar from './topbar.js'

const clone = (def) => JSON.parse(JSON.stringify(def.defaultProps || {}))

export default {
  id: 'screen-menu-sidebar',
  kind: 'component',
  group: '页面模板',
  name: '侧边菜单布局',
  size: { w: 1440, h: 900 },
  defaultProps: { topbar: clone(topbar), sidenav: clone(sidenav) },
  propSchema: [
    { key: 'topbar.title', label: '系统名', type: 'text' },
    { key: 'topbar.items', label: '顶部菜单 JSON', type: 'json' },
    { key: 'sidenav.items', label: '侧边菜单 JSON', type: 'json' },
  ],
  render(props, ctx) {
    return '<div style="width:100%;height:100%;display:flex;flex-direction:column">' +
      compose(topbar, props.topbar, ctx, 'topbar') +
      compose(sidenav, props.sidenav, ctx, 'sidenav') +
      '</div>'
  },
}
```

- `compose(def, props, ctx, prefix)` 调用子条目的 `render()`，再把它的 `data-prop` 路径改写成 `<prefix>.<原路径>`。
- 模板的 `defaultProps[prefix]` 保存子条目的默认 props：就地改字写回模板自己的 props，下次渲染又传回子条目。
- 组合出的菜单 / 页签 / 折叠控件照常进入导出运行时的接线流程，不需要额外处理。
- 同一个子条目在模板里出现两次时，用不同的 `prefix`：`compose()` 会给 `data-prop` 与 `data-toggle-group` / `data-panel` / `data-ctrl-panel` / `data-close-panel` 加命名空间；其它自定义 DOM id 仍需自己保证唯一。
- `parts` 指向的 id 必须存在且不能成环：加载阶段会报错，避免 `compose()` 缺块或无限递归。
- `propSchema` 用带前缀的点路径（如 `sidenav.items`），并在 `defaultProps` 里有对应值。

### 质量清单

- [ ] `npm run check` 通过：可渲染、非空、不越界、无悬空跳转。
- [ ] 深浅两种底色都试过；页面底色切换后没有不可读的文字。
- [ ] `props` 传 `{}` / `null` / 错误类型时不崩溃。
- [ ] 所有文字转义、所有可点处有 `data-ctrl` 与 `data-label`。
- [ ] `propSchema` 与 `defaultProps` 一一对应，面板改动能实时重绘。
- [ ] 已在原型里实际使用（不是只生成文件），导出页与原型工程都能看到。

### 生成与验证

```bash
node scripts/spec.mjs component --id comp-approval-card --label 审批流卡片 --date 20251128 --name system-mgmt-v1
cd ae/spec/20251128/system-mgmt-v1/.editor && npm run check
```

生成后组件库会自动刷新，即可在「本期自定义」分组拖入；同名 id 会覆盖内置条目，
适合在保留业务语义的前提下替换内置外观。

## 模块契约

一个文件 `export default` 一个定义，或 `export default [定义, 定义]` 导出多个（同文件内同 id 后者覆盖前者；同一层不同文件重复 id 会记为错误）：

```js
export default {
  id: 'chart-line',          // 全局唯一；元素以 catalogId 引用
  kind: 'chart',             // 'chart' | 'component'
  group: '图表',             // 调色板分组
  name: '折线图',            // 调色板显示名
  size: { w: 440, h: 260 },  // 拖入画布时的默认尺寸
  defaultProps: { /* 默认数据与样式 */ },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'data', label: '数据 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    // props: 元素当前属性；ctx: { width, height, theme, bg }
    // 返回 HTML 或 SVG 字符串
    return '<svg …></svg>'
  },
}
```

### 字段说明

- `id`：唯一标识。画布元素通过 `catalogId` 引用（不再写冗余的 `type`）。
- `kind`：`chart` 或 `component`，仅用于分组与默认尺寸。
- `size`：拖入画布时的初始宽高（之后由用户拖拽/缩放决定）。
- `defaultProps`：元素初始属性，会被深拷贝到 `element.props`。
- `propSchema`：属性面板 schema，见下。
- `render(props, ctx)`：纯函数，返回字符串。**不得发起网络请求**（导出物必须离线可用）。
- `interactive(props, ctx)`：可选。导出「多页面 HTML 原型工程」时优先用它渲染，用来把视觉 mock 换成真实原生控件
  （`input` / `select` / `textarea` / `button` 等）。不提供时沿用 `render()`；画布与 `spec.html` 只用 `render()`。
  - `ctx.width` / `ctx.height`：元素当前尺寸（px），图表据此布局。
  - `ctx.theme`：所在页面底色主题，`'light'` 或 `'dark'`。
  - `ctx.bg`：页面实际底色（CSS 颜色或渐变），需要更细的配色时可探测。
  - `ctx.elementId`：当前元素 id，用于生成页面内唯一的控件名（单选组 / 表单）；画布与导出传入同一个值。
  - 不支持 `ctx.resolveSrc`：图片一律由元素自身的 `src`（`assets/ 目录`）承载并在导出时内联。
- `itemLayout`：可选，`row`（默认）或 `column`。声明条目内 `items` 的排列方向，
  编辑器「按 items 自动生成热区」据此横排或竖排（菜单、列表、时间线用 `column`）。

### propSchema 字段类型

| type | 控件 | 说明 |
|---|---|---|
| `text` | 单行输入 | 文本 |
| `number` | 数字输入 | 数值 |
| `color` | 颜色选择 | 颜色值（如 `#3b6ef5`） |
| `select` | 下拉 | 需给出 `options: []` |
| `boolean` | 复选框 | 布尔 |
| `json` | 多行文本 | 自由结构兜底；能用下面三种结构化类型时不要用它 |
| `list` | 逐行列表 | `item` 描述每项：标量（如 `{ type: 'text' }`）或 `{ type: 'object', fields: [...] }`；可带 `addLabel` |
| `object` | 分组表单 | `fields: [...]`，字段 `key` 相对当前对象 |
| `tree` | 可增删子级的树 | `nodeFields: [...]` 描述每个节点；子级键默认 `children` |
| `page` | 页面下拉 | 目标是原型页 id；选项来自当前规格的页面清单，空值表示不跳转 |

结构化字段直接编辑 `defaultProps` 里的真实数据，面板逐项生成输入控件（可增删、上下移），
不再让用户手写一大段 JSON。菜单、页签、表格列、步骤、锚点这类固定形状的数据都应使用结构化类型：

```js
{
  key: 'items',
  label: '菜单项',
  type: 'list',
  addLabel: '＋ 添加菜单项',
  item: {
    type: 'object',
    fields: [
      { key: 'label', label: '名称', type: 'text' },
      { key: 'page', label: '目标页面', type: 'page' },
      { key: 'active', label: '选中', type: 'boolean' },
    ],
  },
}
// 树形菜单：{ key: 'menus', type: 'tree', nodeFields: [{ key: 'label', ... }] }
```

`key` 支持点路径（如 `config.showGrid`、`items.0.title`），属性面板按路径读写。
`group` 可选，用来把字段归到属性面板的分组标题下（如「数据」「样式」）。
在 HTML 组件里，用 `data-prop="<key>"` 标记可编辑文本，编辑器会把它变成 contenteditable；静态页里只是普通文本。

## 内置辅助

`assets/editor-template/catalog/_helpers.js` 是预制条目的公共工具箱（`esc/fmt/box/field/ctrl/chartFrame/yGrid/legend/scale/niceMax/arcSector/svgRoot` 等），
被同目录模块 `import { … } from './_helpers.js'`。它本身不是条目。

> 本期模块可选：把 `<工作区>/.editor/catalog/_helpers.js` 复制一份到 `<工作区>/catalog/` 后即可复用；或写自包含模块（不 import 任何东西）。

### 控件标记（菜单 / 按钮）

组件里的可交互子部件用 `ctrl(kind, label, options)` 生成属性，拼到自己的标签上：

```js
import { ctrl } from './_helpers.js'

// 普通按钮：有 page 就显式跳转，否则由构建期按页面名 / 通用动作接线
'<span ' + ctrl('button', '新增', { act: 'nav', page: 'page-user-add' }) + ' style="cursor:pointer">新增</span>'

// 页签：本地互斥切换，不需要目标页
'<div ' + ctrl('tab', '基本信息', { act: 'toggle', toggle: 'group', group: 'tabs', active: true }) + '>基本信息</div>'

// 折叠头：点击展开 / 收起 data-ctrl-panel 标记的面板
'<div ' + ctrl('accordion', '更多设置', { act: 'toggle', toggle: 'open', panel: 'more', open: true }) + '>更多设置</div>'
'<div data-ctrl-panel="more">…</div>'
```

- 每个 `data-ctrl` 必须带 `data-label`；可点击（`cursor:pointer`）的元素必须声明 `data-ctrl`。
- 没有声明、却带内联手型 / `button` 标签 / `role="button"` 的节点会被构建期自动纳入兜底（`data-ctrl="auto"`），
  点击时至少给出提示，检查里列为待接线提醒；正式组件仍应显式 `ctrl()` 并配目标。
- `act: 'nav'` 的控件在构建期按「显式 > 元素 link > 同名热区 > 页面名 > 通用动作」接线，
  仍未命中的会在 `npm run check` 里列为交互提醒。
- `act: 'toggle'` 的控件由导出运行时处理互斥、展开、下拉、分页与步进，无需目标页。
- 控件契约与运行时行为见 `references/spec-model.md` 的「组件内控件（data-ctrl）」。

## 新增一个图表/组件（最小示例）

在 `<工作区>/catalog/` 新建 `my-badge.js`（把 `_helpers.js` 一并复制到 `catalog/` 即可复用 `esc`）：

```js
import { esc } from './_helpers.js'

export default {
  id: 'comp-my-badge',
  kind: 'component',
  group: '我的组件',
  name: '我的徽章',
  size: { w: 90, h: 28 },
  defaultProps: { text: '自定义', bg: '#e8f0ff' },
  propSchema: [
    { key: 'text', label: '文本', type: 'text' },
    { key: 'bg', label: '背景', type: 'color' },
  ],
  render(props) {
    const p = props && typeof props === 'object' ? props : {}
    return '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:14px;font-size:12px;background:' + esc(p.bg || '#e8f0ff') + '">' + esc(p.text || '') + '</div>'
  },
}
```

保存后**刷新编辑器**即可在调色板的「我的组件」分组看到并拖入画布。

## 加载与校验

- `GET /api/catalog`：返回内置层与本期层合并后的条目元数据（`id/kind/group/name/size/defaultProps/propSchema/layer/file/moduleUrl`）与错误列表。
- `GET /catalog/<layer>/<file>`：返回模块源码，供浏览器 `import()`（`layer` 为 `builtin` 或 `project`）。
- 非法模块（无法导入、缺 `id`/`name`/`render`、`kind` 不合法等）会被跳过并记入 `errors`，不影响其余条目。

## 与静态导出的关系

`lib/build.mjs` 解析内置 + 本期目录，对规格中用到的 `catalogId` 调用其 `render` **在构建期**预渲染，
把结果内联进 `dist/spec.html`。导出物不包含任何目录脚本、不发起外部请求，可直接离线打开。
`prototype` 命令导出开发工程时同理，只是对提供 `interactive()` 的条目改用真实控件渲染。

编辑项目里，画布直接渲染 `render()` 返回的真实 HTML / SVG；返回 HTML 的条目同样是真实 DOM，
其 `data-prop` 文字可双击就地编辑。静态导出按同一份 `render()` 结果预渲染，二者一致。

组件可以在渲染结果里声明站内跳转：`data-goto="<页面 id>"` 表示点击直达该页，
`data-link="page:<id>"` / `"back"` / `"close"` 表示显式交互。导出运行时优先采用这些语义，
叠在上面的热区坐标只作兜底。
