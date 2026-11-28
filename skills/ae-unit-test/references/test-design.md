# 测试设计与组织规范（Spring Boot 官方方案）

> 先选类型：单元 vs 集成——见 `test-types.md`。
> **所有模板取自 Spring Boot 官方测试文档**（`spring-boot-testing.md` 有入口与坐标），**不得杜撰**注解/属性/包名。
> 包名/坐标随版本不同：下表默认 **Spring Boot 4**，括号内为 **Spring Boot 3.x** 差异。

## 1. 先判断测试类型

| 类型 | 官方机制 | 是否要真实容器/DB |
|---|---|---|
| 单元测试 | JUnit 5 + Mockito（`@ExtendWith(MockitoExtension.class)`） | 否 |
| 切片测试（窄） | `@WebMvcTest` / `@DataJpaTest` / `@JsonTest` … + `@MockitoBean` | 否（替换真实依赖） |
| 集成测试（全上下文） | `@SpringBootTest` + 官方测试客户端 | 是（Testcontainers / Docker Compose / 外部 compose） |

## 2. 命名、结构与粒度

- **粒度：一个用例一条规则**（详见 `test-granularity.md`）。
- 命名 `shouldXxxWhenYyy`；`@DisplayName` 复述需求条目编号；Arrange–Act–Assert 分段。
- 按场景用 `@Nested` 分组；边界用 `@ParameterizedTest @CsvSource`。
- 数据唯一化；固定时间/可控随机。

## 3. 官方模板

### 3.1 单元测试（Mockito，无 Spring 上下文）
```java
@ExtendWith(MockitoExtension.class)
class ItemServiceUnitTest {
    @Mock ItemRepository itemRepository;
    @InjectMocks ItemServiceImpl itemService;

    @Test
    void shouldThrowWhenItemNameBlank() { /* ... */ }
}
```

### 3.2 切片测试（Web 层，官方 `MockMvcTester` + `@MockitoBean`）
```java
// Boot 4: org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest
// Boot 3.x: org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest
@WebMvcTest(ItemAdminController.class)
class ItemAdminControllerSliceTest {
    @Autowired MockMvcTester mvc;                 // 需 AssertJ（Boot 3.4+）
    @MockitoBean ItemService itemService;         // 取代已废弃的 @MockBean

    @Test
    void shouldReturn400WhenDuplicate() {
        given(itemService.create(any())).willThrow(new BadRequestException(...));
        assertThat(mvc.post().uri("/api/items")...)
            .hasStatus(400);
    }
}
```
> **注意（实测）**：切片以项目的 `@SpringBootConfiguration` 为配置，可能因框架 auto-config 扫描到业务 bean 而**上下文加载失败**。失败时依次尝试：`@MockitoBean` 补缺失依赖 → 排除冲突 auto-config → 回退 `@SpringBootTest`。**不要改业务代码/构建配置**。详见 `spring-boot-testing.md` §4。
> **模块提示**：Web 切片测试位于 Web 模块；若 profile 的 `UnitDefaultModule` 指向业务模块，运行时要显式 `--module <web 模块>`。
> **Boot 4 依赖**：Web 层测试（`@WebMvcTest`/`@AutoConfigureMockMvc`/`RestTestClient`）**不在** `spring-boot-starter-test`，需加 `spring-boot-starter-webmvc-test`（见 `spring-boot-testing.md` §1）。

### 3.3 集成测试（全上下文 + 官方测试客户端，Mock 环境）
```java
@SpringBootTest
@AutoConfigureMockMvc                              // Boot 4: ...boot.webmvc.test.autoconfigure
@Transactional                                     // 回滚隔离：见 test-lifecycle.md
class ItemControllerIT {
    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;

    @Test
    void shouldReturnDetailWithUsageCount() throws Exception {
        // Arrange / Act / Assert（一方法一规则）
    }
}
```
> Boot 4 还可用 `@AutoConfigureRestTestClient`（`org.springframework.boot.resttestclient.autoconfigure`）+ `RestTestClient`（`org.springframework.test.web.servlet.client`，真实端口）或 `MockMvcTester`（AssertJ）。Boot 3.x 用 `TestRestTemplate`（`org.springframework.boot.test.web.client`）。精确包名以 `spring-boot-testing.md` §5.1 为准，勿凭记忆写。

### 3.4 集成测试 + 真实数据库（Testcontainers，官方 `@ServiceConnection`）
```java
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
// Boot 4 / Testcontainers 2.x: org.testcontainers.postgresql.PostgreSQLContainer
// Boot 3.x / Testcontainers 1.x: org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ItemControllerRealDbIT {

    @Container
    @ServiceConnection                       // 自动生成 JdbcConnectionDetails，覆盖 datasource 配置
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    // ... 官方测试客户端（RestTestClient / MockMvc / TestRestTemplate）
}
```
- 依赖：`spring-boot-testcontainers` + `testcontainers-junit-jupiter`(3.x: `junit-jupiter`) + `testcontainers-postgresql`(3.x: `postgresql`)，均 test scope。
- **生命周期（官方建议）**：上下文可能被缓存复用，优先把容器声明为 **Spring Bean** 或用 **`@ImportTestcontainers`**，使容器与上下文同生命周期。
- `@ServiceConnection` 覆盖连接属性，**无需手写 `spring.datasource.*`**。

### 3.5 集成测试 + Docker Compose 官方支持
- 依赖 `spring-boot-docker-compose`，工作目录放 `compose.yml`；测试中需 `spring.docker.compose.skip.in-tests=false`。
- 启动时 `docker compose up` 并建 service connection，关闭时 `docker compose stop`。
- 属性：`spring.docker.compose.lifecycle-management` / `profiles.active` / `start.command` / `stop.command`。

## 4. 细粒度组织示例（`@Nested` + 参数化）

```java
@DisplayName("名称校验（需求 FR-002）")
class XxxNameValidationTest extends AbstractIntegrationTest {   // 项目自带的集成测试基类

    @Nested @DisplayName("创建：非空")
    class CreateBlank { @Test @DisplayName("纯空格 → 400") void shouldRejectBlank() {...} }

    @Nested @DisplayName("创建：长度边界")
    class CreateLength {
        @ParameterizedTest(name = "len={0} 期望 {1}")
        @CsvSource({ "'a',200", "'xxxxxxxxxxxxxxxxxxxx',200", "'xxxxxxxxxxxxxxxxxxxxx',400" })
        void shouldEnforceMaxLength(String name, int status) {...}
    }
}
```

## 5. 结果解读

- 通过：`BUILD SUCCESS` + `Tests run: N, Failures: 0, Errors: 0`。
- 失败：读测试报告（`target/surefire-reports/*.txt`）的 `Caused by:` 链——表不存在→漏迁移/增量 SQL；断言不符→缺陷或需求偏差；连接超时→容器/外部依赖问题。

## 6. 报告接口

- 测试类型 → 需求要点 → 代码映射 → 环境/profile → 执行的测试 → 逐条结论 → 失败定位 → 未覆盖项 →（集成）库处理方式。
- **不改被测项目业务代码/配置**；新增测试文件报告路径并询问去留。
