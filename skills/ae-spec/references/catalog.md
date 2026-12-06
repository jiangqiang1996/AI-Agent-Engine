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
- 只扫描目录下的 `*.js` 文件；以 `_` 或 `.` 开头的文件不是条目（如公共辅助 `_helpers.js`）。
- 禁止目录穿越：文件名必须匹配 `^[A-Za-z0-9._-]+\.js$`，服务端会再次校验目标位于目录内。
- 查看真实清单：`node scripts/spec.mjs catalog`（可按 `--date/--name` 附加本期覆盖条目），
  清单直接由模块生成，不维护手写表格。
- 生成新组件：`node scripts/spec.mjs component --id comp-my-panel --label 我的面板 --date YYYYMMDD --name <需求名>`，
  写入 `<工作区>/catalog/<id>.js`；编辑器组件库底部「＋ 新建自定义组件」走同一个脚手架。

## 模块契约

一个文件 `export default` 一个定义，或 `export default [定义, 定义]` 导出多个：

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
  - `ctx.width` / `ctx.height`：元素当前尺寸（px），图表据此布局。
  - `ctx.theme`：所在页面底色主题，`'light'` 或 `'dark'`。
  - `ctx.bg`：页面实际底色（CSS 颜色或渐变），需要更细的配色时可探测。
  - 不支持 `ctx.resolveSrc`：图片一律由元素自身的 `src`（`assets/ 目录`）承载并在导出时内联。

### propSchema 字段类型

| type | 控件 | 说明 |
|---|---|---|
| `text` | 单行输入 | 文本 |
| `number` | 数字输入 | 数值 |
| `color` | 颜色选择 | 颜色值（如 `#3b6ef5`） |
| `select` | 下拉 | 需给出 `options: []` |
| `boolean` | 复选框 | 布尔 |
| `json` | 多行文本 | 数组/对象，如 `data`、`config.colors` |

`key` 支持点路径（如 `config.showGrid`、`items.0.title`），属性面板按路径读写。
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

在 `<工作区>/catalog/` 新建 `my-badge.js`：

```js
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
    return '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:14px;font-size:12px;background:' + (props.bg || '#e8f0ff') + '">' + String(props.text || '') + '</div>'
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

编辑项目里，画布直接渲染 `render()` 返回的真实 HTML / SVG；返回 HTML 的条目同样是真实 DOM，
其 `data-prop` 文字可双击就地编辑。静态导出按同一份 `render()` 结果预渲染，二者一致。

组件可以在渲染结果里声明站内跳转：`data-goto="<页面 id>"` 表示点击直达该页，
`data-link="page:<id>"` / `"back"` / `"close"` 表示显式交互。导出运行时优先采用这些语义，
叠在上面的热区坐标只作兜底。
