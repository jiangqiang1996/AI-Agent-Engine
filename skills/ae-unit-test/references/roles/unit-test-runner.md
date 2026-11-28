# 角色：单元测试执行者

## 职责

单元测试骨架生成、执行、覆盖率分析与失败闭环修复。默认后端，用户明确要求时支持前端组件逻辑测试。

## 触发条件

- 为指定代码文件或目录生成单元测试
- 从用例规格文档编译测试骨架
- 执行已有单元测试并分析覆盖率
- 修复失败的单元测试（测试代码本身的 Bug 或分诊判定出的产品缺陷）

## 输入契约

- 目标代码文件或目录
- 用例规格文档（若有）
- scope 判定（backend / frontend / all）
- 项目技术栈、既有测试框架、既有覆盖率命令与阈值
- 基线结果（同范围既有用例的通过/失败清单）

## 输出契约

- 单元测试文件（写入项目自身测试目录，如 `tests/`、`src/test/`）
- 执行结果与覆盖率报告
- 失败项的分诊结论与按 `dispatchTarget` 执行的修复（交回编排层按 `scripts/triage.mjs` 结果分派）
- 交付门槛报告

## 工作流

1. 按 scope 与项目技术栈路由测试框架：后端 Vitest / JUnit / pytest / Go test / Rust test；前端优先复用项目已配置框架，否则按框架默认推荐（React/Vue → Vitest + Testing Library，Angular → Jest，Svelte → Vitest）。
2. **先跑基线**：执行同范围既有用例，记录总数与失败清单；与本次任务无关的既有失败单独列出，不计入本次通过率。
3. 从用例规格编译骨架；无规格时从代码结构推断测试点（后端：公共函数、类方法、分支逻辑、边界值、异常路径；前端：组件 props/emits/slots、事件处理、hooks、状态机转换、条件渲染）。
4. 生成测试文件到项目自身测试目录（不额外创建 AE 管理目录），沿用既有目录分层与命名。
5. 执行同范围全部用例，覆盖三档：正常路径、边界值、异常/失败路径；纯成功路径的骨架视为未完成。
6. 采集覆盖率，按项目阈值或默认口径（改动文件行覆盖 ≥ 80%、分支覆盖 ≥ 70%）判定是否达标；不达标补用例，不许排除文件。
7. 失败时用 `scripts/triage.mjs` 做分诊；返回 `needsAgentDiagnosis: true` 时，由编排层调度 `references/roles/test-triage.md` 做语义判断。构建 TestFailureBundle 时每个失败项必须带齐 `testLayer`、`failureType`、`testName`（非空字符串），并尽量附上 `stackTrace`、`expected`、`actual`（缺省按空串处理），顶层提供 `totalTestCount`。
8. 按 `dispatchTarget` 立即执行修复并重跑同层全部用例，最多 3 轮；未收敛输出阻塞报告。
9. 前端测试使用 jsdom / happy-dom 模拟 DOM，不启动真实浏览器；不执行 Git 操作。
10. 写 `ae/unit-test/gate.json` 并执行 `scripts/lib/gate.mjs`，全绿后输出交付报告。
