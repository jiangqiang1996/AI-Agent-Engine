# 项目画像（Profile）：适配任意后端项目

技能与项目解耦：所有项目差异放进一份 profile（`profiles/<name>.jsonc`，JSONC：允许 `//` 注释与尾逗号，UTF-8）。脚本（Python 3，仅标准库）读取 profile 驱动构建、起库、迁移与运行。

## 1. 自动探测 + 人工确认（推荐）

```bash
# 打印草稿（或 --out-file profiles/<name>.jsonc 直接落盘）
python3 "<技能目录>/scripts/detect_project.py"
```

`detect_project.py` 启发式扫描：构建工具（Maven/Gradle）、模块、测试框架、`application*.yml` 里的数据源 env 变量、迁移工具（liquibase/flyway）。**探测结果需人工核对**，尤其：

- `Build.Args` 的模块/测试过滤参数；
- `Database.Env` 的变量名与值；
- `Migration` 的启用开关与 changelog。

## 2. Profile 字段

| 分组 | 字段 | 说明 |
|---|---|---|
| 顶层 | `Name` / `MatchPaths` / `WorkDir` | 名称；识别本项目的相对路径（自动匹配用）；构建工作目录 |
| `Build` | `Tool`(`maven`/`gradle`) / `Args` / `DefaultModule` / `Modules` / `TestPattern` | `Args` 模板中用 `{module}`/`{test}` 占位 |
| `Database` | `Engine` / `ComposeFile` / `Image` / `Container` / `Host` / `HostPort` / `InternalPort` / `DataDir` / `Name` / `User` / `Password` / `RootPassword` / `Healthcheck` / `Client` / `DropTemplate` / `Volume` / `Env` | `Engine` 选引擎（`postgres`(默认)/`mysql`/`mariadb`/`mssql`/`oracle`/`opengauss`/`kingbase`/`dm`）；未列字段按引擎表默认；`Container` 默认 **`<profile>-db`**（按 profile 唯一，避免跨 profile 撞名）；`Client` 覆盖增量 SQL 客户端；`Env` 映射应用所需环境变量，其值可写 `${ENV_VAR}` 间接引用（**推荐**：连接信息与口令只放环境变量，profile 保持无密） |
| `Migration` | `Tool` / `EnableEnv` / `ChangelogEnv` / `ChangelogValue` / `SourceDir` / `OverrideFile` / `ChangelogPrefix` / `Note` | `SourceDir`=项目 changelog 目录；`OverrideFile`=生成目标（相对技能目录，建议 `generated/…`），缺失时按数字序自动生成，用 `file:` URL 加载（**不写项目树**） |
| `Increments` | `Dir` / `Glob` | 迁移工具未覆盖的增量 SQL 位置 |
| `Elasticsearch` | `Optional` / `Container` / `Image` / `HostPort` / `EnvUris` / `UrisValue` | 可选依赖 |
| 其他 | `TestBase` / `Isolation` | 测试基类名；隔离方式（`transactional-rollback`/`explicit-cleanup`） |
| `Provisioning` | `Strategy` / `Probe` / `AllowMigrate` | 集成测试依赖来源：`external-compose`（技能起库，默认）/ `testcontainers`（官方 `@ServiceConnection`）/ `spring-docker-compose`（官方 Docker Compose 支持）/ **`external-env`（无 Docker：连已运行的真实环境）**。`Probe`（external-env，默认 true）先做 TCP 可达性探测；`AllowMigrate`（默认 false）才允许对该环境跑迁移 |
| `Coverage`（可选） | `Tool` / `Report` / `MinLine` / `MinBranch` | 覆盖率（官方 JaCoCo）。`Report` 为空则自动发现 `target/site/jacoco/...` 或 `build/reports/jacoco/...`；`MinLine`/`MinBranch` 为门禁。技能**只读报告**，不改项目构建 |

## 3. 复用的脚本（全部支持 `--profile`）

| 脚本 | 用途 |
|---|---|
| `bootstrap_db.py [--with-es] [--reset]` | 起库（按 profile 注入 compose 变量），等待 healthy |
| `run_real_test.py --test-class <C> [--mode unit\|integration] [--module M] [--start-db] [--reset-db] [--with-es] [--sql-file p]` | 设环境变量 + 按 `Build.Args` 运行测试；`integration`（默认）连真库，`unit` 跳过起库/迁移 |
| `apply_sql_file.py --sql-file <p> [--drop-first t1,t2]` | 应用增量 SQL（`docker cp` + `psql -f`） |
| `reset_test_db.py [--with-es]` | `down -v` + 重建，回到干净基线 |
| `regenerate_liquibase_master.py` | 生成数字序 Liquibase master（规避 `includeAll` 字母序） |
| `detect_project.py [--out-file p] [--profile-name n]` | 探测并生成草稿 profile |

## 4. 其他技术栈适配要点

本技能一等支持 **Maven/Gradle + Spring Boot**；数据库**多引擎**（PostgreSQL / MySQL / MariaDB / SQL Server / Oracle / openGauss / Kingbase / DM）通过 `Database.Engine` 切换；其余栈通过 profile + 少量扩展实现：

- **其他构建工具**：在 `scripts/lib/profile.py` 的 `resolve_build_executable` 增加 `Tool` 分支；`Build.Args` 用占位符表达（如 Gradle `["test","--tests","{test}"]`）。
- **其他数据库**：设 `Database.Engine`（或用 `Image`/`InternalPort`/`DataDir`/`Healthcheck`/`Client`/`DropTemplate` 覆盖内置引擎表）即可，compose 无需改（`${RT_DB_*}` 由脚本注入）。应用侧 `Database.Env.UrlValue` 的 JDBC 前缀与 SQL 语法按引擎调整。
- **其他测试框架**（pytest/Go 等）：`Build.Tool` 可扩展为自定义命令；`TestPattern` 仅用于发现与报告。真实库/迁移/清理的**规范与流程不变**。
- **迁移工具**：
  - Flyway：`Migration.Tool='flyway'`，用应用自身的 `SPRING_FLYWAY_ENABLED` 等开关即可，通常无需 override。
  - 纯 SQL/自建表：`Tool='none'`，用 `Increments` + `apply_sql_file.py` 或在应用启动时执行。
- **无测试基类**：`TestBase=''`；在 `test-design.md` 选择对应语言的测试组织方式。

## 5. profile 从哪来

技能**不内置任何项目的 profile**（`profiles/` 只有通用模板），避免把某个仓库的环境/结构带进技能：

1. 生成草稿：`python3 scripts/detect_project.py --out-file profiles/<name>.jsonc --profile-name <name>`；
2. 按 §2 人工核对/补全 `Build`、`Database.Env`、`Migration` 等项目相关项；
3. 之后 `run_real_test.py` 按 `MatchPaths` 自动匹配，或用 `--profile <name>` / `--profile <路径>` 指定。

> 生成的 `profiles/*.jsonc` 属于**本项目配置**：若技能要跨仓库复用，建议 `.gitignore` 忽略它们，只保留 `profile.template.jsonc`（技能自带 `.gitignore` 已如此设定）。
