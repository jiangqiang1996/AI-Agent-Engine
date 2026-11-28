---
name: ae-unit-test
description: 单元测试的生成、执行、覆盖率门禁与失败闭环——单个函数/类/组件的纯逻辑、分支与边界测试，默认测后端，明确要求时才测前端组件。当用户要为某文件/目录补单元测试、提供用例规格、要求覆盖率达标、修复失败的单测，或提到单元测试、单测、unit test、pytest、JVM 单元测试、JUnit、JUnit5、Mockito、MockMvc、测试切片、@WebMvcTest、@DataJpaTest、@MockitoBean、Spring Boot 单元测试、Vitest、Jest、Testing Library、JaCoCo、覆盖率门禁、mock 单测 等触发词时使用。Use when the user needs unit tests generated, executed or analysed for coverage, or expects failing unit tests to be automatically diagnosed and fixed.
license: GPL-3.0-or-later
compatibility: 需要 Node.js 18+（scripts/triage.mjs 与 scripts/lib/gate.mjs）；后端 Spring Boot 单元测试的引擎脚本需要 Python 3（仅标准库，用于项目画像探测与运行）；测试框架由被测项目的既有技术栈决定
metadata:
  author: ae-skills
  version: 1.2.0
  ae-group: 测试
---

# ae-unit-test

## 角色

单元测试生成、执行与治理器。默认为后端单元测试；当用户明确要求测试前端时，路由到前端组件逻辑测试。根据输入的代码文件或目录，生成单元测试骨架并执行，分析覆盖率。失败时自动归因并闭环修复。

后端单元测试一律采用 **Spring Boot 官方方案**（JUnit 5 + Mockito / 官方测试切片），真实库不参与；真实数据库相关的集成验证属于**集成测试**范畴。

全流程**无人值守**：失败后直接分诊、直接修复、直接回归，不把决定权交回用户。

角色卡是纯 Markdown，位于 `references/roles/`，不绑定任何宿主：

- `references/roles/unit-test-runner.md` — 单元测试执行者：骨架生成、执行、覆盖率与闭环修复
- `references/roles/test-triage.md` — 测试失败根因分诊者：基准对齐语义判断

## 适用场景

- 用户要求为指定代码文件或目录生成单元测试
- 用户提供了用例规格文档，需要从规格编译测试骨架
- 用户要求执行已有单元测试并分析覆盖率、要求覆盖率达标
- 用户要求修复失败的单元测试
- 用户明确要求为前端组件/hooks/工具函数生成单元测试（组件渲染、props/状态、事件处理、状态机转换等纯逻辑测试）
- 用户要求为后端 Spring Boot 的类/方法补单元测试或用测试切片做窄范围验证

## 不适用场景

- 跨接口、跨模块、含真实数据库的真实依赖集成测试 → 属于**集成测试**范畴
- 浏览器端到端测试与取证 → 属于**端到端测试**范畴
- 以 UI 行为或视觉为主的功能修复 → 属于**前端**范畴（修复模式）
- 接口契约、数据层与业务逻辑的整体实现 → 属于**后端**范畴

## scope 判定

| scope 值 | 触发条件 | 行为 |
|----------|---------|------|
| `backend`（默认） | 用户未提及前端，或显式指定 `scope=backend`，或说明"仅测试后端" | 仅后端单元测试 |
| `frontend` | 用户明确要求测试前端（如"测试前端组件"、`scope=frontend`） | 前端组件逻辑测试 |
| `all` | 用户要求前后端都测（如"前后端都测"、`scope=all`） | 后端 + 前端 |

**默认不测试前端**，除非用户明确要求。不自动检测前端代码并切换行为。

## 执行流程

1. 解析输入：代码文件/目录路径 + 可选用例规格路径 + scope 判定
2. 技术栈路由：检测项目语言和测试框架
   - 后端：JS/TS → Vitest；**Java / Spring Boot → JUnit 5 + Mockito（或官方测试切片），并用随包引擎运行**；Python → pytest；Go → Go test；Rust → Rust test
   - 前端（仅 scope 包含 frontend 时）：优先复用项目已配置框架（检测 `package.json` 中 Vitest/Jest + `@testing-library/*`）；无配置时按框架默认推荐：React → Vitest + @testing-library/react + jsdom；Vue → Vitest + @testing-library/vue + happy-dom；Angular → Jest + jest-preset-angular + jsdom；Svelte → Vitest + @testing-library/svelte + jsdom
3. **基线**：先跑同范围既有用例，记录总数、通过/失败清单与覆盖率现状；已有失败与本次任务分开记账
4. 编译测试骨架：
   - 传入用例规格路径 → 直接读取规格编译骨架
   - 无规格 → 从代码结构推断测试点（后端：公共函数、类方法、分支逻辑、边界值、异常路径；前端：组件 props/emits/slots、事件处理、hooks、状态机转换、条件渲染）
5. 生成测试文件到项目自身测试目录（如 `tests/`、`src/test/`），沿用既有命名与目录分层
6. **执行**同范围全部用例（不只新生成的），采集覆盖率
7. **失败闭环**（见下）：分诊 → 修复 → 重跑，最多 3 轮
8. **门槛**：写 `ae/unit-test/gate.json` 并跑 `scripts/lib/gate.mjs`，覆盖率达到项目约定或本技能默认口径才算交付
9. 输出结果

## 后端真实测试（Spring Boot 官方方案）：单元模式

后端单元测试采用 Spring Boot 官方方案，**禁止杜撰注解/依赖**——入口、坐标、注解与版本差异见 [references/spring-boot-testing.md](references/spring-boot-testing.md)。

### 项目画像（profile）：技能与项目解耦

项目差异（构建命令、模块、测试基类）收敛到 `profiles/<name>.jsonc`（JSONC，允许注释与尾逗号），脚本按 profile 驱动：

1. 生成草稿：`python3 scripts/detect_project.py --out-file profiles/<name>.jsonc --profile-name <name>`
2. 人工核对 `Build` / `TestBase`（字段说明见 [references/profiling.md](references/profiling.md)）
3. 之后 `run_real_test.py` 按 `MatchPaths` 自动匹配，或用 `--profile <name>` / `--profile <路径>` 指定

技能**不内置任何项目的 profile**（`profiles/` 只有通用模板）。

### 单元模式运行（不起库、不迁移）

```bash
python3 scripts/run_real_test.py --mode unit --module <module> --test-class <XxxServiceImplTest>
#   指定模块（默认取 profile 的 UnitDefaultModule）；--coverage 跑完汇总 JaCoCo 覆盖
```

- 单元模式**不注入 DB/迁移环境变量、不起容器**；依赖全部 Mock/Stub 隔离
- 写法：JUnit 5 + Mockito（`@ExtendWith(MockitoExtension.class)`）；需要上下文时用 `@MockitoBean`/`@MockitoSpyBean` 或测试切片（`@WebMvcTest`/`@DataJpaTest`）
- 模板见 `assets/test-templates/`（`Unit-Mockito` / `Slice-Web-Boot3|4`）；粒度与边界见 [references/test-granularity.md](references/test-granularity.md) 与 [references/coverage-and-boundaries.md](references/coverage-and-boundaries.md)
- 单元 vs 集成的边界与选型见 [references/test-types.md](references/test-types.md)；需求 → 代码/接口定位见 [references/requirement-mapping.md](references/requirement-mapping.md)

> 真实数据库相关的用例（事务、唯一约束、SQL、跨层接线）属于**集成测试**范畴，本技能不承担；脚本的 `--mode integration` 不在本技能入口内。

## 测试失败闭环（自动执行，不询问）

失败后：

1. 每个失败项构建 TestFailureBundle（字段见下），写入 `ae/unit-test/failures.json`
2. 运行 `node scripts/triage.mjs --input ae/unit-test/failures.json [--requirement <需求规格>] [--case-spec <用例规格>] --total <总用例数>`
3. 按返回的 `dispatchTarget` **立即执行**，不等确认：
   - `env-fix` → 按 `envHints` 修环境（服务/依赖/端口/凭据/运行器配置），重跑
   - `self-fix` → 修测试代码本身（断言 / mock / 期望值 / 导入路径 / 等待策略），不改产品行为
   - `production` → 修产品代码缺陷：定位到最小改动点，补防御，重跑；修产品代码时必须同时确认契约与错误码未被削弱
   - `spec-drift` → 修正基准文档使其与当前需求一致，并在报告里记录改动理由
   - `escalate` → 只出现在证据不足且改动产品代码存在不可逆风险时：输出阻塞报告（缺失证据清单 + 一个最小需确认项），其余项继续推进
4. `scripts/triage.mjs` 返回 `needsAgentDiagnosis: true`（规则 4）→ 调度 `references/roles/test-triage.md` 做语义对齐，拿到 `rootCause` + `dispatchTarget` 后按上表执行；`baseline=implementation` 时以同层既有测试、接口契约与错误码定义为准，禁止只凭当前断言反推正确性
5. 修复后重跑**同层全部**用例，确认目标失败消失且无新增失败
6. 连续 3 轮同一失败未收敛 → 停止循环，输出阻塞报告（已试变更、证据、剩余假设）

**禁止**：为了让测试变绿而放宽断言、删除用例、`skip`/`fixme` 掉失败项、把失败登记为"已知问题"。确有必要跳过时必须附原因与跟踪项，且不计入通过率。

### TestFailureBundle 输入契约

`scripts/triage.mjs` 会校验失败输入，字段缺失或类型不符直接报错退出。`failures[]` 每个元素**必须**包含：

| 字段 | 类型 | 说明 |
|------|------|------|
| `testLayer` | 字符串 | `unit` / `integration` / `e2e` |
| `failureType` | 字符串 | `assertion` / `timeout` / `selector` / `http` / `env` / `runtime` |
| `testName` | 字符串 | 失败用例名 |

可选（缺省补空串）：`stackTrace`（**有则必给**，环境与测试自身的归因都依赖它）、`expected`、`actual`、`domSnapshot`、`screenshot`、`relatedCase`。

顶层可选：`requirementPath`、`caseSpecPath`、`gitDiff`、`totalTestCount`（**务必提供**，全量失败判定依赖它）。

### 分诊输出与分派

| 规则 | 判定依据 | `rootCause` | `dispatchTarget` | 含义 |
|------|---------|-------------|------------------|------|
| 1 | 环境信号（服务不可达、端口占用、依赖缺失、浏览器/凭据缺失、整轮未成功） | `env` | `env-fix` | 修环境后重跑 |
| 2 | 测试自身信号（语法/引用、定位器、等待、mock、相对导入） | `test` | `self-fix` | 只修测试代码 |
| 3 | 全量失败且无单点信号 | `env` | `env-fix` | 优先按环境排查 |
| 4 | 无确定性信号 | 由语义对齐给出 | `production` / `self-fix` / `spec-drift` / `escalate` | 以规格或实现契约为基准 |

规则 1 优先于规则 2：环境信号与测试信号同时出现时先修环境，避免在坏环境上改测试。

## 覆盖率门禁

- 优先使用项目既有覆盖率脚本与阈值（`vitest --coverage`、`jest --coverage`、`pytest --cov`、JaCoCo 等），不得擅自降低项目阈值
- 项目没有阈值时采用本技能默认口径：**改动文件行覆盖率 ≥ 80%**、**分支覆盖率 ≥ 70%**
- Spring Boot 项目已配 JaCoCo 时，用 `scripts/report_coverage.py`（只读）汇总 `target/site/jacoco/...` 的**分支覆盖**并与基线比对；未配置则报告标「未度量」，**不擅自改项目构建**
- 覆盖率不达标时继续补用例或补分支，不允许通过排除文件、改 `coverage.include`、跳过分支来达标
- 覆盖率报告与阈值判定结论写入 `ae/unit-test/gate.json` 的检查项与交付报告

## 交付门槛（可执行）

```json
{
  "name": "<本次任务名称>",
  "checks": [
    { "id": "unit", "kind": "command", "layer": "unit", "command": "<项目单元测试命令>" },
    { "id": "coverage", "kind": "command", "layer": "coverage", "command": "<项目覆盖率命令，含阈值>" },
    { "id": "coverage-report", "kind": "file", "layer": "evidence", "patterns": ["coverage/<任意名>", "coverage/<任意名>/<任意名>"], "minCount": 1 }
  ]
}
```

```bash
node scripts/lib/gate.mjs --cwd <项目根> --config ae/unit-test/gate.json
```

- 命令必须真实存在，不允许占位
- 项目覆盖率工具输出目录不同时按实际路径填 `patterns`
- 只有 `required: false` 的检查项失败才可降级为告警

## 自修复

`dispatchTarget=self-fix`（根因 `rootCause=test`）时修复测试代码的断言 / mock / 期望值 / 等待策略。

`dispatchTarget=production`（根因 `production`）时修产品代码：以最小改动修复偏离基准的行为，保留既有契约与错误码；修复后必须重跑同层全部用例。

## 脚本存储

使用项目自身测试目录（如 `tests/`、`src/test/`），不额外指定 AE 管理目录。分诊输入、门槛配置与报告写入 `ae/unit-test/`。

## 角色卡调度

| 角色卡 | 职责 | 调度时机 |
|--------|------|----------|
| `references/roles/unit-test-runner.md` | 单元测试骨架生成、执行、覆盖率与闭环修复 | 骨架编译、执行与覆盖率阶段 |
| `references/roles/test-triage.md` | 测试失败根因分诊（基准对齐语义判断） | `scripts/triage.mjs` 返回 `needsAgentDiagnosis: true` 时 |

**并行派发**：若宿主支持子代理派发能力，将上述角色卡并行分派，每卡一份独立上下文；若不支持，则在当前会话内顺序执行同一批角色卡，产出格式不变。

## 安全边界

- **默认只生成与修改测试代码**；只有分诊给出 `dispatchTarget=production` 时才允许改产品代码，且必须是能指出具体缺陷的最小改动
- 不执行 Git 操作
- 不启动服务或真实浏览器；前端测试使用 jsdom/happy-dom 等模拟 DOM 环境
- 不连真实数据库（真实库集成属**集成测试**范畴）；不向外部服务上传覆盖率数据或测试产物
- 不放宽断言、不跳过用例、不改覆盖率口径求绿

## 产物与日志

| 类型 | 路径 |
|------|------|
| 失败清单与分诊输入 | `ae/unit-test/failures.json` |
| 项目画像与生成物 | `profiles/<name>.jsonc`、`generated/`（在技能目录内，属项目本地配置，已 gitignore） |
| 交付门槛配置与报告 | `ae/unit-test/gate.json`、`ae/unit-test/gate-report.json` |
| 命令日志 | `ae/logs/unit-test/` |

## 完成标准

- 测试文件已生成到项目测试目录，且沿用既有命名与分层
- 同范围全部用例已执行并输出结果，目标失败全部消除且无新增失败
- 覆盖率已分析并达到项目阈值或本技能默认口径（JaCoCo 项目给出分支覆盖或标注「未度量」）
- 失败项已完成分诊，且按 `dispatchTarget` 执行完毕（含产品代码修复）
- `ae/unit-test/gate-report.json` 的必检项全部通过

## 用例规格入口

有用例规格时，按以下优先级定位：

1. 直接传入用例规格文件路径 → 直接读取
2. 传入包含用例规格的目录 → 读取该目录下的用例规格文件

前端测试从用例规格的以下章节编译骨架：组件单元测试、交互行为测试、UI 状态机用例、无障碍测试。

后端测试从 API 端点测试、服务层测试等章节编译骨架。
