# 单元测试 vs 集成测试（Spring Boot 官方方案）

本文件对比**单元测试与集成测试**的边界、选型与执行差异，供在技能内直接判定模式；拿不准时才使用宿主的交互式提问能力确认。所有写法以 Spring Boot 官方文档为准（见 `spring-boot-testing.md`），**不得杜撰**。

## 1. 官方口径下的差异

| 维度 | 单元测试（Unit） | 集成测试（Integration） |
|---|---|---|
| 验证范围 | 单个类/方法逻辑；或用**测试切片**窄范围（仅 Web/JPA/JSON 等） | 全应用上下文（`@SpringBootTest`）：接口→Service→DAO→真实 DB |
| 官方机制 | JUnit 5 + Mockito（`@ExtendWith(MockitoExtension.class)`）；需要上下文时用 `@MockitoBean`/`@MockitoSpyBean` 或测试切片 | `@SpringBootTest` + 官方测试客户端（`MockMvc`/`MockMvcTester`/`RestTestClient`/`WebTestClient`） |
| 依赖处理 | Mock/Stub，不连真实外部服务 | 真实依赖：Testcontainers（`@ServiceConnection`）或 Docker Compose 支持 |
| 是否需要容器/DB | 否 | 是（由官方方案或外部 compose 提供） |
| 运行速度 | 毫秒~秒；切片比全上下文快 | 秒~分钟（上下文启动 + 容器启动 + 迁移） |
| 主要验证点 | 分支/边界/算法/参数处理/异常 | 接线装配、事务、SQL/唯一约束、序列化、统一响应、加解密、权限、端到端 |
| 典型示例 | `XxxServiceImplTest`（Mockito） | `XxxControllerTest`（`@SpringBootTest` + `MockMvc`，连真库） |

## 2. 怎么选

- **纯逻辑/分支/边界** → 单元测试（JUnit + Mockito）。
- **只想验一层且要真上下文装配** → 官方**测试切片**（`@WebMvcTest`/`@DataJpaTest`…），比全上下文快。
- **落库/事务/SQL/接口契约/加解密/权限/跨层** → **集成测试**（`@SpringBootTest`）。
- **信心最足** → 两者都要：集成测主路径与真实接线，单元/切片测分支边界。

## 3. 集成测试的依赖来源：优先官方方案

| 方案 | 何时用 | 关键点（官方） |
|---|---|---|
| **Testcontainers** | 项目已引入 `spring-boot-testcontainers` | `@Testcontainers`+`@Container`+`@ServiceConnection`；推荐容器声明为 Spring Bean 或 `@ImportTestcontainers`（上下文缓存安全） |
| **Docker Compose 支持** | 项目已引入 `spring-boot-docker-compose` | 直接读 `compose.yml` 起容器；测试需 `spring.docker.compose.skip.in-tests=false` |
| **外部 compose（本技能兜底）** | 有 Docker、但项目未引入上述依赖 | 本技能 `bootstrap_db.py` 起库 + 注入 `DATASOURCE_*`，`run_real_test.py` 跑测试 |
| **外部环境（`external-env`，无 Docker）** | 本机无 Docker，但有已运行的真实测试环境 | 连接信息走 `${ENV_VAR}`，技能只做 TCP 可达性探测 + 注入环境变量；不起库、不迁移（除非 `AllowMigrate`） |

对应 profile 的 `Provisioning.Strategy`：`testcontainers` / `spring-docker-compose` / `external-compose` / `external-env`。**能官方就官方，没有 Docker 就指向外部真实环境，具备 Docker 则兜底起库**；选哪个都要在报告里说明。细节见 `db-provisioning.md`。

## 4. 技能如何执行两种模式（`--mode`）

`scripts/run_real_test.py --mode unit|integration`（默认 `integration`）：

| | `--mode unit` | `--mode integration` |
|---|---|---|
| 起库/迁移/增量 SQL | **跳过** | 按 `Provisioning.Strategy`：`external-compose` 才由技能起库；`testcontainers`/`spring-docker-compose` 由应用/测试自管；`external-env` 不起库、不迁移 |
| 环境变量 | 不注入 DB/迁移变量 | `external-compose` 注入 `Database.Env`+`Migration`；`external-env` 只注入 `Database.Env`（`AllowMigrate=true` 才注入 `Migration`）；官方方案不注入（`@ServiceConnection` 覆盖） |
| 构建参数 | `Build.UnitArgs`（缺省 `Build.Args`） | `Build.IntegrationArgs`（缺省 `Build.Args`） |
| 造数与库收尾 | 无 | 按 `test-lifecycle.md`（官方容器方案由框架管理生命周期，仍需数据清理） |
| DoD | 全绿 + 无外部依赖 + 未改业务代码 | 全绿 + 库无残留 + 收尾声明 + 未改业务代码 |

## 5. 编写要点

- 单元测试：Mock 隔离外部依赖，断言返回值/异常/交互；分支边界用参数化（`test-granularity.md`）。
- 集成测试：用官方测试客户端 + `@ServiceConnection`/Docker Compose；详细模板与注解见 `spring-boot-testing.md` 与 `test-design.md`。
- 两者都要遵循"一方法一规则"的细粒度规范。
