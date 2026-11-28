# 接口契约设计

本文件展开 SKILL.md 执行流程第 3 步。接口是模块之间、系统之间的稳定契约，必须完整到能直接生成代码与请求。

## 1. 契约必填项

每个接口都要写清以下字段，缺一即视为未完成：

| 项 | 内容 |
|----|------|
| 方法 / 路径 | `POST /v1/orders` 或 RPC 方法签名 |
| 用途 | 一句话说明业务语义 |
| 入参 | 字段名、类型、必填、约束（长度 / 范围 / 枚举 / 格式）、默认值 |
| 出参 | 成功结构、字段类型、示例 |
| 错误码 | 可能的失败与对应 code / HTTP 状态 / 语义 |
| 鉴权 | 认证方式、所需角色 / 权限、作用域 |
| 幂等 | 是否幂等、幂等键、重复请求的行为 |
| 分页 / 排序 | 列表接口的分页方式、排序字段、默认值 |
| 版本 | 所属版本与兼容策略 |

## 2. 命名与风格

- 资源用**名词复数**：`/orders`、`/orders/{id}/items`；动作用 HTTP 方法表达，避免 `/getOrder`。
- 字段命名统一风格（`camelCase` 或 `snake_case`）并与既有系统一致。
- 时间统一 ISO 8601 UTC（`2026-01-02T03:04:05Z`）；金额用整数最小单位 + 币种，禁止浮点。
- 枚举给出全部取值与含义，新增取值按兼容规则处理。
- 布尔字段用肯定语义（`is_active` 而非 `is_not_active`）。

## 3. 错误码体系

分层编码，避免同义多码：

```text
<domain>-<category>-<detail>
例：order-validation-required_field
    payment-conflict-duplicate
    auth-permission-denied
```

约定类别：

| HTTP | 类别 | 语义 | 客户端动作 |
|------|------|------|-----------|
| 400 | validation | 入参不合法 | 修正后重试 |
| 401 | auth | 未认证 / 凭据失效 | 重新认证 |
| 403 | permission | 无权限 | 不重试，提示 |
| 404 | not_found | 资源不存在 | 不重试 |
| 409 | conflict | 状态冲突 / 重复 | 视语义决定是否重试 |
| 422 | business | 业务规则拒绝 | 不重试，返回原因 |
| 429 | rate_limited | 限流 | 退避后重试 |
| 500 | server | 服务内部错误 | 可重试，需告警 |
| 503 | unavailable | 依赖不可用 / 降级 | 退避后重试 |

统一错误体：

```json
{
  "code": "order-validation-required_field",
  "message": "字段 customer_id 为必填",
  "field": "customer_id",
  "trace_id": "b7c1e2f0",
  "details": []
}
```

- `message` 面向开发者，可读；面向终端用户的文案由客户端映射，不依赖服务端措辞。
- 错误体禁止泄露内部堆栈、SQL、连接串。

## 4. 版本策略

- 优先**兼容式演进**：新增字段可选、新增枚举值客户端需容忍未知值、不改变既有字段语义。
- 破坏性变更才升大版本：URL 前缀 `/v2` 或独立 header；同一版本内禁止破坏性改动。
- 弃用流程：标记 `deprecated` → 通知 → 观察期（给出期限）→ 移除。写入 `Sunset` / `Deprecation` 响应头（若用 HTTP）。
- 版本切换期支持新旧并行的，明确双写 / 双读与下线条件。

## 5. 幂等与并发

- 写操作默认要求**幂等**：客户端传幂等键（`Idempotency-Key` header 或业务唯一键），服务端去重并返回首次结果。
- 明确幂等窗口（如 24 小时）与存储位置。
- 并发更新用**乐观锁**：请求携带 `version` 或 `If-Match`，冲突返回 409；或悲观锁并说明锁粒度与超时。
- 明确重试语义：哪些错误可重试、退避策略、最大重试次数。

## 6. 分页与批量

| 方式 | 适用 | 约定 |
|------|------|------|
| 游标（cursor） | 大数据量、实时变化 | `?cursor=<opaque>&limit=50`，返回 `next_cursor`；默认排序稳定 |
| 偏移（offset / page） | 小数据量、可跳页 | `?page=1&page_size=20`，返回 `total`；深翻页需说明性能 |
| 键集（keyset） | 有序大集合 | 以排序键为游标，避免偏移退化 |

- 给出 `limit` 默认值与上限；批量接口给出单次最大条数与部分失败语义（全成功 / 逐条结果）。

## 7. OpenAPI 片段示例

```yaml
paths:
  /v1/orders:
    post:
      summary: 创建订单
      security: [{ bearerAuth: [] }]
      parameters:
        - in: header
          name: Idempotency-Key
          required: true
          schema: { type: string }
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [customer_id, items]
              properties:
                customer_id: { type: string, format: uuid }
                items:
                  type: array
                  minItems: 1
                  items:
                    type: object
                    required: [sku, quantity]
                    properties:
                      sku: { type: string }
                      quantity: { type: integer, minimum: 1 }
      responses:
        '201':
          description: 创建成功
          content:
            application/json:
              schema:
                type: object
                properties:
                  id: { type: string, format: uuid }
                  status: { type: string, enum: [created, paying, paid] }
        '400': { $ref: '#/components/responses/ValidationError' }
        '409': { $ref: '#/components/responses/Conflict' }
```

RPC 风格（如 gRPC / JSON-RPC）同样遵守：方法签名 + 请求 / 响应消息 + 错误码 + 幂等标注。

## 相关

- 模块与边界见 `architecture.md`
- 接口落地的数据结构见 `data-model.md`
- 鉴权与非功能见 `non-functional.md`
