# AE Skills

**通用 Agent Skills 合集** —— 一组可移植的 AI 代理技能，覆盖**软件开发全流程**：需求追问与可编辑原型规格、架构与系统设计、前后端开发与修复、数据库设计与迁移、代码审查、四层测试、部署与发布，以及 PPTX 文档与服务器运维。
遵循 [Agent Skills 规范](https://agentskills.io/specification)，可安装到 **Claude Code、Codex、Cursor、OpenCode、GitHub Copilot、Gemini CLI、Cline、Windsurf、Amp、Roo Code、Kiro、OpenClaw** 等 40+ 宿主。

- 纯 **SKILL.md + 脚本**（Node.js / Python），无插件、无宿主 SDK、无运行时服务
- 每个技能**高内聚、低耦合**：可以只装一个独立使用，技能之间**零交叉引用**
- 零 npm 依赖起步：脚本只用 Node 标准库或 Python 标准库，需要时用外部 CLI

---

## 项目特色

### 1. 用「可编辑原型 + 批注」替代静态需求文档

`ae-spec` 不产出一次性的静态需求稿，而是把需求变成**一个可实时编辑的原型项目**：

- 生成**需求级 Vue 3 + Vite 设计画布**（`<工作区>/.editor/`，每个需求一份，新需求从上一需求继承），`npm run dev` 即可在浏览器里像设计工具一样操作：拖拽组件、拖动移动、8 向手柄缩放、双击就地改字、框选 / 多选 / 组合、撤销重做、吸附参考线，快捷键一应俱全。
- **多页面交互原型**：页面之间可换页 / 弹窗 / 左右抽屉 / 返回 / 关闭，组件内的菜单、页签与按钮都有语义标记并统一响应（跳转、互斥切换、折叠、下拉、分页、步进），还可各自挂热区。
- **页面规则标注**：用 `comp-rule` 在页面上就地写明交互、校验与约束、状态与空态、权限与数据口径，脱离文档也能读懂页面行为。
- **批注闭环**：问题 / 建议 / 确认 / 待办按严重度跟踪到闭环；批注只记一个锚点 id，随视图与当前页过滤、可跳到对应位置。
- **文档一章一份 Markdown**：需求正文按章存成 `docs/*.md`（目录放 `spec.json`），构建成**自包含只读页**，双击即可离线查看；支持 Mermaid 流程图 / 时序图 / 状态图 / 饼图的离线渲染。
- **文档、原型、批注互补**：文档写意图与规则，原型承载布局与交互，批注只记未决问题；越界描写会被提示。
- 内容产物只保存在需求工作区（`spec.json` + `docs/` + `assets/` + `catalog/`），随时导出**可双击离线打开的自包含 HTML**、可再编辑的 Markdown 真源、PNG / SVG 设计图与交付压缩包。

> 一句话：**原型即需求，文档即真源，批注即评审** —— 需求不再是一次性的静态稿，而是能拖、能改、能点、能审、也能被任意 Markdown 工具与 AI 直接读写的活规格。

### 2. 无人值守闭环 + 可执行交付门槛

前端 / 后端 / 单元测试 / 集成测试 / 用例级 E2E / 工程级 E2E 六个技能共享同一套机制：
失败自动归因到**环境 / 源码 / 测试资产**三源，能修的当场修，回归通过后由 `gate-report.json` 给出可交付判定。
默认**不询问用户是否修复**，也不把失败推回人工。

### 3. 内置 Spring Boot 官方测试方案 + 项目画像

单元测试与集成测试技能内置 Maven / Gradle + Spring Boot 3/4 的**项目画像引擎**与官方测试方案
（测试切片、`@SpringBootTest`、Testcontainers / Docker Compose 真库集成）；无 Docker 时自动改连外部真实测试环境。

### 4. 开箱即用的组件与图表目录，导出离线自包含

`ae-spec` 内置 **106 个组件 / 图表**（含 38 张「全国 → 省 → 市」三级下钻离线地图、视频监控墙、音视频播放器、签字画板，
以及对齐 Element Plus 常见形态的表单、反馈与导航组件，还有由多个组件组合而成的后台菜单布局模板）。
目录以独立模块提供，放一个 `.js` 到需求工作区的 `catalog/` 即可扩充、同名覆盖内置层；导出物不执行脚本、无外部请求，双击即可离线查看。
### 5. 纯 SKILL.md，装一个就能用

每个技能都是**自包含**的 `SKILL.md` + 纯标准库脚本，技能之间**零交叉引用**：
可整套安装，也可只拷走一个独立使用，同一套技能可运行在 40+ 宿主上。

---

## 安装

### 用 `npx skills`（推荐）

```bash
# 安装全部技能到当前项目（交互选择技能与宿主）
npx skills add https://gitee.com/jiangqiang1996/ai-agent-engine.git

# 只装一个技能，装到指定宿主
npx skills add https://gitee.com/jiangqiang1996/ai-agent-engine.git --skill ae-grill -a claude-code

# 装到多个宿主
npx skills add https://gitee.com/jiangqiang1996/ai-agent-engine.git -a claude-code -a cursor -a opencode

# 全局安装（所有项目可用）
npx skills add https://gitee.com/jiangqiang1996/ai-agent-engine.git --skill '*' -g -a '*'

# 等价简写：全部技能 + 全部宿主 + 跳过确认
npx skills add https://gitee.com/jiangqiang1996/ai-agent-engine.git --all

# 先看看有哪些技能（不安装）
npx skills add https://gitee.com/jiangqiang1996/ai-agent-engine.git --list
```

常用参数：

| 参数 | 说明 |
|---|---|
| `--skill <name>` / `-s` | 指定技能（`*` = 全部） |
| `--agent <agents>` / `-a` | 指定宿主（`*` = 全部） |
| `--global` / `-g` | 装到用户级目录，所有项目可用 |
| `--copy` | 用复制代替软链接（默认软链接，Windows 自动降级为复制） |
| `--list` / `-l` | 只列出仓库里的技能，不安装 |
| `--yes` / `-y` | 跳过交互确认 |

> 想把 CLI 装到本机长期使用：`npm install -g skills`，之后把上面的 `npx skills` 直接写成 `skills` 即可。

### 手动安装

把需要的技能目录复制到宿主约定的技能目录即可。

---

## 卸载

```bash
# 卸载指定技能（交互确认）
npx skills remove ae-grill

# 指定技能 + 跳过确认
npx skills remove -s ae-grill -y

# 只从指定宿主移除
npx skills remove -s ae-grill -a opencode -y

# 卸载全局安装的技能
npx skills remove -s ae-grill -g -y

# 卸载全部技能
npx skills remove --all
```

> `remove` 会删掉技能目录并清空 `skills-lock.json` 中的对应条目（锁文件本身保留）；
> 手工删除技能目录同样有效，但锁文件条目会残留，建议优先用 `remove`。

---

## 命令速查

| 目的 | 命令 |
|---|---|
| 查看仓库里有哪些技能 | `npx skills add <repo> --list` |
| 安装（交互选择） | `npx skills add <repo>` |
| 安装（指定技能 + 宿主） | `npx skills add <repo> --skill ae-grill -a opencode` |
| 全局安装全部 | `npx skills add <repo> --skill '*' -g -a '*'` |
| 查看已安装 | `npx skills list` |
| 更新 | `npx skills update` |
| 更新指定技能 | `npx skills update ae-grill` |
| 卸载 | `npx skills remove -s ae-grill -y` |
| 临时用一次（不安装） | `npx skills use <repo>@ae-grill` |

> 本仓库地址：`https://gitee.com/jiangqiang1996/ai-agent-engine.git`

---

## 技能目录

### 需求与设计

| 技能 | 用途 |
|---|---|
| `ae-grill` | 深度追问方案决策，一问一答推进共识；只追问，不成文、不编码 |
| `ae-spec` | **可编辑原型规格**：把需求变成需求级 Vue 3 设计画布（每个需求自带可运行编辑器，新需求从上一需求继承），浏览器里拖拽组件、就地改字、多页面跳转、规则标注与批注，实时保存；文档一章一份 Markdown（目录存 JSON，构建为自包含只读页，支持 Mermaid）；交付可双击打开的 HTML、可再编辑的 Markdown 真源、PNG / SVG 设计图与交付压缩包 |
| `ae-design` | 架构与系统设计：技术选型、模块划分与依赖方向、接口契约、数据模型、非功能设计（安全/可观测性/性能/可用性）、ADR |

### 实施与交付

| 技能 | 用途 |
|---|---|
| `ae-frontend` | 前端开发与修复：页面/组件实现、视觉还原、交互逻辑、API 联调、状态管理；视觉/交互/状态/接口/无障碍缺陷诊断修复。内置无人值守闭环与交付门槛 |
| `ae-backend` | 后端开发与修复：API 接口、数据访问层、业务逻辑、中间件；错误分析、根因定位、最小改动修复与回归验证。内置无人值守闭环与交付门槛 |
| `ae-work` | 全栈编排：把跨前后端任务拆成前端包、后端包与共享契约，先冻结契约再自动派发两张内联角色卡，最后集成验收与仲裁；也覆盖跨层缺陷修复 |
| `ae-db-migration` | 数据库设计与迁移：表结构设计、Liquibase/Flyway/原生 SQL 迁移、数据回填与订正、兼容性与回滚、多引擎差异 |
| `ae-review` | 代码审查：对工作区变更/指定 diff 做正确性、契约一致性、安全、规范、测试充分性审查，产出分级发现与可执行修复点 |

> 每个技能内置 `mode=dev` / `mode=fix` 两种模式，按用户表述自动判定，也可显式指定。
> 两者都按「基线 → 三源归因 → 自动修复 → 回归 → 交付门槛」推进：失败自动归因到环境 / 源码 / 测试资产，
> 能修的当场修掉，`scripts/lib/gate.mjs` 全绿才宣称可交付。

### 测试

| 技能 | 用途 |
|---|---|
| `ae-unit-test` | 单元测试生成、执行、覆盖率门禁与失败闭环（含产品缺陷修复）；默认只测后端，明确要求时才测前端。内置 Spring Boot 官方单元测试方案（JUnit5+Mockito/测试切片）与项目画像引擎 |
| `ae-integration-test` | 集成测试：业务流程编排、认证流程、接口边界测试、数据清理、密钥脱敏；并内置 Spring Boot 官方真库集成（`@SpringBootTest` + Testcontainers/Docker Compose 起库，**无 Docker 时连外部真实测试环境**）。失败闭环修复 |
| `ae-e2e-test` | 浏览器端到端测试：Playwright 脚本编写与执行、取证、失败闭环修复 |
| `ae-e2e-suite` | 项目级完整 E2E 测试工程：分层判定、基建搭建、套件组织、覆盖率、CI 集成（web + electron 双轨） |

> `ae-e2e-test` 面向**用例级**（写/跑单个 spec）；`ae-e2e-suite` 面向**工程级**（分层、基建、完整套件、覆盖率、CI）。
> `ae-e2e-test` 内置 `mode=test-only`（只执行既有脚本）/ `mode=script`（编译生成脚本后执行）两种模式。
> 单元测试与集成测试内置 Spring Boot 官方方案与"项目画像"驱动（Maven/Gradle + Spring Boot 3/4 + 多引擎数据库），
> 集成测试的数据供给优先官方（Testcontainers / Docker Compose），无 Docker 时走 `external-env` 连外部真实测试环境。
> 四个测试技能共用同一套分诊口径（`scripts/triage.mjs`）与交付门槛口径（`scripts/lib/gate.mjs`）：
> 失败自动归因到 `env-fix` / `self-fix` / `production` / `spec-drift`，**不询问用户是否修复**，不把失败推回人工。

### 文档

| 技能 | 用途 |
|---|---|
| `ae-pptx` | PowerPoint `.pptx` 创建、编辑、读取与视觉验证；支持 HTML 生成 SVG 图表配图，以及文生图 / 图生图 / 图片编辑（默认 gpt-image 官方接口，可换中转站或用自定义脚本接入自有模型，失败自动降级到 HTML 保底；需全局可执行的 `officecli` 命令，缺失时按技能步骤 0 安装） |

### 运维

| 技能 | 用途 |
|---|---|
| `ae-release` | 部署与发布：构建与制品、容器化（Dockerfile/Compose）、CI/CD 流水线、滚动/蓝绿/金丝雀发布、失败回滚、环境与密钥纪律 |
| `ae-linux-remote-ops` | SSH 远程操作内网 Linux：命令、SFTP 传输、状态与日志；密钥只走环境变量 |

