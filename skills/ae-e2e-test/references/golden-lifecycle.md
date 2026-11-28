# 脚本存储、golden 生命周期与失败处理

## 脚本存储

| 模式 | 工作目录 | golden 目录 | 报告目录 |
|------|---------|------------|---------|
| test-only | 项目既有测试目录（只读） | — | `ae/e2e-test/reports/` |
| script | `ae/e2e-test/` | `ae/e2e-test/golden/` | `ae/e2e-test/reports/` |

日志统一落 `ae/logs/e2e-test/`。

## golden 生命周期管理

golden 是**已通过并固化的回归资产**——只保存真实跑通过的脚本，作为后续回归的基线。

| 阶段 | test-only 模式 | script 模式 |
|------|---------------|------------|
| 生成 | 不生成脚本 | `.spec.ts` 脚本生成到 `ae/e2e-test/` |
| 执行 | 通过 `npx playwright test` 执行项目既有脚本 | 通过 `npx playwright test` 执行 `ae/e2e-test/` 中的脚本 |
| 固化 | 不固化（不修改既有脚本） | 测试通过的 `.spec.ts` 复制到 `golden/`，覆盖同名旧脚本 |
| 回归 | 回归验证时运行项目既有脚本 | 回归验证时只运行 `golden/` 中的 `.spec.ts` 脚本 |
| 失败 | golden 回归失败时触发分诊；判定 `rootCause=production` 时记录并从回归范围移除；判定 `rootCause=test` 时修复后更新 | 同左 |
| 淘汰 | 不适用 | 重新执行时 `ae/e2e-test/` 被新脚本覆盖；新脚本全绿后再复制到 golden/ 覆盖旧版本（`required: false` 的待办用例除外） |

## 失败清单（TestFailureBundle）

失败项转成 JSON 写入 `ae/e2e-test/failures.json`，直接喂给 `scripts/triage.mjs`：

```json
{
  "failures": [
    {
      "testLayer": "e2e",
      "failureType": "assertion",
      "testName": "<spec 标题 ｜ project>",
      "stackTrace": "<Playwright 错误全文>",
      "expected": "<断言期望，已脱敏>",
      "actual": "<实际值，已脱敏>",
      "domSnapshot": "<可选，DOM 快照路径>",
      "screenshot": "<可选，失败截图路径>",
      "relatedCase": "<可选，对应用例 id>"
    }
  ],
  "requirementPath": "<可选，需求规格路径>",
  "caseSpecPath": "<可选，用例规格路径>",
  "gitDiff": "<可选，最近变更 diff>",
  "totalTestCount": 0
}
```

`scripts/triage.mjs` 会校验输入，字段缺失或类型不符直接报错退出。`failures[]` 每个元素**必须**包含：

| 字段 | 类型 | 说明 |
|------|------|------|
| `testLayer` | 字符串 | 本技能固定为 `e2e` |
| `failureType` | 字符串 | `assertion` / `timeout` / `selector` / `http` / `env` / `runtime` |
| `testName` | 字符串 | 失败用例名 |

可选（缺省补空串）：`stackTrace`（**有则必给**，环境与测试自身的归因都依赖它）、`expected`、`actual`、`domSnapshot`、`screenshot`、`relatedCase`。

顶层可选：`requirementPath`、`caseSpecPath`、`gitDiff`、`totalTestCount`（**务必提供**，全量失败判定依赖它）。

`totalTestCount` 与失败清单从本轮 Playwright JSON report 的 `stats` 段取（`expected` 为通过数，`unexpected` 为失败数），不使用项目外的解析脚本。

## 测试失败处理（自动闭环，不询问）

1. 输出 TestFailureBundle 报告到 `ae/e2e-test/failures.json`
2. 运行 `node scripts/triage.mjs --input ae/e2e-test/failures.json [--requirement <需求规格>] [--case-spec <用例规格>] --total <总用例数>`
3. 按返回立即执行：
   - 规则 1/2/3 确定性判定 → 直接按 `dispatchTarget`（`env-fix` / `self-fix`）执行
   - 规则 4 `needsAgentDiagnosis: true` → 调度 `references/roles/test-triage.md` 做语义对齐，拿到 `rootCause` + `dispatchTarget` 后执行
4. 按 `dispatchTarget` 执行：
   - `env-fix` → 修复环境（服务、浏览器内核、视口、水合、端口、凭据），重跑
   - `self-fix` → 由 `references/roles/e2e-test-runner.md` 修 spec：定位器、可重试断言、等待策略、前置数据
   - `production` → 修产品代码的最小改动点，重跑；修复前该用例从 golden 移除
   - `spec-drift` → 更新用例规格或视觉基线，并记录理由
   - `escalate` → 输出阻塞报告（缺失证据清单 + 一个最小需确认项）
5. 修复后重跑**同层全部**测试，确认目标失败消失且无新增失败
6. 连续 3 轮同一失败未收敛 → 停止循环，输出阻塞报告（已试变更、证据、剩余假设、一个最小外部输入）

**禁止**：为了让测试变绿而放宽断言、删除用例、跳过失败项、用 `--update-snapshots` 掩盖真实差异、把失败登记为"已知问题"。

## 自修复

当 `dispatchTarget` 为 `self-fix`（根因 `rootCause=test`）时，修复失败的测试：

- test-only 模式：修改项目既有测试脚本中的定位器、断言或步骤（修改文件写入交付报告）
- script 模式：修正 `ae/e2e-test/` 下的 `.spec.ts` 中的定位器、断言或步骤
