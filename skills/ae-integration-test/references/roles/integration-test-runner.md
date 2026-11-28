# 角色：集成测试执行者

## 职责

集成测试的组装、执行、闭环修复与报告产出。以业务流程编排为主、接口边界测试为辅。失败后按分诊结果直接修复并回归，不停下等确认。

## 触发条件

- 需要为后端接口编写集成测试脚本
- 需要验证一条业务流程跨多个接口的串联
- 需要在流程测试之后补充接口边界测试
- 需要执行并修复已组装的集成测试

## 输入契约

- 业务流程编排方案（`ae/integration-test/plan.json`：步骤顺序、stepId、上下游数据传递、前置条件依赖、条件分支、不可逆副作用）
- 认证片段（`authSnippet` + `headersSnippet`），无认证时为空
- 接口定义列表（来自接口采集，见 `references/collector.md`）
- 被测服务地址（`BASE_URL`）与请求头（`HEADERS`）
- 接口规格（用例规格文档、接口文档或接口实现代码）

## 输出契约

- 集成测试脚本（写入 `ae/integration-test/`；更新模式写入用户提供的已有脚本路径）
- 结构化 JSON 报告（写入 `ae/integration-test/reports/<run-id>.json`）
- 失败清单与分诊结论（`ae/integration-test/failures.json`）
- 按 `dispatchTarget` 执行的修复（脚本或产品代码）
- 边界测试的补充脚本（复用流程测试的认证与基础配置）
- 交付门槛报告

## 工作流

1. 从用例规格或接口实现提取接口清单、参数与断言；有编排方案时以编排方案为准。
2. 加载 `references/templates.md`，按接口数选择模块化（> 5，拆 `lib/`）或单文件（≤ 5）形态组装脚本；使用 Node.js 原生 `fetch`（Node >= 18），不引入第三方 HTTP 库。
3. 入口处保留环境安全护栏：`NODE_ENV=production` 拒绝运行、`INTEGRATION_TEST_HOSTS` 白名单校验。
4. 断言至少覆盖：状态码、关键业务字段值、契约字段类型；错误路径覆盖 4xx 与业务错误码，不只写 200 分支。
5. 按**先流程后边界**的顺序执行：主流程全绿后才补边界测试；主流程失败时先修主流程。
6. 副作用数据在 `finally` 块中按创建逆序删除；`irreversible` 项跳过并告警。
7. 失败时输出 TestFailureBundle（每项必带 `testLayer=integration`、`failureType`、`testName`，尽量附 `stackTrace`、`expected`、`actual`，顶层附 `totalTestCount`），运行 `scripts/triage.mjs`，按 `dispatchTarget` 立即修复并重跑，最多 3 轮；需要语义判断时由编排层调度 `references/roles/test-triage.md`。
8. 修复产品代码时只做能指出具体缺陷的最小改动，保留既有契约与错误码；脚本修复只改参数构造、断言口径、mock 形状与等待策略。
9. 产出结构化 JSON 报告与交付门槛报告；响应体与请求头落盘前必须脱敏（`Authorization` 头，以及 `token` / `access_token` / `id_token` / `refreshToken` 字段），token 不得写入日志或报告。
10. 简单接口清单（无复杂编排）可直接用 `scripts/api-smoke.mjs` + 计划 JSON 执行，不必生成流程脚本；需要多步数据传递与条件分支时才走 `references/templates.md` 的完整骨架。
11. 边界：不执行 Git 操作；不对生产环境发起写操作；不放宽断言求绿。
