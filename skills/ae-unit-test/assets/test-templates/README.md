# realtest 测试模板（按 Spring Boot 主版本选择）

这些模板**全部取自 Spring Boot 官方测试文档**（见 `references/spring-boot-testing.md` 的文档入口），
按 Boot **3** / **4** 提供，避免手写时包名/坐标出错。使用前替换 `<...>` 占位。

| 模板 | 适用 | 说明 |
|---|---|---|
| `Unit-Mockito.java.txt` | 3 / 4 通用 | 纯单元测试（JUnit5 + Mockito），无 Spring 上下文 |
| `Slice-Web-Boot3.java.txt` | Boot 3.x | `@WebMvcTest` 切片 + `@MockitoBean`（包 `...test.autoconfigure.web.servlet`） |
| `Slice-Web-Boot4.java.txt` | Boot 4.x | 同上（包 `...webmvc.test.autoconfigure`） |
| `IT-MockMvc.java.txt` | 3 / 4 通用 | `@SpringBootTest` + `@AutoConfigureMockMvc` 全上下文集成测试 |
| `IT-Testcontainers-Boot3.java.txt` | Boot 3.x | 官方 Testcontainers（1.x：`org.testcontainers.containers.PostgreSQLContainer<?>`）+ `@ServiceConnection` |
| `IT-Testcontainers-Boot4.java.txt` | Boot 4.x | 官方 Testcontainers（2.x：`org.testcontainers.postgresql.PostgreSQLContainer`）+ `@ServiceConnection` |

选择依据：profile 的 `SpringBoot.Major`。

> **Boot 4 依赖提醒（实测）**：`@WebMvcTest` / `@AutoConfigureMockMvc` / `RestTestClient` / `MockMvcTester` 在 Boot 4 **不在** `spring-boot-starter-test` 里，需额外加 `spring-boot-starter-webmvc-test`（传递引入 `spring-boot-webmvc-test` + `spring-boot-resttestclient`），否则编译报「程序包 ...webmvc.test.autoconfigure 不存在」。
> Testcontainers/Docker Compose 的依赖坐标见 `references/spring-boot-testing.md` §1。

> 官方依赖坐标、生命周期注意事项、Docker Compose 支持见 `references/spring-boot-testing.md`。
> 注意：这些模板用于**新增测试文件**；本技能不修改被测项目的业务代码/构建配置。
