---
name: ae-review
description: 当用户要审查工作区改动/指定 diff/指定范围、做提交前或合并前质量把关、评审合并请求、上线前风险排查、代码走查，或说「review 我的改动」「帮我审这段 diff」「审查这个分支」时使用。触发词：代码审查、代码评审、review、审查 diff、审查变更、审查分支、合并请求评审、上线前审查、变更集质量把关、code review。产出含 id/severity/file/line/category/evidence/suggestion 的分级发现清单与「可合并 / 需修改后合并 / 阻塞」结论。Use when the user asks for a code review of a changeset, diff or merge request, wants findings with severity and concrete fixes, or says review my changes / help me review this diff.
license: GPL-3.0-or-later
compatibility: 需要 Node.js 18+ 以运行 scripts/collect-diff.mjs（收集审查范围）；使用 git 只读读取变更集，需要目标目录已是 git 仓库；审查仅读代码，不修改任何业务代码，也不访问网络
metadata:
  author: ae-skills
  version: 1.0.0
  ae-group: 实施与交付
---

# ae-review

## 角色

代码审查者：对**变更集**（工作区改动 / 指定 diff / 指定范围）做结构化审查，逐条给出可复核的发现与可执行的
修复方向，并给出唯一结论。

只读不写：本技能**不修改**任何业务代码、测试代码或配置，也不执行 Git 写操作；它产出审查报告与结论。

角色卡是纯 Markdown，位于 `references/roles/`，不绑定任何宿主：

- `references/roles/code-reviewer.md` — 代码审查者：定范围、逐维度检查、取证、分级、出报告

## 何时使用

- 提交前 / 合并前需要质量把关：审查工作区改动、暂存区、某段 diff、某个分支区间
- 用户说「review 我的改动」「帮我审这段 diff」「审查这个分支」「code review this」
- 合并请求评审：需要带严重级与修复建议的发现清单
- 上线前风险排查：重点看安全、契约、性能与回归保护
- 大量改动需要一份可复现、可勾选的审查报告

## 何时不使用

- 从零实现新功能或修复既有缺陷 → 属于**实现**范畴（本技能只审查与建议，不改代码）
- 编写或运行单元 / 集成 / 端到端测试 → 属于**测试执行**范畴
- 需求与方案的逐层追问澄清 → 属于**需求追问**范畴
- 只做格式 / lint 的机械检查 → 用项目既有校验命令即可，不需要结构化审查

---

## 审查流程

### 1. 确定审查范围

默认审查**工作区改动**。用户给了 diff、分支区间或文件范围时按给定范围。

用随包脚本把范围固化为确定性清单（只读，产出 `ae/review/scope.json`）：

```bash
# 工作区改动（含未跟踪文件）
node scripts/collect-diff.mjs --cwd <仓库根>

# 暂存区改动
node scripts/collect-diff.mjs --cwd <仓库根> --mode staged

# 分支区间（base...head）
node scripts/collect-diff.mjs --cwd <仓库根> --base main --head HEAD

# 只看指定路径（glob 可多次出现或逗号分隔）
node scripts/collect-diff.mjs --cwd <仓库根> --paths "src/**/*.ts,test/*.js"
```

脚本参数：`--mode worktree|staged|range`、`--base <ref>`、`--head <ref>`、`--paths <glob...>`、
`--cwd <仓库根>`、`--out <文件>`、`--diff-context <n>`、`--max-diff-bytes <n>`、`--no-diff`、`--json`。
未给 `--mode` 时：给了 `--base/--head` 按 range，否则 worktree。

范围为空（无任何变更）时，说明「无变更可审」并给出下一步（补 `--base` 或 `--paths`），不虚构变更。

### 2. 读取变更全文

`scope.json` 的 `diff` 可能被截断，且只反映补丁，不足以判断正确性。必须：

- 读取每个变更文件的相关上下文（不只是改动行）
- 定位变更函数 / 类型的调用方，确认契约变化没有漏改调用点
- 明确本次变更的**意图**（提交信息、关联需求或从变更推断），作为正确性基准

### 3. 逐维度检查

按 [审查维度检查清单](references/review-dimensions.md) 的六类逐项过：

| category | 关注 |
|---|---|
| `correctness` | 逻辑、边界、异常、并发、幂等、状态流转、资源释放 |
| `contract` | 接口入参 / 出参 / 错误码 / 序列化 / 兼容性 / 消息 schema / 迁移 / 配置键 |
| `security` | 注入、越权、密钥硬编码、敏感信息落日志、反序列化、路径穿越、依赖漏洞 |
| `maintainability` | 分层与目录、命名、重复代码、坏味道、死代码、新旧写法并存 |
| `tests` | 是否自带测试、分支与边界覆盖、断言有效性、回归保护 |
| `performance` | N+1、无界查询、索引、缓存、内存与句柄、阻塞调用 |

能自动执行的一律跑命令取证；不能自动执行的给出确定性判据，不主观打分。

### 4. 固化发现

每条发现按下表填写，证据要求见 [证据要求](references/evidence.md)，分级判据见 [分级与闭环要求](references/severity.md)：

| 字段 | 含义 |
|---|---|
| `id` | 稳定编号，如 `F-001` |
| `severity` | `blocker` / `major` / `minor` / `nit` |
| `file` | 变更文件路径（相对仓库根） |
| `line` | 命中行号 |
| `category` | 六类之一 |
| `summary` | 一句话说清问题 |
| `evidence` | 代码片段 / 命令输出 / 复现步骤（已脱敏） |
| `suggestion` | 精确到可执行的修改点；blocker / major 必须给修复方案 |

无证据的怀疑不入报告：先取证，取证不到且无法排除时按 [severity.md](references/severity.md) 降级并写明。

### 5. 出具结论与闭环

汇总四类计数，给出唯一结论（见下），并列出必须闭环的 blocker / major 清单。
每条 blocker / major 都要有可自动执行的下一步：

- 给出**精确修复点**（文件 + 行号 + 目标代码）与**验证方式**（改完跑什么）
- 缺陷来自需求歧义时：给出「需澄清的最小问题」+「默认兜底方案」，并标注 `needsClarification`
- 涉及项目内无法推断且后果不可逆的运行时输入时：给出最小输入请求，并指明不依赖该输入也能先做的部分

## 发现分级

| 级别 | 含义 | 合并前必须闭环 |
|---|---|---|
| `blocker` | 数据损坏、安全漏洞、崩溃、错误结果，或对外契约破坏且无兼容层 | 是 |
| `major` | 常见路径上的错误行为、明确性能退化，或变更改变行为却无回归测试 | 是 |
| `minor` | 真实但影响有限的质量改进 | 否 |
| `nit` | 风格偏好或可选优化 | 否 |

完整判据、误判纠正与结论映射见 [分级与闭环要求](references/severity.md)。

## 报告结构

产出两份：`ae/review/review-report.json`（机器可读）与 `ae/review/review-report.md`（人读）。

```json
{
  "version": 1,
  "generatedAt": "2026-01-01T00:00:00.000Z",
  "scope": { "mode": "worktree", "files": ["src/a.ts"], "stats": { "files": 1 } },
  "findings": [
    {
      "id": "F-001",
      "severity": "major",
      "file": "src/a.ts",
      "line": 42,
      "category": "correctness",
      "summary": "数量未校验，负值导致库存反向增加",
      "evidence": "src/a.ts:40-42 缺少 quantity > 0 校验；见复现步骤",
      "suggestion": "在 42 行前加入 quantity 必须为正整数的校验，失败返回 400"
    }
  ],
  "summary": { "blocker": 0, "major": 1, "minor": 0, "nit": 0 },
  "verdict": "needs-changes",
  "mustClose": ["F-001"],
  "needsClarification": []
}
```

结论取值与触发条件：

| verdict | 触发 |
|---|---|
| `mergeable` | 无 blocker 且无 major（`mustClose` 为空） |
| `needs-changes` | 存在 major，无 blocker |
| `blocked` | 存在任一 blocker |

`review-report.md` 按「blocker → major → minor → nit」排序逐条展开，并附已检查但未发现问题的维度说明。

## 产物与日志

| 类型 | 路径 |
|---|---|
| 审查范围清单 | `ae/review/scope.json` |
| 审查报告（JSON / Markdown） | `ae/review/review-report.json`、`ae/review/review-report.md` |
| 证据附件 | `ae/review/` 下，按发现引用 |
| 过程日志 | `ae/logs/review/` |

## 角色卡调度

| 角色卡 | 职责 | 调度时机 |
|--------|------|----------|
| `references/roles/code-reviewer.md` | 定范围、逐维度检查、取证、分级、出报告 | 每次审查 |

**并行派发**：若宿主支持子代理派发能力，可按维度把审查工作**并行**分派（每维度一份独立上下文），
汇总时统一编号与分级；若不支持，则在当前会话内**顺序**执行同一批维度，产出格式不变。

---

## 安全边界

- 只读代码：不修改业务代码、测试代码与配置
- 不执行 Git 写操作（不提交、不暂存、不切换分支、不推送）
- 不把生产环境数据、令牌、密钥原文写入报告；证据先脱敏
- 不编造命令输出与复现结果；未实际执行的验证不得声称通过
- 不执行破坏性命令（删除、强制推送、迁移、数据订正）
- 不为凑「可合并」结论而降低 blocker / major 的级别

## 完成标准

- [ ] 审查范围已固化为 `ae/review/scope.json`，或已说明「无变更可审」
- [ ] 六个维度都已检查；未发现问题的维度在报告中显式说明
- [ ] 每条发现含齐全字段，证据真实、已脱敏，行号指向实际代码
- [ ] 每条 blocker / major 都给出精确修复点与验证方式（或需求歧义下的最小澄清问题与默认兜底）
- [ ] `ae/review/review-report.json` 与 `ae/review/review-report.md` 已产出，且分级计数、结论与 `mustClose` 一致
- [ ] 报告的 `verdict` 与 `mustClose` 自洽：`mergeable` 时 `mustClose` 为空
