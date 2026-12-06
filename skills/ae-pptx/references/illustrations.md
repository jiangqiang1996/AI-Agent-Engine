# PPT 配图生成指南

配图有 4 个标准模式，可单独使用，也可混用于同一份 PPT：

| 模式 | 入口 | 产物 | 何时用 |
|------|------|------|--------|
| `html-to-image` | `scripts/html-to-svg.mjs` | 矢量 SVG（可嵌入 PPT） | 数据、指标、趋势、占比、对比、流程、架构 |
| `text-to-image` | `scripts/generate-image.mjs` | 位图 PNG/JPG | 封面、章节页、氛围插画、概念隐喻、照片级场景 |
| `image-to-image` | `scripts/generate-image.mjs --input` | 位图 PNG/JPG | 基于已有图片整体重绘、换风格、保留构图 |
| `image-edit` | `scripts/generate-image.mjs --input --mask` | 位图 PNG/JPG | 局部修改已有图片（只改 mask 区域） |

> **html-to-image 始终可用**，是所有模式失败后的保底。
> 图片模型可用时按场景自由选择；不可用时只走 HTML → SVG，不影响 PPT 生成。

### 模式选择规则（优先级从高到低）

1. **已有图片需要修改** → `image-edit`（局部）或 `image-to-image`（整体）
2. **HTML 能做得很好** → `html-to-image`
3. **HTML 做不好** → `text-to-image`

「HTML 能做得很好」包括：具体数值、趋势、占比、排名、流程、层级、架构、表格。
「HTML 做不好」包括：写实照片、光影、纹理、氛围、概念插画、人物与场景。

开工前先跑一次能力探测，拿到本次可用的模式清单：

```bash
node <技能目录>/scripts/generate-image.mjs --check
```

---

## 一、场景判定表

先按内容性质定模式，再定图表类型。**判定顺序从上到下，命中即止。**

| 内容性质 | 模式 | 典型图表 / 提示词方向 |
|---------|------|---------------------|
| 需要修改已有图片的局部 | **image-edit** | 原图 + mask + “把背景改成……” |
| 需要基于已有图片整体重绘 / 换风格 | **image-to-image** | 参考图 + “改成水彩风格，保留构图” |
| 含具体数值、趋势、同比环比、占比、排名 | **html-to-image** | bar / hbar / line / area / pie / donut |
| 结构关系、流程、层级、依赖 | **html-to-image** | 内联 `<svg>` 手绘流程图/架构图 |
| 代码、配置、命令、终端输出 | **html-to-image** | 深色代码块 + 内联 SVG 高亮 |
| 封面、章节分隔页、结束页 | **text-to-image** | 抽象构图、氛围图、几何色块 |
| 抽象概念、隐喻、情绪化表达 | **text-to-image** | 概念插画 |
| 照片级场景（人物、产品实拍、风景） | **text-to-image** | 摄影风格提示词 |
| 品牌标识、图标、简单几何装饰 | **html-to-image** | 手绘矢量 |

### 硬规则

1. **数字必须来自图表，不能来自生图模型。** 模型会"编造"看起来合理的数字与文字。
   任何带具体数值的图（哪怕只是装饰性配图里写了数字）一律走 html-to-image。
2. **文字必须来自 PPT 文本框，不能烧进图片。** 图片里的文字不可选中、不可搜索、
   缩放会糊。标题、要点、图注一律用 shape 叠加在图上。
3. **一张图只讲一件事。** 复杂结构拆成多图，或拆成多页。
4. **四种模式可混用**：例如封面用文生图、数据页用 SVG 图表、旧图局部修改用图片编辑。
5. **失败自动降级**：脚本 → HTTP 模型 → 模式降级（edit → img2img → t2i）→ HTML/SVG 保底。

---

## 二、模式一：html-to-image（HTML → SVG 图表）

### 2.1 三种转换路径

```bash
node <技能目录>/scripts/html-to-svg.mjs --html <file.html> --out <file.svg> [--mode auto|spec|inline|browser]
node <技能目录>/scripts/html-to-svg.mjs --spec <file.json>  --out <file.svg>
```

> 在**项目根目录**下执行，脚本路径写技能目录的绝对路径；也可加 `--cwd <项目根>` 显式指定。

| 模式 | 输入 | 何时用 | 依赖 |
|------|------|--------|------|
| `spec` | HTML 内嵌 `<script type="application/json" id="ae-chart">` | **默认首选**：写数据，脚本出图 | 无 |
| `inline` | HTML 里手写 `<svg>` | 需要精确控制每个图元 | 无 |
| `browser` | 任意 HTML（图表库渲染出的 SVG） | 需要复杂图表库 | 本机 Chrome/Edge/Chromium |

`auto`（默认）按 `spec → inline → browser` 顺序自动判定。

### 2.2 最短路径：写数据出图

```html
<!doctype html>
<html><head><meta charset="utf-8"><title>季度营收</title></head>
<body>
<script type="application/json" id="ae-chart">
{
  "type": "bar",
  "width": 960,
  "height": 420,
  "title": "2024 季度营收（万元）",
  "categories": ["Q1", "Q2", "Q3", "Q4"],
  "series": [
    { "name": "国内", "data": [320, 410, 380, 505] },
    { "name": "海外", "data": [120, 160, 210, 260] }
  ],
  "colors": ["4472C4", "E94560"],
  "options": { "showLegend": true, "showValues": true }
}
</script>
</body></html>
```

```bash
node <技能目录>/scripts/html-to-svg.mjs --html ae/pptx/tmp/revenue.html --out ae/pptx/assets/revenue.svg
```

字段完整说明见 [SVG 图表规范](svg-charts.md)。

### 2.3 图表配色规则

- **必须取自本次设计的配色方案**（主色、强调色、卡片色条色），不得另起一套色板。
- `colors` 数组的顺序 = 系列顺序；系列数 ≤ 4 时用「主色 → 强调色 → 卡片色条色」循环。
- 图表背景用内容页背景色；深色内容页则用深色背景 + 浅色文字（`text.color` / `grid.color` 同步调整）。
- 禁止在图上使用 AI 紫色渐变、过饱和色——与全局设计约束一致。

### 2.4 手写内联 SVG 的要求

- 用**呈现属性**（`fill` / `stroke` / `font-size` / `text-anchor`）而不是 CSS class；
  脚本会把 HTML 里的 `<style>` 规则内联成呈现属性，但自己写 SVG 时直接写属性最稳。
- 字体只用通用族：`'Microsoft YaHei','PingFang SC','Noto Sans CJK SC','Segoe UI',Arial,sans-serif`。
- 不引用外部图片、字体、脚本；不写 `<script>`。
- `viewBox` 与 `width/height` 都要给，保证缩放不失真。

---

## 三、模式二~四：图片模型（文生图 / 图生图 / 图片编辑）

### 3.1 先探测能力

```bash
node <技能目录>/scripts/generate-image.mjs --check
```

- 输出里会列出本次可用的全部模式（`html-to-image` 始终在列）。
- 退出码非 0 → **不要调用**生图接口，PPT 配图只走 html-to-image，流程不阻塞。
- 自定义脚本不可用时会自动降级到 HTTP 模型；两者都不可用时只剩 html-to-image。

> 配置里只有「接入信息」（provider / baseUrl / model / apiKeyEnv / script 等）。
> **图片尺寸不写在配置里**——尺寸随版面位置变，由技能每次调用时自主决定。

### 3.2 三种调用方式

```bash
# 文生图
node <技能目录>/scripts/generate-image.mjs --prompt "一张极简科技风封面插画，深蓝底色配青色强调线条，无文字 @aspect=16:9" \
  --out ae/pptx/assets/cover.png

# 图生图：参考图整体重绘 / 换风格
node <技能目录>/scripts/generate-image.mjs --prompt "改成水彩风格，保留构图" \
  --input ae/pptx/assets/ref.png --out ae/pptx/assets/restyled.png

# 图片编辑：只改 mask 区域（mask 需带 alpha 通道）
node <技能目录>/scripts/generate-image.mjs --prompt "把背景改成深蓝色" \
  --input ae/pptx/assets/photo.png --mask ae/pptx/tmp/mask.png --out ae/pptx/assets/edited.png
```

模式可省略：带 `--mask` 自动按 `image-edit`，只带 `--input` 按 `image-to-image`，都不带按 `text-to-image`。
运行时失败会自动降级（`image-edit → image-to-image → text-to-image`），
所有方式都失败后脚本会落一张 HTML/SVG 保底图（`--json` 输出 `fallback: "html-to-image"`）。

**生成参数的默认值直接写在提示词里**（`@key=value` 或 `[params]` 块），
需要临时改写时再加命令行参数（命令行优先级更高）：

| 参数 | 提示词内嵌 | 命令行 |
|------|-----------|--------|
| 宽高比 | `@aspect=16:9` | `--aspect 16:9` |
| 尺寸 | `@size=1536x1024` | `--size 1536x1024` |
| 质量 | `@quality=high` | `--quality high` |
| 风格 | `@style=极简编辑风` | `--style "极简编辑风"` |
| 反向提示词 | `@negative=模糊,变形` | `--negative "模糊,变形"` |

**先定版面位置，再定尺寸**：

| 摆放位置 | 版面尺寸 | 建议传参 |
|---------|---------|---------|
| 封面 / 章节页整页主视觉 | 960×540pt（16:9） | `@aspect=16:9` |
| 内容页通栏图 | 860×~280pt | `@aspect=16:9` |
| 内容页右侧配图 | 440×~300pt（3:2） | `@aspect=3:2` |
| 内容页居中方图 | 600×~340pt | `@aspect=1:1` |
| 竖版装饰 / 侧栏 | 窄高 | `@aspect=9:16` |

- 宽高比由脚本按 provider 支持集换算成实际尺寸（`1:1→1024x1024`、`16:9→1536x1024` 等）；
  明确知道模型支持的像素值时可直接给 `@size=1536x1024`。
- 参数指令会**从提示词里剥离**后再发给模型，不会污染画面描述。
- 生成后**看脚本输出的实际像素**（`width`/`height`）：模型可能静默回落尺寸，
  摆放与裁切以实际像素为准，插入 PPT 时**只给 `width`**。

### 3.2.1 生图结果必须目视检查（硬约束）

**生图是非确定性的**：同一条提示词两次生成可能给出完全不同的底色与构图。
把图插进 PPT 之前，**必须先读一遍这张图**，确认三件事：

| 检查 | 不合格怎么办 |
|------|-------------|
| **底色与页面底色一致** | 深色页配了白底图 = "贴上去的白盒子"，必须重生成或改用深色提示词 |
| **没有白边/留白边框** | 重新生成，或裁切后再插 |
| **画面与该页主题相关** | 与内容无关的抽象装饰图属于"凑配图"，删掉或换成 SVG 图示 |

深色底页的提示词模板（把底色写死进提示词，并显式排除白底）：

```
满幅深宝蓝底色（近似 #0B1F3A）的抽象科技插画，不要白色背景，不要白边留白：
细青色线条勾勒的模块化方块与连接节点网络，整体暗色调，无文字
```

> **封面配图优先"有结构含义"的构图**（模块/节点/层级线条对应"技能合集"这类主题），
> 避免纯随机纹理——纹理只是装饰，读不出任何信息。

### 3.3 提示词写法

- **描述画面，不描述排版**：写"主体 + 环境 + 光线 + 风格 + 配色 + 明确排除项"，
  不要写"放在标题下方""居中"——位置由 PPT 布局决定。
- **显式排除文字**：`无文字 / no text`。
- **配色与 PPT 方案对齐**：把主色与强调色的 HEX 或色名写进提示词，避免配图与版式脱节。
- **风格词要与设计读数一致**：极简编辑风 / 工业粗野主义 / 暗色科技风等，见
  [配色设计指南](design-templates.md)。
- **一张图一条提示词**：不要在一张图里塞多个主体。

配置字段、支持的 provider、密钥与安全约定见 [图片模型配置](image-model.md)。

---

## 四、把配图放进幻灯片

### 4.1 插入命令

```bash
officecli add deck.pptx '/slide[3]' --type picture \
  --prop src=ae/pptx/assets/revenue.svg \
  --prop x=1in --prop y=1.4in --prop width=8in
```

- `src` 支持文件路径、URL、data-URI；SVG 直接嵌，无需转位图。
- 只给 `width`（不给 `height`）时按原始比例自动算高度——**推荐**，避免拉伸变形。
- **矢量图（SVG）例外**：`officecli view issues` 按 1×1 像素算矢量图比例，会误报"图片拉伸"。
  插 SVG 时把 `width` 与 `height` 一起按源比例显式给出（如源 560×320 → `width=600pt height=343pt`）。
- `alt` 可写无障碍描述；`opacity` / `brightness` / `contrast` 可做微调。

### 4.2 常用摆放位置（960×540pt 画布）

| 用途 | x | y | width | 备注 |
|------|---|---|--------|------|
| 整页主视觉 | 0 | 0 | 960pt | 封面/章节页，图片铺满 |
| 内容页配图（右侧） | 470pt | 80pt | 440pt | 左侧留给文字 |
| 内容页配图（下方通栏） | 50pt | 230pt | 860pt | 图表页，文字压到上方 |
| 内容页配图（居中） | 180pt | 90pt | 600pt | 居中展示 |

> 画布 960×540pt = 13.33in × 7.5in；`1in = 72pt`。上表的 pt 值换算成 in 直接写 `--prop` 即可。

### 4.3 摆放纪律

- 图片**不要压住文字**，也不要和文字框重叠（HTML 计算验证会检出重叠）。
- 图上要加说明文字（标题/图注/数据标签）时，文字用 shape 叠加在图片上，位置对齐图形。
- 图片四周留白 ≥ 20pt，不要顶到标题色条或页脚条。
- 长宽比与 PPT 版式冲突时优先**裁切**（先裁图再插），不要拉伸。

---

## 五、禁止事项

- 禁止用生图模型生成带具体数字、坐标轴、表格的"图表"——数字必须精确。
- 禁止把标题、要点文字烧进图片。
- 禁止图片与文字重叠。
- 禁止一张图承载多个主题。
- 禁止为了凑配图而生成与内容无关的装饰图（AI Tell）。
- **禁止把图片尺寸写进 `ae.jsonc`**——尺寸随版面位置变，必须在每次调用时用 `--size` / `--aspect` 决定。
- 未配置图片模型时，禁止尝试调用生图接口或编造"已生成配图"。
- `image-edit` 的 mask 必须与原图同格式、同尺寸并带 alpha 通道；否则改用 `image-to-image`。
- HTML/SVG 保底图只用于兜底，重要页面不得拿它冒充正式配图。
