---
name: ae-e2e-test
description: 当用户要对某 URL 或功能跑浏览器端到端测试、只要执行既有 spec、要从用例规格或页面描述生成 Playwright 脚本、要采集 E2E 取证，或要修复失败的 E2E 用例时使用。触发词：端到端测试、E2E、e2e、Playwright、浏览器测试、用例级 E2E、spec、截图取证、E2E 失败修复、browser e2e、test-only、codegen。Use when the user needs browser end-to-end tests, Playwright spec generation, E2E evidence collection or failing E2E tests automatically triaged and fixed.
license: GPL-3.0-or-later
compatibility: 需要 Node.js 18+ 与 Playwright（npx playwright test --reporter=json）；scripts/triage.mjs 与 scripts/lib/gate.mjs 需要 Node.js 18+；浏览器内核需另行安装或复用本机浏览器
metadata:
  author: ae-skills
  version: 1.1.0
  ae-group: 测试
---

# 浏览器端到端测试

基于**标准 Playwright**（`npx playwright test`）执行浏览器端到端测试。

## 角色

浏览器端到端测试执行器。支持两种模式：

- **仅执行模式**（`mode=test-only`）：执行项目**已有**的 E2E 脚本并取证
- **编写脚本模式**（`mode=script`）：从用例规格或页面描述编译生成 `.spec.ts` 后执行

自动检测项目类型并设置分辨率，默认 2K（2560×1440）。失败后**自动**分诊、修复、回归，直到全绿或收敛到阻塞报告。

角色卡是纯 Markdown，位于 `references/roles/`，不绑定任何宿主：

- `references/roles/e2e-test-runner.md` — E2E 测试执行者：脚本生成、执行、取证与失败归因
- `references/roles/test-triage.md` — 测试失败根因分诊者：基准对齐语义判断

## 适用场景

- 用户要求对指定 URL 或功能进行 E2E 测试
- 用户要求只执行既有脚本、不新增脚本（`mode=test-only`）
- 用户要求编写测试脚本并运行（`mode=script`）
- 用户提供了用例规格文档，需要从规格编译 Playwright 骨架
- 用户要求执行已有 E2E 测试并收集取证
- 用户要求修复失败的 E2E 测试

## 不适用场景

- 单个函数 / 类的纯逻辑测试 → 属于**单元测试**范畴
- 跨接口、含真实依赖的业务流程测试 → 属于**集成测试**范畴
- 从零搭建项目的完整 E2E 测试工程（分层勘察、基建搭建、套件组织、覆盖率体系）→ 属于**工程级端到端测试**范畴

## 模式选择

通过 `mode` 参数指定执行模式。未指定时按输入自动推断，**不打断流程**：

| 输入特征 | 推断 mode |
|----------|-----------|
| 提供了 spec 路径 / URL + "只跑 / 回归 / 执行既有" | `test-only` |
| 提供了页面描述 / 设计稿 / 用例规格，要求"写 / 生成 / 覆盖" | `script` |
| 只给了 URL 且没提脚本 | `script`（生成最小冒烟 + 执行） |

## 分辨率自动检测

按四级优先级检测项目类型并设置分辨率，默认 2K（2560×1440）。详见 [分辨率自动检测](references/resolution-detection.md)。

视口通过标准 Playwright 设备设置实现：桌面端用 `page.setViewportSize({ width, height })`，移动端用 `devices['iPhone 15']` 等设备描述符。

## 执行流程

两种模式的详细执行流程见 [测试模式执行流程](references/test-modes.md)。

### 仅执行模式（mode=test-only）概要

解析输入 → 检测分辨率 → 定位项目已有 `.spec.ts` → `npx playwright test` 执行（JSON reporter 取证）→ 收集通过/失败/截图/DOM 快照 → 报告落 `ae/e2e-test/reports/` → 失败的构建 TestFailureBundle 走自动闭环

### 编写脚本模式（mode=script）概要

解析输入 → 检测分辨率 → 编译骨架（用例规格或页面描述）→ 生成 `.spec.ts` → `npx playwright test` 执行（配置 HTML reporter + `doNotInlineAssets`）→ 分离式 HTML 报告落 `ae/e2e-test/reports/` → 通过的脚本固化为 golden → 失败的构建 TestFailureBundle 走自动闭环

## 失败闭环（自动执行，不询问）

1. 把失败项转成 TestFailureBundle 写入 `ae/e2e-test/failures.json`（字段契约见 [golden 生命周期与失败处理](references/golden-lifecycle.md)）
2. 运行 `node scripts/triage.mjs --input ae/e2e-test/failures.json [--requirement ...] [--case-spec ...] --total <总用例数>`
3. 按 `dispatchTarget` **立即执行**：
   - `env-fix` → 按 `envHints` 修环境（服务未起、浏览器内核缺失、视口/水合、端口占用），重跑
   - `self-fix` → 修 spec：定位器收敛、改用可重试断言、去掉硬等待、修正前置数据
   - `production` → 修产品代码：定位到具体缺陷点做最小改动，重跑，并从 golden 中移除该用例直到修复
   - `spec-drift` → 更新用例规格 / 视觉基线，记录理由
   - `escalate` → 证据不足且修复涉及不可逆动作时输出阻塞报告（缺失证据 + 一个最小需确认项）
4. 返回 `needsAgentDiagnosis: true`（规则 4）→ 调度 `references/roles/test-triage.md` 做语义对齐
5. 修复后重跑同层全部测试，确认目标失败消失且无新增失败
6. 连续 3 轮同一失败未收敛 → 停止循环，输出阻塞报告

**禁止**：为了让测试变绿而放宽断言、删除用例、跳过失败项、`--update-snapshots` 掩盖真实差异、把失败登记为"已知问题"。

## 视觉与证据要求

- 脚本绿只是入口：必须打开本轮关键截图、录像或 trace 逐项核对画面与预期一致（元素可见、文案正确、无遮挡错位）；无视觉证据不得宣称通过
- 画面与断言不符按 `self-fix` 回第 3 步
- 只有失败是**预期的 UI 变更**且已确认时，才更新视觉基线，并在报告留痕
- 报告、截图、DOM 快照、trace 全部落 `ae/e2e-test/reports/`，不散写项目根

## 脚本存储、golden 生命周期

脚本存储路径、golden（已通过并固化的回归资产）生命周期管理详见 [golden 生命周期与失败处理](references/golden-lifecycle.md)。

## 测试报告生成

script 模式运行后生成分离式 HTML 测试报告。详见 [测试报告生成](references/report-generation.md)。

## 交付门槛（可执行）

```json
{
  "name": "<本次任务名称>",
  "checks": [
    { "id": "specs", "kind": "command", "layer": "e2e", "command": "npx playwright test <spec>" },
    { "id": "html-report", "kind": "file", "layer": "evidence", "patterns": ["ae/e2e-test/reports/index.html"], "minCount": 1 },
    { "id": "screenshots", "kind": "file", "layer": "evidence", "patterns": ["ae/e2e-test/reports/<任意层级>/<任意名>.png"], "minCount": 1 }
  ]
}
```

```bash
node scripts/lib/gate.mjs --cwd <项目根> --config ae/e2e-test/gate.json
```

- test-only 模式用 JSON 取证时，把 `html-report` 换成 `["ae/e2e-test/reports/<任意名>.json"]`
- 命令必须真实可执行；证据项必须匹配本轮真实产出的文件
- 只有 `required: false` 的项失败才可降级为告警

## 角色卡调度

| 角色卡 | 职责 | 调度时机 |
|--------|------|----------|
| `references/roles/e2e-test-runner.md` | E2E 脚本生成、执行、取证与闭环修复 | 按 `mode` 参数分流执行对应流程 |
| `references/roles/test-triage.md` | 测试失败根因分诊（基准对齐语义判断） | `scripts/triage.mjs` 返回 `needsAgentDiagnosis: true` 时 |

## 运行方式

统一使用标准 Playwright 命令行：

```bash
npx playwright test --reporter=json                     # 执行全部 E2E 并产出 JSON 取证
npx playwright test path/to/spec.ts --reporter=json     # 执行指定 spec
npx playwright codegen <url>                            # 录制交互生成脚本（编写脚本模式下的辅助手段）
```

不要引入额外的浏览器驱动 CLI 工具；标准 Playwright 已覆盖录制、执行与取证。

## 安全边界

- 只为修复测试资产或产品缺陷做必要改动；不执行 Git 操作
- 需要本地开发服务器已启动
- 不上传覆盖率数据或取证产物到外部服务
- 不放宽断言、不跳过用例、不伪造截图与日志
- 真实凭据只走环境变量，不写进 spec

## 产物与日志

| 类型 | 路径 |
|------|------|
| E2E 脚本、golden、报告、截图 | `ae/e2e-test/` |
| 失败清单与分诊输入 | `ae/e2e-test/failures.json` |
| 交付门槛配置与报告 | `ae/e2e-test/gate.json`、`ae/e2e-test/gate-report.json` |
| 命令日志 | `ae/logs/e2e-test/` |

## 完成标准

### 仅执行模式

- 已有 E2E 脚本已执行并输出结果
- 取证（报告、失败截图、DOM 快照）已落盘到 `ae/e2e-test/reports/`
- 所有失败已构建 TestFailureBundle 并按 `dispatchTarget` 执行完毕
- `ae/e2e-test/gate-report.json` 的必检项全部通过

### 编写脚本模式

- `.spec.ts` 测试脚本已生成
- 测试已执行并输出结果
- 分离式 HTML 报告已生成到 `ae/e2e-test/reports/`（HTML/CSS/JS/Data 独立文件）
- 通过的脚本已固化为 golden 回归资产
- 所有失败已构建 TestFailureBundle 并按 `dispatchTarget` 执行完毕
- `ae/e2e-test/gate-report.json` 的必检项全部通过

## 参考文档

- [分辨率自动检测](references/resolution-detection.md) — 四级优先级检测逻辑和信号清单
- [测试模式执行流程](references/test-modes.md) — 两种模式的详细步骤
- [golden 生命周期与失败处理](references/golden-lifecycle.md) — 脚本存储、golden 管理、失败处理和自修复
- [测试报告生成](references/report-generation.md) — 分离式 HTML 报告生成规范
