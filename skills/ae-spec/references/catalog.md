# 目录（catalog）模块契约与扩展

图表与原型组件**不在编辑器里硬编码**，而是以一个个 `.js` 模块（目录条目）提供。
编辑项目启动时经本地 `/api/catalog` 拉取元数据并动态 `import()` 各模块，用它构建调色板、
渲染画布与生成属性面板；静态导出时由构建脚本加载同一批模块并预渲染为静态 HTML/SVG。

## 目录位置与覆盖规则

| 层 | 位置 | 说明 |
|---|---|---|
| 内置层 | 本技能 `assets/catalog/*.js` | 随技能分发，含全部预制组件与图表 |
| 项目层 | `<工作区>/catalog/*.js` | 用户扩展；**同名 `id` 覆盖内置层** |

- 加载顺序：先内置层、后项目层，后加载者覆盖先加载者的同名 `id`。
- 只扫描目录下的 `*.js` 文件；以 `_` 或 `.` 开头的文件不是条目（如公共辅助 `_helpers.js`）。
- 禁止目录穿越：文件名必须匹配 `^[A-Za-z0-9._-]+\.js$`，服务端会再次校验目标位于目录内。
- 生成新组件：`node scripts/add-component.mjs --id comp-my-panel --label 我的面板 --date YYYYMMDD --name <需求名>`，
  写入 `<工作区>/catalog/<id>.js`；编辑器组件库底部「＋ 新建自定义组件」走同一个脚手架。

## 模块契约

一个文件 `export default` 一个定义，或 `export default [定义, 定义]` 导出多个：

```js
export default {
  id: 'chart-line',          // 全局唯一；元素以 catalog:<id> 引用
  kind: 'chart',             // 'chart' | 'component'
  group: '图表',             // 调色板分组
  name: '折线图',            // 调色板显示名
  icon: '<svg>…</svg>',      // 可选，调色板图标
  size: { w: 440, h: 260 },  // 拖入画布时的默认尺寸
  defaultProps: { /* 默认数据与样式 */ },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'data', label: '数据 JSON', type: 'json', group: '数据' },
  ],
  render(props, ctx) {
    // props: 元素当前属性；ctx: { width, height, mode, resolveSrc }
    // 返回 HTML 或 SVG 字符串
    return '<svg …></svg>'
  },
}
```

### 字段说明

- `id`：唯一标识。画布元素通过 `catalogId` 与 `type: "catalog:<id>"` 引用。
- `kind`：`chart` 或 `component`，仅用于分组与默认尺寸。
- `size`：拖入画布时的初始宽高（之后由用户拖拽/缩放决定）。
- `defaultProps`：元素初始属性，会被深拷贝到 `element.props`。
- `propSchema`：属性面板 schema，见下。
- `render(props, ctx)`：纯函数，返回字符串。**不得发起网络请求**（导出物必须离线可用）。
  - `ctx.width` / `ctx.height`：元素当前尺寸（px），图表据此布局。
  - `ctx.theme`：所在页面底色主题，`'light'` 或 `'dark'`。
  - `ctx.resolveSrc(src)`：把项目根相对图片路径解析为可访问 URL（编辑器）或 data URL（导出）。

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

`assets/catalog/_helpers.js` 是预制条目的公共工具箱（`esc/fmt/box/field/chartFrame/yGrid/legend/scale/niceMax/arcSector/svgRoot` 等），
被同目录模块 `import { … } from './_helpers.js'`。它本身不是条目。

> 项目层模块可选：从**同目录**复制一份 `_helpers.js` 后即可复用；或写自包含模块（不 import 任何东西）。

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

保存后**刷新编辑器**（或重启编辑服务）即可在调色板的「我的组件」分组看到并拖入画布。

## 加载与校验

- `GET /api/catalog`：返回内置层与项目层合并后的条目元数据（`id/kind/group/name/icon/size/defaultProps/propSchema/layer/file/moduleUrl`）与错误列表。
- `GET /catalog/<layer>/<file>`：返回模块源码，供浏览器 `import()`（`layer` 为 `builtin` 或 `project`）。
- 非法模块（无法导入、缺 `id`/`name`/`render`、`kind` 不合法等）会被跳过并记入 `errors`，不影响其余条目。

## 与静态导出的关系

`scripts/build-spec.mjs` 解析内置 + 项目目录，对规格中用到的 `catalog:<id>` 调用其 `render` **在构建期**预渲染，
把结果内联进 `dist/spec.html`。导出物不包含任何目录脚本、不发起外部请求，可直接离线打开。

编辑项目里，返回 `<svg` 的条目被转成 SVG 图片图元（图表与大多数装饰件都是这种），
返回 HTML 的条目在画布上显示为带名称的占位矩形；两者在静态导出中都会按 `render()` 完整呈现。
