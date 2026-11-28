-- =============================================================================
-- 迁移模板（Flyway 版本化脚本）
-- 文件名约定：V<版本>__<描述>.sql，例如 V20260101_01__add_order_status.sql
--
-- 目的        : 为订单表新增 status 列（expand 阶段）
-- 影响对象    : orders
-- 可逆性      : 可逆（见文件末尾 rollback 说明 / 补偿脚本）
-- 预估锁/耗时 : 加可空列，元数据级变更，通常毫秒级
-- 前置条件    : orders 表存在；应用已支持读取可空 status
--
-- 注意：
--   - 版本号唯一递增，已发布脚本不得修改，修正请新增版本。
--   - 脚本需幂等：重复执行安全（DDL 用 IF NOT EXISTS 等，DML 用精确 WHERE）。
--   - 大表变更请拆分或使用在线语法，避免长事务与全表锁。
-- =============================================================================

-- 1) expand：新增可空列（向前兼容，不动历史数据）
ALTER TABLE orders ADD COLUMN IF NOT EXISTS status VARCHAR(32);

-- 2) migrate：小批量回填（大表请改用分批订正脚本，见 references/data-correction.md）
UPDATE orders SET status = 'pending' WHERE status IS NULL;

-- 3) 索引：服务「按状态 + 创建时间」的列表查询
--    大表请使用在线 / 并发建索引语法，并按引擎调整
CREATE INDEX IF NOT EXISTS idx_orders_status_created_at
    ON orders (status, created_at);

-- =============================================================================
-- rollback（补偿脚本，另存为对应的回滚迁移；不可逆时显式声明）
--   DROP INDEX IF EXISTS idx_orders_status_created_at;
--   ALTER TABLE orders DROP COLUMN IF EXISTS status;   -- 不可逆：会丢弃列数据，需先备份
-- =============================================================================
