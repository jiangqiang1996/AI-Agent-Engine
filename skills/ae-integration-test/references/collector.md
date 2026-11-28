# 接口信息采集

本文件定义集成测试的接口采集子模块，由主技能在工作流步骤 4 中加载。

## 来源类型

| 来源 | source 值 | 处理方式 |
|------|-----------|----------|
| 接口实现代码 | `code` | 从 Controller/Router 提取路径、方法、参数 |
| 自然语言描述 | `description` | 解析描述构造请求 |
| 直接提供 | `direct` | 规范化为统一结构 |

## 输出结构

每条接口定义包含：

```json
{
  "method": "POST",
  "path": "/api/user/create",
  "summary": "创建用户",
  "operationId": "createUser",
  "stepId": "POST_/api/user/create_createUser",
  "params": {
    "query": [],
    "path": [],
    "body": {}
  },
  "response": {
    "200": {}
  },
  "headers": {},
  "irreversible": false
}
```

- `operationId`：来自 OpenAPI spec，用于稳定 stepId 计算
- `stepId`：`method + "_" + path + "_" + operationId`，无 operationId 时降级为 `method + "_" + path`，分隔符为 `_`，用于增量更新匹配
- `irreversible`：标记该接口是否产生不可逆副作用（发邮件、触发 webhook 等）

## 来源 1：接口实现代码

1. 读取 Controller / Router 源码文件
2. 识别路由注解或装饰器：
   - Java Spring：`@RequestMapping`、`@GetMapping`、`@PostMapping`、`@PutMapping`、`@DeleteMapping`
   - Node Express：`router.get`、`router.post`、`router.put`、`router.delete`
   - Node Koa：`router.get`、`router.post`
   - NestJS：`@Controller` + `@Get` / `@Post` / `@Put` / `@Delete` / `@Patch`
   - FastAPI：`@router.get` / `@router.post` / `@router.put` / `@router.delete`
   - Go Gin：`router.GET` / `router.POST` / `router.PUT` / `router.DELETE`
   - Django：`urlpatterns` / `path()` / `ViewSet` 路由
3. 提取路径、HTTP 方法、请求参数类型和响应类型
4. 输出结构化接口列表

仅提取路由定义，不深入分析业务逻辑。

## 来源 2：自然语言描述

1. 解析用户描述中的接口信息
2. 识别 HTTP 方法、路径、参数和预期响应
3. 对模糊部分回退到接口实现或接口文档自证；仍无法确定的写入 `plan.json` 的 `unresolved` 段，并用最保守的默认值继续（`method=GET`、无请求体），不阻塞其余步骤
4. 输出结构化接口列表

无法自证的信息不得凭猜测编造，写入 `unresolved` 并说明缺失依据与最保守假设。

## 来源 3：直接提供

1. 将用户直接提供的接口信息规范化为统一结构
2. 补充缺失字段：
   - `method` 默认 `GET`
   - `path` 缺失时先查接口实现，查不到记入 `unresolved` 并跳过该条接口（不计入通过率）
3. 输出结构化接口列表

## 增量更新：Overlay 双层结构

更新模式下，接口定义分为两层：

| 层 | 文件 | 说明 |
|----|------|------|
| 生成层 | `xxx-flow-test.mjs`（脚本本身） | spec 派生，可全量替换 |
| 补充层 | `xxx-overlay.yaml` | 人工维护，按 stepId 关联 |

### Overlay 结构

```yaml
# xxx-overlay.yaml
steps:
  - stepId: "POST_/api/order/create"
    customAssertions:
      - "assertField(result, 'data.status', 'PENDING')"
    meta:
      note: "业务要求新建订单状态为PENDING"
  - stepId: "GET_/api/order/detail"
    customAssertions:
      - "assertContains(result, 'data.items', expectedItem)"
```

### 合并算法

1. 新生成层按 stepId 匹配 overlay
2. overlay 中的 `customAssertions` **追加**到生成层的断言之后（不覆盖）
3. overlay 中的 `meta` **保留**，不覆盖生成层同名字段
4. overlay 中的其余字段（如 `params`、`response`、`headers` 等）**覆盖**生成层同名字段
5. overlay 中 stepId 在新生成层不存在的，标记为 `orphan`，输出警告

## 约束

- 输出的接口列表与采集依据一并写入 `ae/integration-test/plan.json`，作为交付证据与假设清单；无法自证的条目标记 `unresolved` 并说明缺失信息
- 多个来源可组合使用
- 接口路径以 `/` 开头，不含 BASE_URL 前缀
- stepId 必须稳定：优先使用 operationId，公式为 `method + "_" + path + "_" + operationId`；无 operationId 时降级为 `method + "_" + path` 并标记 `unstable: true`
- 不可逆副作用接口必须标记 `irreversible: true`
