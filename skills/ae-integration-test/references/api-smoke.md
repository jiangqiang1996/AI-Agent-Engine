# 轻量接口验收（scripts/api-smoke.mjs）

当接口清单**没有**跨接口数据传递、条件分支或循环时，不必生成流程脚本：用随包执行器按 JSON 计划直接发真实请求并把结果落成结构化报告。执行器与流程脚本共享同一套环境护栏与脱敏口径。

## 何时用

| 场景 | 选择 |
|------|------|
| 单接口契约验收、回归探针、错误码核对、幂等重复提交 | 本执行器 |
| 跨接口数据传递、条件分支（`when`）、循环（`loop`）、多认证角色切换 | `references/templates.md` 的流程脚本骨架 |
| 两种都涉及 | 流程脚本为主，探针作为补充检查项写进 `gate.json` |

## 运行

```bash
# 先校验计划与变量展开，不发请求
node scripts/api-smoke.mjs --cwd <项目根> --dry-run

# 正式执行
node scripts/api-smoke.mjs --cwd <项目根>
# 显式指定计划与报告位置
node scripts/api-smoke.mjs --cwd <项目根> --config ae/integration-test/api-smoke.json --report ae/integration-test/verify/api-report.json
```

- 默认计划：`<项目根>/ae/integration-test/api-smoke.json`
- 默认报告：`<项目根>/ae/integration-test/verify/api-report.json`
- `--json` 额外把完整报告打到 stdout，便于上层解析
- 退出码：`0` 全部通过；`1` 存在失败项或清理失败；`2` 用法/配置/环境错误（含生产环境拒绝、白名单不匹配、凭据缺失）

## 计划字段

```json
{
  "baseUrl": "http://localhost:8080",
  "defaultHeaders": { "Content-Type": "application/json" },
  "auth": { "type": "bearer", "tokenEnv": "TEST_TOKEN" },
  "checks": [
    {
      "id": "create-user",
      "method": "POST",
      "path": "/api/users",
      "body": { "name": "smoke-${runId}" },
      "expect": {
        "status": 201,
        "json": [
          { "path": "data.id", "type": "string" },
          { "path": "data.status", "equals": "PENDING" },
          { "path": "data.token", "exists": false }
        ]
      },
      "capture": { "userId": "data.id" },
      "cleanup": { "method": "DELETE", "path": "/api/users/${userId}" }
    },
    {
      "id": "duplicate-submit",
      "method": "POST",
      "path": "/api/users",
      "body": { "name": "smoke-${runId}" },
      "expect": { "status": [200, 409] },
      "irreversible": false
    }
  ]
}
```

| 字段 | 说明 |
|------|------|
| `baseUrl` | 被测服务地址；也可用环境变量 `AE_API_BASE_URL` 提供 |
| `defaultHeaders` | 默认请求头，逐项支持变量展开 |
| `auth` | `bearer`（`tokenEnv`）/ `basic`（`userEnv` + `passwordEnv`）/ `header`（`headerName` + `valueEnv`）/ `none`；凭据只从环境变量读 |
| `checks[].id` | 非空且全计划唯一；报告与 gate 检查项按它对齐 |
| `checks[].method` / `path` | 大写 HTTP 方法；路径支持 `${var}` 展开 |
| `checks[].body` | 对象或字符串；对象会序列化为 JSON |
| `checks[].expect.status` | 整数或整数数组（命中其一即通过） |
| `checks[].expect.json[]` | `path` + `type` / `equals` / `exists` 三种断言，至少给一个 |
| `checks[].capture` | 从响应取值供后续步骤与清理路径引用 |
| `checks[].cleanup` | 单个或数组；**按 checks 逆序执行**，失败只告警 |
| `checks[].irreversible` | `true` 时跳过清理并在报告标记 |
| `checks[].timeoutMs` | 单请求超时，默认 30s |

## 变量与安全

- `${name}` 依次从 `capture` 结果、环境变量、内置变量（`runId`、`timestamp`）取值；**未定义即报错**，不会静默留空
- `NODE_ENV=production` 直接拒绝运行；`AE_API_TEST_HOSTS`（逗号分隔）设置后校验目标主机白名单
- 报告落盘前对 `Authorization` / `Cookie` / `token` / `password` 等字段脱敏；报告正文不含凭据明文
- 断言失败时报告保留期望值与实际值（已截断超长响应体），供分诊直接使用

## 与失败闭环对接

失败项转成 TestFailureBundle 时，`testName` 用 `checks[].id`，`failureType` 按报告断言归类：

| 报告断言 | `failureType` |
|----------|---------------|
| `status` 命中 5xx 或超时 | `http` / `timeout` |
| `status` 期望不符（4xx/2xx 互换） | `assertion` |
| `body` 字段不符 | `assertion` |
| `runtime`（请求未发出、变量未定义、连接失败） | `env` |

随后按主技能「测试失败闭环」执行 `scripts/triage.mjs`，并按 `dispatchTarget` 修复与回归。
