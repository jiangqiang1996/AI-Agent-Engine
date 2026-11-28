# Spring Boot 官方测试方案（唯一依据）

> **红线：本技能的测试写法、依赖坐标、注解、属性一律取自 Spring Boot 官方文档，不得杜撰。** 不确定就查下方链接。
> 本文件覆盖：单元测试 / 集成测试的官方机制、Testcontainers 与 Docker Compose 官方集成、版本差异。

## 0. 官方文档入口

| 主题 | 链接 |
|---|---|
| 测试总述 | https://docs.spring.io/spring-boot/reference/testing/index.html |
| Testing Spring Boot Applications | https://docs.spring.io/spring-boot/reference/testing/spring-boot-applications.html |
| Testcontainers | https://docs.spring.io/spring-boot/reference/testing/testcontainers.html |
| Test Utilities | https://docs.spring.io/spring-boot/reference/testing/test-utilities.html |
| Test Modules | https://docs.spring.io/spring-boot/reference/testing/test-modules.html |
| Dev Services（Docker Compose / Testcontainers 开发时） | https://docs.spring.io/spring-boot/reference/features/dev-services.html |

## 1. 官方依赖（版本由 spring-boot-dependencies BOM 管理）

| 用途 | 坐标 | Scope |
|---|---|---|
| 通用测试 | `org.springframework.boot:spring-boot-starter-test` | test |
| **Boot 4：Web 层测试**（`@WebMvcTest`/`@AutoConfigureMockMvc`/`RestTestClient`/`MockMvcTester`） | `org.springframework.boot:spring-boot-starter-webmvc-test`（含 `spring-boot-webmvc-test` + `spring-boot-resttestclient`） | test |
| Testcontainers 集成 | `org.springframework.boot:spring-boot-testcontainers` | test |
| Testcontainers JUnit5 | Boot 3.x: `org.testcontainers:junit-jupiter` · Boot 4: `org.testcontainers:testcontainers-junit-jupiter` | test |
| Testcontainers 数据库 | Boot 3.x: `org.testcontainers:postgresql` · Boot 4: `org.testcontainers:testcontainers-postgresql` | test |
| Docker Compose 支持 | `org.springframework.boot:spring-boot-docker-compose` | Maven `<optional>true</optional>`；Gradle `developmentOnly`（测试需 `testAndDevelopmentOnly`） |

> Testcontainers 2.x（Spring Boot 4 管理）改为**按模块打包**：artifactId 从 `postgresql` 变为 `testcontainers-postgresql`，类从 `org.testcontainers.containers.PostgreSQLContainer` 迁到 `org.testcontainers.postgresql.PostgreSQLContainer`。Spring Boot 3.x 仍是 Testcontainers 1.x 的旧坐标/包名。以所用 Spring Boot 版本管理的 Testcontainers 为准。
> Spring Boot 4 起测试按功能拆成多个 `-test` 模块（如 `spring-boot-webmvc-test`、`spring-boot-data-jpa-test`、`spring-boot-resttestclient`）；`spring-boot-starter-test` 仍导入通用模块 + JUnit/AssertJ/Hamcrest/Mockito。
> **⚠️ Boot 4 实测坑**：`@AutoConfigureMockMvc` / `@WebMvcTest`（新包名 `org.springframework.boot.webmvc.test.autoconfigure.*`）与 `RestTestClient` **不在 `spring-boot-starter-test` 里**，只加 `spring-boot-starter-test` 会 `找不到符号`/`程序包不存在`。Boot 4 要用 Web 层测试，必须再加 `spring-boot-starter-webmvc-test`（它传递引入 `spring-boot-webmvc-test` + `spring-boot-resttestclient`）。

## 2. 单元测试（官方机制）

- **纯逻辑**：JUnit 5 + Mockito，`@ExtendWith(MockitoExtension.class)` + `@Mock`/`@InjectMocks`，不启动 Spring 上下文。
- **仅需一层（窄集成）**：用官方**测试切片**（见 §3 表），或 `@SpringBootTest` + `@MockitoBean` / `@MockitoSpyBean` 替换真实 bean。
  - `@MockitoBean`/`@MockitoSpyBean`（`org.springframework.test.context.bean.override.mockito`）自 Spring Framework 6.2 / Boot 3.4 起**取代已废弃的 `@MockBean`/`@SpyBean`**。
- **仅 Web 层**：`@WebMvcTest` + `@MockitoBean`（官方示例用 `MockMvcTester` + AssertJ）。

## 3. 集成测试（官方机制）

- **全上下文**：`@SpringBootTest`（可选 `webEnvironment`）。
- **HTTP 断言——用官方测试客户端**（`Testing Spring Boot Applications` 一节明确列出）：
  | 客户端 | 注解 | 版本 |
  |---|---|---|
  | `MockMvc` | `@AutoConfigureMockMvc` | 全版本 |
  | `MockMvcTester`（AssertJ） | 同上（AssertJ 在类路径即用） | Boot 3.4+ |
  | `RestTestClient` | `@AutoConfigureRestTestClient` | Boot 4（3.x 用 `TestRestTemplate`） |
  | `WebTestClient` | `@AutoConfigureWebTestClient` | WebFlux |
- **真实依赖**（提供数据库等）——官方两种方案：
  1. **Testcontainers**：`@Testcontainers` + `@Container` + `@ServiceConnection`。
     - `@ServiceConnection` 会**自动生成 `ConnectionDetails`**（如 `JdbcConnectionDetails` 匹配 `JdbcDatabaseContainer`，即 `PostgreSQLContainer`），**覆盖连接相关配置属性**，无需手写 datasource。
     - 生命周期注意（官方明确指出）：用 Testcontainers 扩展时静态容器在测试类后停止，而 Spring 上下文可能被缓存复用 → 可能"上下文还在、容器已停"。**推荐把容器声明为 Spring Bean 或用 `@ImportTestcontainers`**，让容器生命周期与上下文一致。
  2. **Docker Compose 支持**（类路径含 `spring-boot-docker-compose`）：
     - 启动时在工作目录找 `compose.yml`/`docker-compose.yml` → `docker compose up` → 为受支持容器建 service connection → 关闭时 `docker compose stop`。
     - **测试中默认关闭**，需设 `spring.docker.compose.skip.in-tests=false`（Gradle 要把依赖换成 `testAndDevelopmentOnly`）。
     - 若服务已在运行，则只建 connection bean，不再 up/stop。
     - 生命周期：`spring.docker.compose.lifecycle-management` = `none` | `start-only` | `start-and-stop`；可用 `start.command`/`stop.command`/`arguments` 调整。
- **官方支持的 service connection**（节选，完整表见官方 Testcontainers / Dev Services）：`JdbcConnectionDetails`(PostgreSQL/MySQL/MariaDB/MSSQL/Oracle 等 `JdbcDatabaseContainer`)、`R2dbcConnectionDetails`、`DataRedisConnectionDetails`、`KafkaConnectionDetails`、`ElasticsearchConnectionDetails`、`MongoConnectionDetails`、`Neo4jConnectionDetails` 等。

## 4. 官方测试切片（窄集成，替换真实依赖时用）

`@WebMvcTest`、`@DataJpaTest`、`@DataJdbcTest`、`@JdbcTest`、`@JsonTest`、`@DataElasticsearchTest`、`@DataMongoTest`、`@DataRedisTest`、`@RestClientTest` 等。Spring Boot 4 起**部分**切片改由对应 `spring-boot-*-test` 模块提供（如 WebMvc → `spring-boot-webmvc-test`），但**并非全部迁移**（如 `@JsonTest` 仍在 `spring-boot-test-autoconfigure`）；包名以 §5.1 及目标项目 classpath 为准。

> **切片并非总能开箱即用（实测）**：`@WebMvcTest` 等切片会以项目的 `@SpringBootConfiguration` 为配置类，但**受 `TypeExcludeFilter` 限制**；若项目用了框架级 auto-configuration 并会扫描/装配业务 bean，切片上下文可能因缺依赖而**加载失败**（实测某仓报 `NoSuchBeanDefinitionException: PasswordEncryptService`）。
> 处理顺序：① 用 `@MockitoBean` 补上缺失依赖；② 排除冲突的 auto-config；③ 仍不行就**回退 `@SpringBootTest`**（并用 `@MockitoBean` 替换外部依赖）。**不要**为了凑切片去改业务代码/构建配置。

## 5. 版本差异速查

| 能力 | Spring Boot 3.x | Spring Boot 4 |
|---|---|---|
| `@MockitoBean` / `@MockitoSpyBean` | 3.4+ | 有 |
| `spring-boot-testcontainers` + `@ServiceConnection` | 3.1+ | 有（Testcontainers 2.x） |
| `spring-boot-docker-compose` | 3.1+ | 有 |
| `MockMvcTester` | 3.4+ | 有 |
| `RestTestClient` + `@AutoConfigureRestTestClient` | 无（用 `TestRestTemplate`） | 有 |
| 测试模块/包名 | `org.springframework.boot.test.autoconfigure.web.servlet.*` | 拆分为 `spring-boot-*-test`，包名如 `org.springframework.boot.webmvc.test.autoconfigure.*` |

> **Boot 3 小版本差异（影响模板可编译性）**：`@MockitoBean`/`@MockitoSpyBean` 与 `MockMvcTester` 自 **3.4** 起才有。**Boot 3.0–3.3** 请用 `@MockBean`/`@SpyBean`（已废弃）与普通 `MockMvc`；`@ServiceConnection` 自 **3.1** 起。选模板时按 `SpringBoot.Version` 的小版本判断。

### 5.1 官方类/注解的精确包名（已核实，勿凭记忆猜）

| 类/注解 | Spring Boot 3.x 包名 | Spring Boot 4 包名 |
|---|---|---|
| `@SpringBootTest` | `org.springframework.boot.test.context` | 同 3.x |
| `@AutoConfigureMockMvc` | `org.springframework.boot.test.autoconfigure.web.servlet` | `org.springframework.boot.webmvc.test.autoconfigure` |
| `@WebMvcTest` | `org.springframework.boot.test.autoconfigure.web.servlet` | `org.springframework.boot.webmvc.test.autoconfigure` |
| `@JsonTest` | `org.springframework.boot.test.autoconfigure.json` | `org.springframework.boot.test.autoconfigure.json`（经核实未迁移） |
| `@MockitoBean` / `@MockitoSpyBean` | `org.springframework.test.context.bean.override.mockito` | 同 3.x |
| `MockMvcTester` | `org.springframework.test.web.servlet.assertj` | 同 3.x |
| `RestTestClient` | 无（SF 6.x 无此类） | `org.springframework.test.web.servlet.client` |
| `@AutoConfigureRestTestClient` | 无 | `org.springframework.boot.resttestclient.autoconfigure`（**注意无 `test` 段**） |
| `TestRestTemplate` | `org.springframework.boot.test.web.client` | `org.springframework.boot.resttestclient` |
| `@ServiceConnection` | `org.springframework.boot.testcontainers.service.connection` | 同 3.x |
| `PostgreSQLContainer` | `org.testcontainers.containers`（Testcontainers 1.x） | `org.testcontainers.postgresql`（Testcontainers 2.x） |
| `@Testcontainers` / `@Container` | `org.testcontainers.junit.jupiter` | 同 3.x |

> 本表已用真实 jar 核对：Boot 3.5 系列（Spring 6.2.x / Testcontainers 1.21.x）与 Boot 4.1 系列（Spring 7.0.x / Testcontainers 2.0.x）。`@AutoConfigureRestTestClient` 与 `@WebMvcTest` 的包名最易猜错，以本表为准。
> **其余切片**（`@DataJpaTest`/`@JdbcTest`/`@DataMongoTest` 等）：Boot 4 起部分切片随 `spring-boot-*-test` 模块迁移，包名不统一；**未列入上表即尚未核实**，请以目标项目 classpath（IDE 自动导入）或官方文档为准，**不要凭记忆写**。

## 6. 按 Spring Boot 主版本选择模板

技能内置官方模板（见 `assets/test-templates/README.md`），按 profile 的 `SpringBoot.Major` 选：

- `SpringBoot.Major = 3`：`Slice-Web-Boot3`、`IT-Testcontainers-Boot3`（Testcontainers 1.x，`PostgreSQLContainer<?>`）。
- `SpringBoot.Major = 4`：`Slice-Web-Boot4`、`IT-Testcontainers-Boot4`（Testcontainers 2.x，`org.testcontainers.postgresql.PostgreSQLContainer`）。
- 通用：`Unit-Mockito`、`IT-MockMvc`（`@AutoConfigureMockMvc` 包名按版本不同，模板内有注释）。

版本未知时：不要猜包名，先用 `detect_project.py`（或 `--resolve-with-maven`）确定 `SpringBoot.Major`，再取对应模板。

## 7. 与本技能的边界

- 官方方案（Testcontainers / Docker Compose）需要**在被测项目中新增依赖/配置**——属"改动被测项目"，本技能**不擅自添加**；若项目已具备，则**优先使用**（profile 的 `Provisioning.Strategy` 设为 `testcontainers` 或 `spring-docker-compose`）。
- 项目不具备官方方案时，用技能的**外部 compose 兜底**（`Provisioning.Strategy = external-compose`，即 `bootstrap_db.py` + `run_real_test.py`），并在报告中说明"未使用官方容器方案，可考虑引入 Testcontainers/Docker Compose 支持"。
