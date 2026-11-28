# 容器化

本文件说明如何把产物打成安全、精简、可运行的容器镜像，以及 Compose 与集群编排的要点。可直接套用 `assets/Dockerfile.template` 与 `assets/docker-compose.template.yml`，把占位符 `<...>` 替换成项目真源。

## 1. Dockerfile 设计原则

| 原则 | 做法 |
|---|---|
| 多阶段构建 | 构建阶段装全量依赖并编译；运行阶段只拷贝产物与运行时依赖，镜像更小、攻击面更小 |
| 非 root 运行 | 创建专用用户与组，`USER` 切到非 root；容器内不跑 root 进程 |
| 精简基础镜像 | 运行阶段用 `-slim` / `-alpine` / distroless；能静态链接就用 `scratch` |
| 固定基础镜像 | 用 digest 固定（`node:20-slim@sha256:...`），避免底层漂移 |
| 健康检查 | 内置 `HEALTHCHECK`（或由编排层探针承担），暴露明确健康端点 |
| 分层利用缓存 | 先拷贝依赖清单并安装，再拷贝源码；不常变的层放前面 |
| 不落密钥 | 构建期用秘密挂载 / 构建参数传递，绝不 `COPY` 进镜像层 |

## 2. 多阶段骨架

```dockerfile
# ---------- 构建阶段 ----------
FROM <构建基础镜像> AS build
WORKDIR /src
COPY <依赖清单文件> ./
RUN <安装依赖命令，锁定版本>
COPY . .
RUN <构建命令>

# ---------- 运行阶段 ----------
FROM <精简运行基础镜像> AS runtime
# 创建非 root 用户
RUN <创建用户/组命令>
WORKDIR /app
COPY --from=build --chown=<用户>:<组> /src/<产物目录> ./<产物目录>
USER <用户>
EXPOSE <端口>
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD <健康检查命令>
ENTRYPOINT ["<入口命令>"]
```

完整占位符版本见 `assets/Dockerfile.template`。

## 3. .dockerignore

构建上下文越小越快、越不容易把密钥与本地文件带入镜像。至少忽略：

```
.git
node_modules
<产物目录>
*.log
.env
.env.*
**/*.pem
**/*.key
coverage
```

注意：若构建阶段需要源码，别把源码目录整体忽略；按阶段实际需求收口。

## 4. 镜像标签策略

- **不可变标签**：`<应用>:<版本>`（如 `web-api:1.4.0`），发布与回滚都按它寻址。
- **内容摘要**：记录 `sha256:<镜像 digest>`，回滚与审计以 digest 为准。
- **浮动标签**：`latest` / `staging` / `edge` 可移动，仅作人读参考，不作部署依据。
- **带提交标签**：可选 `<应用>:sha-<短哈希>`，便于从镜像反查提交。

一次构建，多环境复用：同一个版本镜像经过 staging 验证后，用**同一个 digest** 部署到 prod，不在环境内重新构建。

## 5. Compose 编排要点

用于本地与单机多服务：

- 用 `image` 指定版本坐标（不要用本地 `build` 结果直接上生产）；
- 用 `healthcheck` 定义依赖就绪判定；
- 用 `env_file` 注入非敏感配置，敏感值走运行时 Secret；
- 用 `depends_on` 的 `condition: service_healthy` 保证启动顺序；
- 用 `deploy.resources` 限制内存 / CPU，防止单服务拖垮主机；
- 数据卷与配置分离，便于回滚时只换镜像不换数据。

模板见 `assets/docker-compose.template.yml`。

## 6. 集群编排要点

在 Compose 之上做集群部署时，补齐以下字段：

- **探针**：`readinessProbe`（就绪后才接流量）、`livenessProbe`（卡死时重启）、`startupProbe`（慢启动保护）。
- **资源**：`requests` / `limits` 明确 CPU 与内存，避免调度失衡与 OOM。
- **滚动参数**：`maxSurge` / `maxUnavailable` 控制发布过程中的容量损失。
- **优雅退出**：`terminationGracePeriodSeconds` 配合应用处理 `SIGTERM`。
- **配置与密钥**：`ConfigMap` 放非敏感配置，`Secret` 放敏感值，通过环境变量或挂载注入。
- **镜像坐标**：用 digest 或用不可变版本标签，禁用 `latest`。

## 7. 常见坑

1. **镜像过大**：忘了多阶段、把构建缓存打进运行阶段、装了调试工具；用 `dive` 之类方式看分层来源。
2. **仍以 root 运行**：忘了 `USER`，或入口脚本重新提权；检查最终 `USER`。
3. **健康检查误判**：探针打到依赖服务而非本进程，依赖抖动导致误重启；探针应只反映本实例可用性。
4. **构建上下文带密钥**：`.dockerignore` 漏了 `.env` / 私钥；构建后用镜像扫描确认。
5. **标签浮动导致「回滚回不去」**：部署写了 `latest`，回滚时目标已变；一律用不可变坐标。
