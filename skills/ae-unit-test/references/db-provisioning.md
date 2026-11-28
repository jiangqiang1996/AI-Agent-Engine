# 数据库供应与迁移初始化（通用）

## 1. 目标

用**真实数据库**跑集成测试，schema 由项目的迁移方式或增量脚本建好。连接参数来自 **profile**，本文件只讲方法与坑。

供给策略由 `Provisioning.Strategy` 决定（`references/profiling.md`）：

| 策略 | 是否需要 Docker | 谁提供数据库 |
|---|---|---|
| `external-compose`（默认） | 需要 | 本技能起本地 Docker 库 |
| `testcontainers` | 需要 | 项目用官方 `@ServiceConnection` 自管容器 |
| `spring-docker-compose` | 需要 | 项目用官方 Docker Compose 支持自管容器 |
| **`external-env`** | **不需要** | 连**已运行的外部真实环境**（测试库/联调环境），技能只注入连接信息 |

**无 Docker 时优先走 `external-env`**：把真实测试环境的连接信息放进环境变量，profile 用 `${ENV_VAR}` 引用（见 §9），技能只做可达性探测 + 注入环境变量 + 跑测试，**不起库、不迁移**（除非 `Provisioning.AllowMigrate=true`）。

## 2. 起库（Docker Compose）

技能自带通用 `assets/docker-compose.test-deps.yml`（**引擎无关**：单个 `db` 服务，用 `${RT_DB_*}` / `${RT_ES_*}` 占位），由 profile 的 `Database.Engine` 驱动脚本注入：

```bash
python3 "<技能目录>/scripts/bootstrap_db.py" --profile <name>
# 需要 ES：--with-es；干净重置：--reset
```

- **支持引擎**（`Database.Engine`，含别名）：`postgres`(默认) · `mysql` · `mariadb` · `mssql` · `oracle` · `opengauss` · `kingbase` · `dm`。镜像/内部端口/数据目录/健康检查/SQL 客户端取自 `scripts/lib/profile.py` 的引擎表，均可被 profile 覆盖。
- **不要用 `docker run -e`**：本环境沙箱会拦截命令行 `-e` 环境变量赋值；`docker compose` 的 `environment:` 不受影响。
- 就绪判定：`docker inspect --format "{{.State.Health.Status}}" <container>` 为 `healthy`（`wait_container_healthy` 也接受 `running`）。
- 端口：`HostPort:InternalPort`；`InternalPort` 按引擎默认（PG 5432 / MySQL·MariaDB 3306 / MSSQL 1433 / Oracle 1521 / Kingbase 54321 / DM 5236），`HostPort` 由 profile 指定（默认 15432）。冲突则改 `HostPort` 并同步 `Database.Env.UrlValue`。
- **profile 隔离**：脚本按 profile 名设置 `COMPOSE_PROJECT_NAME`，且容器名默认 `<profile>-db`（可用 `Database.Container` 覆盖）——不同 profile（**含相同引擎**）各自独立成 compose 项目且容器名唯一，**互不重建/撞名**。
- **数据卷按 profile 隔离**：卷名取 `${RT_DB_VOLUME}`（默认 `<Container>-data`，可用 `Database.Volume` 覆盖）。**不要共用卷**：各引擎的初始化环境变量（`POSTGRES_*`/`MYSQL_*`/…）只在**首次初始化**生效，共用旧卷会沿用旧设置，切换后报认证/连接错误。
- **引擎覆盖**（可选字段）：`Database.Image` / `InternalPort` / `DataDir` / `RootPassword` / `Healthcheck`（在容器内执行，必须用**字面量**而非 shell 变量）/ `Client`（应用增量 SQL 用的客户端命令行，占位符见 §4）/ `DropTemplate`（`--drop-first` 语句模板）。

## 3. 迁移初始化（schema 从哪来）

profile 的 `Migration` 决定：

| 方式 | 做法 |
|---|---|
| 应用自带迁移（推荐） | 置 `EnableEnv=true`（如 `SPRING_LIQUIBASE_ENABLED`）；应用启动测试时建表。表建好后迁移幂等 |
| 覆盖 changelog | `Migration.SourceDir`（项目 changelog 目录）+ `OverrideFile`（生成目标，建议 `generated/<profile>-master.yaml`）；运行时若缺失按**数字序**自动生成，用 `SPRING_LIQUIBASE_CHANGE_LOG=file:<abs>` 加载，**不写项目源码树** |
| Flyway | `Tool='flyway'`，用应用自身开关即可 |
| 纯 SQL/无工具 | `Tool='none'`，用 `Increments` + `apply_sql_file.py`，或应用启动时执行 |

**`includeAll` 字母序陷阱（通用模式）**：Liquibase 的 `includeAll` 按文件名字符串排序，`v1.2.0-10` 会排在 `v1.2.0-2` 前，导致"后置变更集引用尚未创建的表"，全新建库失败。解法：生成一份**数字序显式 include** 的 master 并用 `file:` 加载：

```bash
python3 "<技能目录>/scripts/regenerate_liquibase_master.py" --profile <name>
```
（脚本会解析 `v<major>.<minor>.<patch>-<index>.yaml` 并按 `(major,minor,patch,index)` 排序，同时提示字母序≠数字序。）

> `include` 里若用相对路径可能报 `file ... not found`；一律写全限定 `classpath:db/...`。

## 4. 迁移工具未覆盖的增量 SQL

项目里常有"变更集之外"的增量脚本（新功能手工 SQL）。用：

```bash
python3 "<技能目录>/scripts/apply_sql_file.py" --profile <name> --sql-file <相对仓库根的路径>
# 非幂等脚本重跑前可 --drop-first t1,t2
```

- **引擎无关的客户端**：脚本把 SQL 写入本地临时文件 → `docker cp` 进容器 → 用引擎对应客户端执行（PG `psql -f`、MySQL `mysql < file`、MSSQL `sqlcmd -i`、Oracle `sqlplus @file`…）。**不要经 shell/管道传内容**：会损坏编码（中文变 `???`，报 `syntax error at or near "???"`）。
- `Client` 占位符：`{user}` `{password}` `{name}` `{file}` `{host}` `{port}`；`--drop-first t1,t2` 用 `DropTemplate`（如 PG `DROP TABLE IF EXISTS {tables} CASCADE;`、MySQL 包一层 `SET FOREIGN_KEY_CHECKS=0/1`）。
- `CREATE TABLE` 类脚本通常**不幂等**；重跑先删对象或 `reset_test_db.py`。
- 种子数据（登录/角色基线）宜用幂等 SQL（`WHERE NOT EXISTS` / `ON CONFLICT DO NOTHING`）。

## 5. Elasticsearch（可选）

- 仅搜索类用例真正依赖 ES；多数 Controller 测试不需要即可通过。
- 起本地 ES：`bootstrap_db.py --with-es`，并设 `ES_URIS`（profile 的 `Elasticsearch`）。本地 ES 关闭安全，账号密码被忽略。
- 依赖内网 ES/ZOS 且无法本地替代的用例：报告标"未覆盖"，不要伪造通过。

## 6. 手工等价命令（以 profile 值代入）

```bash
# 起库（手工等价较繁琐：需自行提供 RT_DB_* 与 COMPOSE_PROJECT_NAME=<profile>）
# 脚本 bootstrap_db.py 会自动注入，故一般直接用它；等价形式：
COMPOSE_PROJECT_NAME=<profile> RT_DB_IMAGE=<image> RT_DB_CONTAINER=<name> \
  RT_DB_USER=<user> RT_DB_PASSWORD=<pass> RT_DB_NAME=<db> RT_DB_PORT=<hostPort> \
  RT_DB_INTERNAL_PORT=<containerPort> RT_DB_DATA_DIR=<dataDir> RT_DB_HEALTHCHECK='<check>' \
  docker compose -f "<技能目录>/assets/docker-compose.test-deps.yml" up -d
# 应用侧环境变量（示例值；引擎不同则 URL 前缀不同，如 jdbc:mysql://...；Unix export，Windows PowerShell $env:NAME='...'）
export DATASOURCE_URL='jdbc:postgresql://localhost:15432/<db>'
export DATASOURCE_USERNAME='<user>'
export DATASOURCE_PASSWORD='<pass>'
export SPRING_LIQUIBASE_ENABLED='true'
export SPRING_LIQUIBASE_CHANGE_LOG='file:<abs path to skill override master>'
# 运行
cd <WorkDir>
mvn -pl <module> -am test -Dtest=<Class> -Dsurefire.failIfNoSpecifiedTests=false
```

## 7. 收尾与重置

- 默认 `docker compose -f <compose> stop`：保留数据卷与已迁移 schema，下次秒起。
- 干净基线：`scripts/reset_test_db.py --profile <name>`（`down -v` + 重建）。
- 彻底清理：`docker compose -f <compose> down -v`。
- 测试数据如何隔离/清理/校验见 `test-lifecycle.md`。

## 8. 踩坑记录

| 现象 | 根因 | 处置 |
|---|---|---|
| `docker run -e` → `拒绝访问/failed to spawn` | 沙箱拦截 `-e` | 用 compose |
| Liquibase `relation ... does not exist`（全新库） | `includeAll` 字母序 | 数字序 master + `file:` 加载 |
| `include` 相对路径 not found | 未按 master 目录解析 | 全限定 `classpath:` |
| psql 中文 SQL `"???"` | 经 shell/管道传参损坏编码 | `docker cp` + `psql -f` |
| `python3` / `python` 命令找不到 | 平台差异（Windows 常为 `python`/`py`） | 换成 `python` 或 `py`；其余不变 |
| `spring-docker-compose` / 换 profile/引擎后 `password authentication failed` | 多 profile 共用同一数据卷；各引擎初始化 env 只在首启生效 | 数据卷按容器名隔离（`${RT_DB_VOLUME}`），或先 `reset_test_db.py` / `down -v` |
| `up` 报 `container name is already in use`（换过 compose 服务名/引擎） | 旧服务容器成了 orphan | 技能已加 `--remove-orphans`；手动 `docker rm -f <container>` 亦可 |

> 需要完整可运行示例时：用 `detect_project.py` 针对当前仓库生成 profile，再按上文起库/迁移。

## 9. 无 Docker：连接外部真实环境（`external-env`）

没有 Docker（或不允许起容器）时，直接把测试指向**已运行的真实环境**：

1. `Provisioning.Strategy` 设为 `"external-env"`。
2. 连接信息只放环境变量，profile 用 `${...}` 引用，**不落明文口令**：

```jsonc
"Database": {
  "Host": "test-db.internal",
  "HostPort": 5432,
  "Env": {
    "Url": "DATASOURCE_URL", "UrlValue": "${EXTERNAL_DB_URL}",
    "Username": "DATASOURCE_USERNAME", "UsernameValue": "${EXTERNAL_DB_USER}",
    "Password": "DATASOURCE_PASSWORD", "PasswordValue": "${EXTERNAL_DB_PASSWORD}"
  }
},
"Provisioning": { "Strategy": "external-env", "Probe": true }
```

```bash
# bash
export EXTERNAL_DB_URL='jdbc:postgresql://test-db.internal:5432/app_test'
export EXTERNAL_DB_USER='app' EXTERNAL_DB_PASSWORD='******'
python3 "<技能目录>/scripts/run_real_test.py" --profile <name> --test-class <C>
```

- **可达性探测**：`Probe`（默认 true）先 TCP 连 `Database.Host:HostPort`，连不上立即失败并报地址，不进入构建。
- **不起库、不迁移**：`--start-db` / `--reset-db` / `--sql-file` / `--with-es` 在 external-env 下被忽略并打印提示；只有 `Provisioning.AllowMigrate=true` 才会向该环境注入迁移变量。
- **不要指向生产**：external-env 面向**测试/联调环境**；对生产环境的写操作一律拒绝。
- **数据隔离**：共享环境里用例数据必须唯一化（见 `test-lifecycle.md`），避免污染他人数据。
- 手工等价：设好上表环境变量后，直接在 `WorkDir` 跑项目自身的测试命令即可。
