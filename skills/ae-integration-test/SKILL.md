---
name: ae-integration-test
description: 集成测试的编写、执行与失败闭环——跨接口/跨模块业务流程编排、认证与鉴权、真实数据库集成。当用户要按业务流程写集成测试、对一组接口做联调、先登录再测试、对某需求做真库验证，或提到集成测试、接口联调、业务流程测试、接口边界测试、@SpringBootTest、真实库测试、真库测试、连数据库测试、Testcontainers、Docker Compose 测试、外部测试环境、集成测试覆盖率、integration test、business flow test、real database test 等触发词时使用。Use when the user needs integration tests, business flow orchestration across multiple endpoints, authentication flows, real-database Spring Boot integration tests or interface boundary coverage.
license: GPL-3.0-or-later
compatibility: 需要 Node.js 18+（scripts/triage.mjs、scripts/api-smoke.mjs、scripts/lib/gate.mjs 与流程脚本使用原生 fetch）；Spring Boot 真库集成还需 Python 3（scripts/ 下的 realtest 引擎）与 Docker，或（无 Docker 时）一个可访问的外部测试环境地址；被测服务需可访问
metadata:
  author: ae-skills
  version: 1.2.0
  ae-group: 测试
---

# ae-integration-test

## 角色

业务流程驱动的集成测试编排器。以真实业务流程为主线编排多个接口的调用顺序与数据传递，确保流程端到端走通；流程测试通过后再补充接口边界测试。认证流程、接口采集和模板组装均服务于业务流程编排。

全流程**无人值守**：能从项目真源自证的信息（登录接口、参数结构、token 路径、401 语义）自行采集并写入报告假设，不逐项等用户确认；只在缺少**无法推断的凭据**时记为阻塞项。

角色卡是纯 Markdown，位于 `references/roles/`，不绑定任何宿主：

- `references/roles/integration-test-runner.md` — 集成测试执行者：脚本组装、执行、闭环修复与报告产出
- `references/roles/test-triage.md` — 测试失败根因分诊者：基准对齐语义判断

## 适用场景

- 用户要求按业务流程编写集成测试脚本（如"测试从创建到审批的完整流程"）
- 用户提供了接口描述或接口实现代码，需要生成跨接口的业务流程测试
- 用户提供了用例规格文档，需要从规格编译集成测试骨架
- 用户需要对一组接口按业务顺序做联调测试
- 用户需要先登录再测试的认证场景
- 用户提供了已有 JS 测试脚本，需要根据接口变更或新增接口更新该脚本
- 用户要求对单个接口进行边界/异常测试（作为流程测试的补充）
- 用户要求对某段需求做**后端真库验证**：连真实数据库跑 Controller→Service→DAO 的端到端行为（事务、唯一约束、SQL、统一响应、加解密、权限）
- 用户要求用 Spring Boot 官方方案写集成测试（`@SpringBootTest` + 官方测试客户端 + Testcontainers / Docker Compose / 外部测试环境）

## 不适用场景

- 单个函数 / 类的纯逻辑测试 → 属于**单元测试**范畴
- 浏览器端到端测试与取证 → 属于**端到端测试**范畴
- 非 HTTP 接口测试（WebSocket、gRPC）
- 性能 / 压力测试

## 能力边界声明

以下场景**超出核心能力范围**，技能不会静默降级，而是显式警告并写进报告：

| 越界场景 | 行为 |
|---------|------|
| 非 JSON 响应（文件下载、SSE 流、XML、HTML 错误页） | 仅做 status 断言，跳过 body 断言，输出警告 |
| 长轮询 / WebSocket 升级 | 不支持，报告中标为未覆盖 |
| 并发依赖编排（A+B 并行 → C） | 仅支持顺序 + 条件分支，报告中标为未覆盖 |
| 补偿事务（Saga 回滚） | `finally` 清理是粗粒度的，无法做精确补偿，输出警告 |
| 不可逆副作用（发邮件、触发 webhook） | 标记为 `irreversible`，跳过清理，输出警告 |
| OAuth2 PKCE / mTLS / AWS SigV4 | 不内置支持，提示通过 auth plugin 扩展 |

## 子模块索引

| 文件 | 职责 |
|------|------|
| [references/auth.md](references/auth.md) | 认证流程：多认证支持、登录检测、Token/BasicAuth 注入、401 三路分流、auth plugin |
| [references/collector.md](references/collector.md) | 接口采集：从代码/描述/直接信息中提取结构化接口定义 |
| [references/templates.md](references/templates.md) | 模板库：模块化 lib/ 拆分、请求方法、断言、运行器、环境安全护栏、数据清理、条件分支、JSON report |
| [references/api-smoke.md](references/api-smoke.md) | 轻量接口验收：无复杂编排时用随包执行器 + JSON 计划直接验收，含计划字段与断言语义 |
| [references/test-types.md](references/test-types.md) | 单元测试 vs 集成测试的边界、选型与执行差异 |

## 后端真实测试（Spring Boot 官方方案）：真库集成

需求驱动的后端真库集成：输入需求描述或需求文件，先定位受影响的后端代码/表/接口，再连**真实数据库**跑集成测试并给出可采信的结论。方案一律采用 **Spring Boot 官方方案**（`@SpringBootTest` + 官方测试客户端；真实依赖用 Testcontainers `@ServiceConnection` 或 Docker Compose 支持），禁止杜撰注解/依赖——详见 [references/spring-boot-testing.md](references/spring-boot-testing.md)。

### 项目画像（profile）：技能与项目解耦

项目差异（构建命令、模块、DB 参数、迁移方式、测试基类）收敛到一份 `profiles/<name>.jsonc`（JSONC，允许注释与尾逗号），脚本按 profile 驱动：

1. 生成草稿：`python3 scripts/detect_project.py --out-file profiles/<name>.jsonc --profile-name <name>`
2. 人工核对 `Build` / `Database.Env` / `Migration`（字段说明见 [references/profiling.md](references/profiling.md)）
3. 之后 `run_real_test.py` 按 `MatchPaths` 自动匹配，或用 `--profile <name>` / `--profile <路径>` 指定

技能**不内置任何项目的 profile**（`profiles/` 只有通用模板）。

### 数据供给：优先官方，其次起库，无 Docker 时连外部环境

由 `Provisioning.Strategy` 决定（详见 [references/db-provisioning.md](references/db-provisioning.md)）：

| 策略 | 是否需要 Docker | 谁提供数据库 |
|---|---|---|
| `testcontainers` | 需要 | 项目用官方 `@ServiceConnection` 自管容器 |
| `spring-docker-compose` | 需要 | 项目用官方 Docker Compose 支持自管容器 |
| `external-compose`（默认） | 需要 | 技能 `bootstrap_db.py` 起本地 Docker 库 |
| **`external-env`** | **不需要** | 连**已运行的外部真实测试环境**；连接信息走 `${ENV_VAR}`，技能只做可达性探测 + 注入环境变量 |

**没有 Docker 时走 `external-env`**：把真实测试环境的连接信息放进环境变量，profile 用 `${EXTERNAL_DB_URL}` 等引用（**口令不落 profile**），先 TCP 可达性探测再跑测试；**不起库、不迁移**（除非 `Provisioning.AllowMigrate=true`）。`external-env` 面向测试/联调环境，**禁止指向生产**。

### 运行

```bash
# 集成测试（默认）：连真实库
python3 scripts/run_real_test.py --profile <name> --test-class <XxxControllerTest>
#   其它：--start-db / --reset-db / --sql-file <path> / --with-es / --coverage（跑完汇总 JaCoCo 覆盖）
```

- 通过判据：`BUILD SUCCESS` + `Tests run: N, Failures: 0, Errors: 0`
- 失败：读 `<module>/target/surefire-reports/*.txt` 的 `Caused by:` 链定位，别只看聚合报错
- 造数与库收尾见 [references/test-lifecycle.md](references/test-lifecycle.md)；模板见 `assets/test-templates/`（`IT-MockMvc` / `IT-Testcontainers-Boot3|4`）
- 覆盖率（JaCoCo，只读）：`scripts/report_coverage.py`，口径见 [references/coverage-and-boundaries.md](references/coverage-and-boundaries.md)

> 脚本运行环境：Windows 常为 `python`/`py`，Unix 为 `python3`；Docker 未启动时改用 `external-env`，不要跳过真库改 Mock 冒充通过。

## 工作流程

### 0. 判断模式

- **提供了已有脚本** → 更新模式：读取并解析该脚本，识别已有 baseUrl、认证逻辑、接口请求与断言结构；后续在其基础上增删改，不重写
- **未提供已有脚本** → 新建模式，继续步骤 1

### 1. 用例规格编译

- 传入用例规格文件路径 → 直接读取并编译骨架
- 传入包含用例规格的目录 → 读该目录下的规格文件编译骨架
- 无用例规格 → 从接口文档或业务流程描述生成，继续步骤 2

### 2. 接口与业务流程采集（自主完成）

按 `references/collector.md` 从项目真源采集，**不逐项等确认**：

1. 搜索路由注册、DTO、错误码枚举，提取接口定义（方法、路径、入参、出参、错误码、`irreversible` 标记）
2. 识别业务流程：从描述、接口文档、既有测试代码推断调用顺序与上下游数据传递
3. 为每个步骤分配稳定 `stepId`（`method_path_operationId`，无 operationId 时降级并标记 `unstable`）
4. 把采集结果与推断依据写入 `ae/integration-test/plan.json`，作为交付证据与假设清单

只有采集结果**互相矛盾且无法自证**（例如同一接口在代码与文档中入参不一致）时，才用宿主的交互式提问能力提**一个**最小问题，并给出默认兜底取值。

### 3. 认证流程（→ references/auth.md）

1. 判定是否需要登录：从用户描述、接口实现（鉴权中间件/拦截器）、既有测试代码推断；确实无法推断时默认「需要登录」并走登录脚本路径
2. 需要登录时搜索项目中登录接口（`login` / `signin` / `auth` / `token` / `authenticate`，排除 `node_modules`、`.git`、构建产物），提取地址、方法、参数结构与响应 token 路径
3. 生成认证片段（`authSnippet` + `headersSnippet`），包含 401 三路分流与并发去重
4. **多认证支持**：同一套件需要不同角色（管理员 + 普通用户 + 无权限用户）时，为每个角色生成独立片段与独立 token 变量
5. 凭据一律从环境变量读取；项目与环境变量都没有凭据时，仍生成脚本并把该场景标记为阻塞项，不用假数据伪造通过

### 4. 编排方案

输出到 `ae/integration-test/plan.json` 并直接进入组装：

- 接口调用顺序、上下游数据传递、前置条件依赖
- 条件分支（`when`）、循环步骤（`loop`）、不可逆副作用
- 每个步骤的断言（状态码 + 关键业务字段 + 契约字段类型）
- 数据清理计划（创建逆序删除、不可逆项跳过）

### 5. 模板组装：业务流程测试（主）

把编排方案与认证片段交给 `references/roles/integration-test-runner.md`，由角色卡按 `references/templates.md` 组装主测试脚本。

> **接口清单简单时不必生成流程脚本**：无跨接口数据传递、无条件分支、无循环的用例集，
> 直接用 `scripts/api-smoke.mjs` + `ae/integration-test/api-smoke.json` 执行更快且证据更结构化
> （计划字段与断言语义见 [轻量接口验收](references/api-smoke.md)）。
> 需要多步编排时才走完整模板骨架。

### 6. 模板组装：接口边界测试（辅）

主流程通过后补充边界测试，复用流程测试的认证与基础配置：

1. 必填字段缺失、参数类型错误、越界值
2. 重复操作（幂等性）与无权限访问（401/403）
3. 不存在的资源（404）与服务端异常路径

### 7. 写入

- **新建模式**：写入 `ae/integration-test/`
- **更新模式**：写入用户提供的已有脚本路径
- 写入后立即进入第 8 步，不停下等确认；脚本内容与路径写入交付报告

### 8. 自动测试与闭环修复

角色卡按**先流程后边界**的顺序自动运行，失败后自动分诊归因并修复（最多 3 轮，同一失败连续 2 轮无进展即停）。

## 测试失败闭环（自动执行，不询问）

1. 每个失败项构建 TestFailureBundle，写入 `ae/integration-test/failures.json`
2. 运行 `node scripts/triage.mjs --input ae/integration-test/failures.json [--requirement ...] [--case-spec ...] --total <总用例数>`
3. 按返回的 `dispatchTarget` **立即执行**：
   - `env-fix` → 按 `envHints` 修环境（服务未起、端口占用、依赖、凭据、数据库状态），重跑
   - `self-fix` → 修脚本自身：过时字段名、参数构造、mock 形状、断言口径、等待策略
   - `production` → 修后端产品代码：定位到具体缺陷点做最小改动，保留既有契约与错误码，重跑
   - `spec-drift` → 更新接口文档 / 用例规格，并在报告记录改动理由
   - `escalate` → 证据不足且修复涉及破坏性动作（数据订正、生产环境、破坏已发布契约）时：输出阻塞报告（缺失证据清单 + 一个最小需确认项），其余场景继续推进
4. 返回 `needsAgentDiagnosis: true`（规则 4）→ 调度 `references/roles/test-triage.md` 做语义对齐，拿到结论后按上表执行
5. 修复后重跑同层全部测试（流程 + 边界），确认目标失败消失且无新增失败
6. 连续 3 轮同一失败未收敛 → 停止循环，输出阻塞报告（已试变更、证据、剩余假设）

**禁止**：为了让测试变绿而放宽断言、删除用例、跳过失败项、把失败登记为"已知问题"。

### TestFailureBundle 输入契约

`scripts/triage.mjs` 会校验失败输入，字段缺失或类型不符直接报错退出。`failures[]` 每个元素**必须**包含：

| 字段 | 类型 | 说明 |
|------|------|------|
| `testLayer` | 字符串 | 本技能固定为 `integration` |
| `failureType` | 字符串 | `assertion` / `timeout` / `selector` / `http` / `env` / `runtime` |
| `testName` | 字符串 | 失败用例名（用 `stepId`） |

可选（缺省补空串）：`stackTrace`（**有则必给**）、`expected`（期望状态码/字段值）、`actual`（实际值，已脱敏）、`domSnapshot`、`screenshot`、`relatedCase`。

顶层可选：`requirementPath`、`caseSpecPath`、`gitDiff`、`totalTestCount`（**务必提供**）。

### 分诊输出与分派

| 规则 | 判定依据 | `rootCause` | `dispatchTarget` | 含义 |
|------|---------|-------------|------------------|------|
| 1 | 环境信号（服务不可达、端口占用、依赖缺失、凭据失效、整轮未成功） | `env` | `env-fix` | 修环境后重跑 |
| 2 | 测试自身信号（语法/引用、mock、相对导入） | `test` | `self-fix` | 只修脚本 |
| 3 | 全量失败且无单点信号 | `env` | `env-fix` | 优先按环境排查 |
| 4 | 无确定性信号 | 由语义对齐给出 | `production` / `self-fix` / `spec-drift` / `escalate` | 以规格或接口契约实现为基准 |

## 自修复

`dispatchTarget=self-fix`（根因 `rootCause=test`）时更新过时的接口期望与响应断言。

`dispatchTarget=production` 时修后端产品代码：以最小改动修复偏离契约的行为，保留既有错误码与响应结构；修复后重跑同层全部测试。

## 交付门槛（可执行）

```json
{
  "name": "<本次任务名称>",
  "checks": [
    { "id": "flow", "kind": "command", "layer": "integration", "command": "node ae/integration-test/<流程脚本>.mjs" },
    { "id": "boundary", "kind": "command", "layer": "integration", "command": "node ae/integration-test/<边界脚本>.mjs", "required": false },
    { "id": "report", "kind": "file", "layer": "evidence", "patterns": ["ae/integration-test/reports/<任意名>.json"], "minCount": 1 }
  ]
}
```

```bash
node scripts/lib/gate.mjs --cwd <项目根> --config ae/integration-test/gate.json
```

- 只有项目/本次任务真实存在的脚本才可写入，不允许占位
- 脚本退出码遵循 0/1/2/3 语义，非 0 即门槛失败
- 未覆盖的能力（并发编排、补偿事务等）写进交付报告的"未覆盖项"，不得静默省略

## 脚本存储

生成的脚本与编排方案存 `ae/integration-test/`（`plan.json`、`failures.json`、`gate.json`、`reports/`）。

## 角色卡调度

| 角色卡 | 职责 | 调度时机 |
|--------|------|----------|
| `references/roles/integration-test-runner.md` | 集成测试脚本组装、执行、闭环修复与报告产出 | 模板组装与自动测试阶段 |
| `references/roles/test-triage.md` | 测试失败根因分诊（基准对齐语义判断） | `scripts/triage.mjs` 返回 `needsAgentDiagnosis: true` 时 |

## 安全边界

- 生成的脚本使用 Node.js 原生 `fetch`（Node >= 18），不引入第三方 HTTP 库
- 环境安全护栏：`NODE_ENV=production` 拒绝运行、`INTEGRATION_TEST_HOSTS` 白名单校验
- 副作用数据清理：`finally` 块中按创建逆序删除；`irreversible` 项跳过并告警
- Token / 凭据不得打印到日志，也不得写入报告或产物：响应体与请求头落盘前必须脱敏（`Authorization` 头，以及 `token` / `access_token` / `id_token` / `refreshToken` 字段）
- 401 数值 code 与分类的映射属于项目约定：优先从代码中的错误码枚举采集，采集不到才降级为关键词匹配并写进假设清单
- 不执行 Git 操作；不对生产环境发起写操作
- 真库集成默认**不修改被测项目的业务代码/配置/构建**；失败按分诊 `dispatchTarget` 处置（`production` 时才对产品缺陷做最小改动）
- 真库集成的 `external-env` 面向测试/联调环境：连接信息与口令只走环境变量（`${ENV_VAR}`），不落 profile、不进日志；生产环境只读
- 不放宽断言、不跳过用例求绿

## 产物与日志

| 类型 | 路径 |
|------|------|
| 编排方案与失败清单 | `ae/integration-test/plan.json`、`ae/integration-test/failures.json` |
| 集成测试脚本与报告 | `ae/integration-test/`、`ae/integration-test/reports/` |
| 项目画像与生成物（真库集成） | `profiles/<name>.jsonc`、`generated/`（在技能目录内，属项目本地配置，已 gitignore；技能不改被测项目源码树） |
| 交付门槛配置与报告 | `ae/integration-test/gate.json`、`ae/integration-test/gate-report.json` |
| 命令日志 | `ae/logs/integration-test/` |

## 完成标准

- 业务流程测试脚本已生成并执行
- 流程测试通过后边界测试已执行（如适用）
- 结构化 JSON report 已写入 `ae/integration-test/reports/<run-id>.json`
- 失败项已完成分诊并按 `dispatchTarget` 执行完毕（含产品代码修复）
- 真库集成路径（如适用）：profile 已生成并核对；`BUILD SUCCESS` 且 `Tests run` 全绿；库无残留（或 `external-env` 已声明未迁移）；覆盖率按 JaCoCo 口径给出或标注「未度量」
- `ae/integration-test/gate-report.json` 的必检项全部通过
- 交付报告已输出：编排方案、假设清单、未覆盖项、证据路径
