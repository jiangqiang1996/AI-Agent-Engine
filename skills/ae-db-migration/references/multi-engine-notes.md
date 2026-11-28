# 多引擎 DDL 差异

本文件列出 PostgreSQL / MySQL / Oracle 等引擎在 DDL 上的主要差异与迁移注意事项。目标不是穷举语法，而是让迁移在目标引擎上安全落地。

## 1. 通用原则

- 先确认**目标引擎与版本**，再写 DDL；不同大版本能力差异可能很大。
- 尽量使用引擎支持的**标准语法**；确需专有时用分化标签（如 Liquibase `dbms`）隔离。
- 迁移只在**目标引擎**上验证，不能拿 A 引擎跑通推断 B 引擎可用。

## 2. 类型差异

| 语义 | PostgreSQL | MySQL | Oracle |
|------|-----------|-------|--------|
| 自增主键 | `GENERATED ... AS IDENTITY` / `serial` / `bigserial` | `AUTO_INCREMENT` | `GENERATED ... AS IDENTITY` / 序列 |
| 布尔 | 原生 `boolean` | `TINYINT(1)` | 无原生布尔，用 `NUMBER(1)` |
| 字符串 | `varchar(n)` / `text` | `varchar(n)` / `text` | `varchar2(n)` / `clob` |
| 二进制 | `bytea` | `blob` / `varbinary` | `blob` / `raw` |
| 时间戳 | `timestamptz` | `datetime` / `timestamp` | `timestamp with time zone` |
| 大文本 | `text` | `longtext` | `clob` |
| 定点数 | `numeric(p,s)` | `decimal(p,s)` | `number(p,s)` |
| JSON | `jsonb` / `json` | `json` | `json`（较新版本） |

注意：

- MySQL 的 `varchar` 长度按字符计，索引键长有上限，索引长列可能失败。
- Oracle 空串与 NULL 等价，`''` 不可区分，迁移到其他引擎时注意语义偏差。
- MySQL 布尔本质是整型，`true/false` 会被转成 1/0。

## 3. DDL 事务与在线变更

| 能力 | PostgreSQL | MySQL | Oracle |
|------|-----------|-------|--------|
| DDL 事务 | 支持（可在事务内回滚 DDL） | 不支持（隐式提交，DDL 无法回滚） | 不支持自动提交语义，DDL 提交 |
| 在线加索引 | `CREATE INDEX CONCURRENTLY` | `ALGORITHM=INPLACE, LOCK=NONE` | `ONLINE` 关键字 |
| 加可空列 | 元数据级，快 | 通常即时（8.0 起 instant） | 视版本 |
| 改列类型 | 通常重写表 | 常触发表重建 / 拷贝 | 常触发表重排 |
| 加非空无默认 | 重写 / 扫描 | 需重建或分步 | 需重建 |

结论：MySQL / Oracle 的 DDL 不能与 DML 放在同一事务回滚，必须**拆步 + 幂等**；大表变更优先用在线语法或「影子表 + 双写」。

## 4. 约束与索引差异

- **外键**：MySQL 需 InnoDB；高并发下评估开销。Oracle / PostgreSQL 支持延迟约束（deferrable）与否不同。
- **部分 / 过滤索引**：PostgreSQL 支持 `WHERE` 谓词的部分索引；MySQL / Oracle 不支持，改用组合索引或生成列。
- **表达式索引**：PostgreSQL 直接支持；MySQL 8 用生成列 + 索引近似；Oracle 支持函数索引。
- **自增与序列**：MySQL 无独立序列；Oracle 传统用序列 + 触发器（新版有 IDENTITY）；PostgreSQL 两者皆可。
- **命名大小写**：PostgreSQL 未加引号的标识符折叠为小写；Oracle 折叠为大写；跨引擎迁移统一用小写加下划线并避免引号。
- **注释**：`COMMENT ON`（PostgreSQL / Oracle）对比 MySQL 内联 `COMMENT '...'`，语法不同需分化。

## 5. 数据订正差异

- **批量 UPDATE ... FROM / JOIN**：PostgreSQL 用 `UPDATE ... FROM`，MySQL 用 `UPDATE ... JOIN`，Oracle 用 `MERGE` 或相关子查询。
- **UPSERT**：PostgreSQL `ON CONFLICT`、MySQL `ON DUPLICATE KEY UPDATE`、Oracle `MERGE`。
- **LIMIT**：Oracle 传统用 `ROWNUM`（新版支持 `FETCH FIRST`），PostgreSQL / MySQL 用 `LIMIT`。
- 分批回填的切片语法需按引擎改写，但**分批、可重入、断点**的规则不变。

## 6. 迁移落地建议

1. 在 `references/migration-tools.md` 的框架里用分化标签隔离引擎专有片段。
2. 每种目标引擎各跑一遍完整迁移与回滚验证，分别留存证据。
3. 共享同一份逻辑时抽成可参数化的迁移片段，避免为每个引擎手抄一套而漂移。
4. 记录引擎与版本，作为验证证据的一部分。
