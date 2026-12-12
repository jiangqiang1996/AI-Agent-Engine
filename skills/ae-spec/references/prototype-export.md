# 多页面 HTML 原型工程（dist/prototype-html/）

## 是什么

从 `prototype.pages` 导出的**零构建、零第三方依赖**静态工程：每个原型页一份 HTML，公共 CSS / JS 分文件，双击任意页面即可离线浏览。

它与 `dist/spec.html` 的分工：

| 产物 | 内容 | 面向 |
|---|---|---|
| `dist/spec.html` | 原型 + 文档正文 + 批注，单文件只读快照 | 评审、归档、演示 |
| `dist/prototype-html/` | 只有原型，多页面工程 + 公共资源 | 二次开发、交付前端 |

## 产物结构

```
dist/prototype-html/
  index.html                 页面索引（起始页标记 + 全部页面链接）
  README.md                  工程说明与二次开发指引
  pages/<page-id>.html       每个原型页一份（含 modal / drawer 页）
  assets/
    css/base.css             重置、排版、索引页
    css/prototype.css        页面画布、弹层、全屏
    css/controls.css         组件内控件、热区、提示
    js/pages.js              页面清单（id / name / file / present / 尺寸 / 元素 id）
    js/runtime.js            原型运行时（经典脚本）
    js/main.js               注入 spec-data、挂 adapter、启动运行时
    images/                  工作区 assets/ 的原文件
```

没有 `package.json`、没有构建步骤、没有 ES module，`file://` 直接可用。

## 页面模型

每份 `pages/<id>.html`：

1. **当前页**（`#proto` 的 `data-start` = 当前 id）；
2. **全部叠加页**（`present` 为 `modal` / `drawer-*`，隐藏，供弹窗 / 抽屉就地打开）；
3. 页面本身占满视口：**不带**原型查看器的页签 / 返回 / 重置工具栏。

导航语义：

| 场景 | 行为 |
|---|---|
| 跳到整页 | 目标不在本文档 → 运行时 adapter → `location.href = <id>.html` |
| 跳到弹窗 / 抽屉 | 目标已在文档中 → 入栈、遮罩、动画 |
| 返回 / 关闭 | 页内栈与历史优先；否则 `history.back()`，兜底回索引页 |
| 菜单、按钮、按页面名跳转 | 统一走 `nav()`，不区分文档内外 |
| 跨文档 hash 深链 | `pages/<id>.html#<元素 id>`：目标文档加载后定位并高亮该元素 |

叠加页标记会内联进每份页面文档，这是静态站点的常规做法；代价只是少量重复 HTML。

## 真实控件（interactive）

导出时页面以 `renderPageMarkup(..., { interactive: true })` 渲染：目录条目若提供
`interactive(props, ctx)`，就用它输出真实的原生控件，而不是画布上的视觉 mock。

已提供 interactive 的条目：输入框、文本域、下拉、复选、单选、开关、日期、上传、表单区块、
搜索筛选栏、按钮。输出是普通 HTML：

```html
<input type="text" placeholder="请输入名称" style="…">
<select><option>全部</option>…</select>
<textarea placeholder="请输入备注"></textarea>
<button type="button" data-ctrl="button" data-label="搜索">搜索</button>
```

没有 `interactive` 的条目仍沿用 `render()`：它们是高保真视觉快照。
画布与 `dist/spec.html` 永远只用 `render()`，不受影响。

## 运行时与样式

- `dist/prototype-html/assets/js/runtime.js` 由 `runPrototype.toString()` 包成 IIFE 生成，与 `spec.html` 内联的是**同一个函数源**。
- `runPrototype(adapter?)` 的可选参数只影响三处：文档外跳转、空历史返回、跨文档 hash 深链；不传时行为不变。
- `main.js` 从 `pages.js` 生成 `#spec-data`（页面名索引），然后调用 `window.runPrototype({ navigate, back })`。
- 三份 CSS 来自 `lib/static.mjs` 的 `BASE_STYLE` / `PROTO_STYLE` / `CONTROL_STYLE`，与规格页同源，避免两套样式漂移。

## 素材

- 工作区 `assets/` 整目录复制到工程 `dist/prototype-html/assets/images/`，页内 `src="assets/<f>"` 改写为 `../assets/images/<f>`。
- `data:` URL 原样保留。
- 缺失 / 越界素材在检查阶段就被阻断，不会生成半成品工程。

## 二次开发

- **改页面**：直接编辑 `pages/*.html`；元素是导出时的渲染快照。
- **改共享样式**：`dist/prototype-html/assets/css/` 三个文件分别对应基础、原型画布、控件。
- **改交互**：`dist/prototype-html/assets/js/runtime.js` 是完整运行时；`main.js` 只做启动与跳转适配。
- **增删页面**：复制 / 删除 `pages/*.html`，同步改 `dist/prototype-html/assets/js/pages.js` 与 `index.html`。
- **换素材**：替换 `dist/prototype-html/assets/images/` 下文件，保持文件名。

## 边界

- 这是高保真**交互原型**，不是生产应用：绝对坐标布局、表单控件是视觉 mock，没有数据层与业务逻辑。
- 目录组件是导出时的快照：要改组件外观或行为，回编辑器修改后重新导出。
- 经典脚本换来「双击即开」；工程不引入打包器。

## 入口

| 入口 | 动作 |
|---|---|
| 编辑器原型视图「导出原型工程」 | 下载 zip（`GET /api/export-prototype`） |
| `.editor/` 下 `npm run prototype` | 写入 `<工作区>/dist/prototype-html/` |
| 项目根 `node scripts/spec.mjs prototype --date … --name …` | 同上 |
