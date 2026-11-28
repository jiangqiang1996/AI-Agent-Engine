# 测试数据与数据库生命周期规范

> **适用范围：集成测试**（连真实库）。单元测试用 Mock 隔离外部依赖，无需本规范。测试类型选择见 `test-types.md`。
> 让真实库测试满足 **FIRST**：Fast / Isolated / Repeatable / Self-verifying / Timely。
> 核心是回答："数据谁来清？库最后什么样？"——必须明确且可验证。

## 0. 三条硬约束

1. **可重复**：同套件连续跑 N 次（含全量重跑）结果一致。
2. **无残留**：结束后库中不得残留本次测试写入的业务数据，回到运行前基线。
3. **不污染他库**：只连本地 Docker 库；**绝不**指向 dev/test 内网库或共享库。

## 1. 默认隔离机制

多数测试基类带 `@Transactional`（或等价事务包装），且测试走**同线程**调用（如 `MockMvc`）→ 共用同一事务 → 方法结束**自动回滚**。

→ 优先复用项目已有的这种基类；**不要**在测试里手动 `commit()` 或新开独立事务。

## 2. 回滚会失效的情形（必须显式清理）

| 情形 | 为什么失效 |
|---|---|
| 用 `TestRestTemplate`/`WebTestClient` 打 `RANDOM_PORT` **真实 HTTP** | 请求在服务线程、独立连接/事务，数据**已提交** |
| 测试内显式提交（`TransactionTemplate`、跨线程、`@Async`、发 MQ） | 提交发生在测试事务之外 |
| 调用了 `REQUIRES_NEW`（或等价新事务）的方法 | 内层事务独立提交 |
| 使用独立数据源/连接池 | 不在测试事务内 |

**判定方法**：跑完按 §5 查库；有残留即回滚失效，补清理。

## 3. 造数据规范

- **唯一化**：名称/编码带 `UUID` 前缀，避免与既有数据冲突。
- **最小化**：只造断言必需的数据；能复用基线就不新建。
- **不破坏**：禁止 `DELETE FROM t` / `TRUNCATE` 清整表（会删他人/基线数据）。
- **确定性**：固定日期、可控随机，避免"临近午夜""随机排序"。

## 4. 显式清理手段（按优先级）

### 4.1 声明式
```java
@Test
@Sql(statements = "DELETE FROM t WHERE name LIKE 'it-%'", executionPhase = AFTER_TEST_METHOD)
void shouldXxx() { ... }
```

### 4.2 命令式
```java
private final List<Long> createdIds = new ArrayList<>();
@AfterEach void cleanup() { createdIds.forEach(id -> { try { svc.removeById(id); } catch (Exception ignored) {} }); createdIds.clear(); }
```

### 4.3 兜底
仅当库被污染无法精确清理：`scripts/reset_test_db.py --profile <name>`（`down -v` + 重建），下次测试由迁移重建 schema。

## 5. 跑后校验（纳入 DoD）

清理/回滚本身也要被验证。按本次造数特征计数，应回到运行前基线：

```sql
-- 例：造数命名带 "t-" 前缀
SELECT count(*) FROM <table> WHERE <col> LIKE 't-%';
```

- 事务回滚的用例：应为 **0**。
- 非事务/真实 HTTP 用例：必须为 **0**（清理生效）。

## 6. 容器与库的收尾

| 场景 | 命令 | 说明 |
|---|---|---|
| 默认（连续调试） | `bootstrap_db.py`（已在跑）→ 结束 `docker compose ... stop` | 保留卷与 schema，下次秒起 |
| 干净基线 | `reset_test_db.py --profile <name>` | `down -v` + 重建 |
| 彻底清理 | `docker compose ... down -v` | 删容器与卷 |

**每次运行结束都要在报告里声明**采用了哪种收尾方式。

## 7. 种子数据（seed）

- 登录/角色/权限等用例可能需要基线数据。
- 用**幂等** SQL（`WHERE NOT EXISTS` / `ON CONFLICT DO NOTHING`）集中在 `src/test/resources/**` 或 `@Sql`。
- 不要散落在各测试方法里各插一份。

## 8. 运行后 Checklist

- [ ] 每个用例独立、可重复（连续两次全绿，无顺序依赖）
- [ ] 无残留测试数据（§5 查库回到基线）
- [ ] 未指向内网/共享库，仅用本地 Docker 库
- [ ] 已声明容器/库的收尾方式
- [ ] 新增测试文件路径已报告
- [ ] 未改动被测项目业务代码/配置
