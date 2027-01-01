# 更新日志 (Changelog)

本文件记录知序 (Zhisu) 的重要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.2.0] - 2027-01-01

### 新增 (Added)

- **结构化日志与请求追踪**：新增 `server/src/lib/logger.ts`（零依赖，JSON Lines / 彩色 pretty、级别过滤、敏感字段与 URL `?token=` 脱敏）和 `middleware/requestContext.ts`（`X-Request-Id` 生成/透传、访问日志、指标采集）。
- **Prometheus 指标**：`server/src/lib/metrics.ts` 采集请求计数、延迟直方图、并发请求、进程内存/运行时长、PostgreSQL 连接池与构建信息；`GET /api/metrics` 仅在配置 `METRICS_TOKEN` 后启用，并使用 `Authorization: Bearer` + 恒定时间比较鉴权。
- **统一错误契约**：新增 `server/src/lib/errors.ts`（`AppError`、`normalizeError`、`validationError`）；所有 API 错误返回 `{ error, code, details?, requestId }`，畸形 JSON 返回 `400 INVALID_JSON`、上传超限返回 `413 UPLOAD_TOO_LARGE`，生产环境 5xx 不再泄露内部异常信息；21 处控制器校验失败统一走 `validationError` 并回显首条校验消息。
- **启动配置校验**：新增 `validateEnv()`；生产环境使用默认/过短的 `JWT_SECRET` 或默认 `DB_PASSWORD` 时拒绝启动，非法 `PORT`/`DB_PORT` 报错，其余配置输出结构化警告；`index.ts` 增加 `uncaughtException` / `unhandledRejection` 处理。
- **HTTP 安全基线加固**：全局 `Content-Security-Policy`、按 `req.secure` 条件下发的 HSTS、`X-DNS-Prefetch-Control`、`X-Permitted-Cross-Domain-Policies`、`X-XSS-Protection: 0`；CORS 改为受控白名单（`CORS_ORIGINS`，默认生产同源、开发放行 Vite 源）；新增 `/api/*` 粗粒度 IP 限流（`API_RATE_LIMIT_*`）与 `503 REQUEST_TIMEOUT` 请求超时保护。
- **认证加固**：JWT 固定 `HS256` 并校验 `iss=zhisu` / `aud=zhisu-api` / `jti` / 5 秒时钟容差；认证错误返回 `TOKEN_EXPIRED` / `INVALID_TOKEN` / `ACCOUNT_DISABLED` 等稳定错误码；注册密码策略（8–72 位且同时包含字母与数字）；登录成功/失败（未知邮箱、密码错误、账号禁用、仅 SSO 账号）与注册均写入审计日志并记录 IP 与 User-Agent；`/api/auth/users` 的 `limit` 参数化并限制在 1–100。
- **数据库与迁移可靠性**：连接池参数化（`DB_POOL_MAX`、`DB_POOL_IDLE_TIMEOUT_MS`、`DB_CONNECTION_TIMEOUT_MS`、`DB_STATEMENT_TIMEOUT_MS`）；迁移执行使用 PostgreSQL 咨询锁串行化多副本启动，并记录/校验迁移文件 SHA-256 校验和（已应用迁移被修改时拒绝启动，旧记录自动回填）。
- **API 契约**：新增 `docs/openapi.yaml`（OpenAPI 3.0.3，23 条路径），运行期通过 `GET /api/openapi.yaml` 提供，Docker 镜像内一并打包。
- **前端健壮性**：API 客户端支持请求超时（`AbortController`，默认 30 秒）、`429` 重试秒数提示、网络错误归一化，`ApiError` 新增 `code` 与 `requestId` 字段；注册页新增密码规则提示。
- **工程与文档**：`.env.example` 记录日志/指标/超时/连接池/CORS 等全部新配置；本地 `docker-compose.yml` 显式 `ALLOW_INSECURE_DEFAULTS=true`，生产编排强制 `${JWT_SECRET:?}` / `${DB_PASSWORD:?}` 并注入 JSON 日志、指标令牌与连接池配置；Nginx 移除重复安全头并透传 `X-Request-Id`；CI 增加生产依赖高危漏洞审计（`npm audit --omit=dev --audit-level=high`）与 OpenAPI 打包校验；README 新增「企业级可观测性与安全基线」章节与生产最小验证示例。

### 变更 (Changed)

- 前端路由依赖 `react-router-dom` 6.x → **7.18.x**，修复高危 ReDoS 安全公告（GHSA-x8j4-g9rr-8j87）；`web` 与 `server` 生产依赖 `npm audit --omit=dev` 均为 0 漏洞。
- `/api/health` 就绪探针新增 `services.database.pool` 连接池指标；数据库异常时响应不再回显原始错误细节（仅记录结构化日志）。
- 版本号统一升级至 `1.2.0`（根包、`server`、`web`、CLI 与 OpenAPI 文档）。

### 验证

- `node scripts/verify_cross_platform.js`：**118 项全部通过**（新增 48 项企业级检查：结构化日志与脱敏、配置校验、错误归一化、JWT 声明、迁移锁与校验和、连接池统计、Prometheus 指标与令牌鉴权、运行期 CSP/CORS/请求 ID/错误契约/OpenAPI/密码策略、CI 与编排契约）。

## [1.1.0] - 2027-01-01

### 新增 (Added)

- **跨平台支持**：Windows / macOS / Linux 一致运行；`server/src/utils/storage.ts`、`filename.ts` 提供 POSIX 存储路径、路径穿越防护、UTF-8 文件名修复与 Windows 保留名清洗。
- **CLI 与 MCP 增强**：`bin/zhisu.js` 支持 `login` / `logout` / `config` / `doctor`、按操作系统存放配置、`mcp install` 自动写入 Claude Code、Codex、Cursor、Claude Desktop 配置；MCP 支持协议版本协商、通知不应答、批量请求、错误语义与请求超时。
- **统一备份恢复**：纯 Node 实现的 `scripts/backup.js` / `scripts/restore.js` 与零依赖 `tar.gz` 归档，输出 `.tar.gz` + `.sha256`，`.sh` / `.ps1` 均作为薄包装。
- **运行与工程脚本**：`npm run setup`、`npm run dev`、`npm run backup`、`npm run restore`、`npm run doctor`、`npm run test:cross-platform`；多阶段 `Dockerfile` 从 `web/` 源码构建前端。
- **安全能力**：登录 / 注册接口限流（`AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS`）、`TRUST_PROXY` 显式代理信任、`/api/health/live` 存活探针、基线安全响应头、gzip 压缩。
- **文档与治理**：`SECURITY.md`、`CONTRIBUTING.md`、`CHANGELOG.md`；README 增加跨平台矩阵、备份恢复、智能体接入、环境变量与 FAQ 章节。
- **持续集成**：GitHub Actions 在 Ubuntu / Windows / macOS 三平台运行构建与 60+ 项跨平台回归验证，并校验 Docker 镜像构建。

### 变更 (Changed)

- 下载与导出响应使用 RFC 6266 / RFC 5987 `filename*=UTF-8''…` 编码；ZIP 条目统一正斜杠并按大小写不敏感去重。
- 前端按路由懒加载（登录页 / 工作区独立分包），Vite 拆分 `react-vendor` 与 `markdown` 依赖块；带内容哈希的静态资源启用长期 `immutable` 缓存，SPA 入口 `no-cache`。
- 服务端启动支持多位置 `.env` 自动加载、`STORAGE_DIR` 支持相对路径与 `~`、`SIGINT`/`SIGTERM` 优雅停机；`/api/health` 返回真实包版本与运行时信息。
- 前端快捷键提示按系统显示 `⌘` 或 `Ctrl+`；剪贴板在非安全上下文自动降级；中文字体栈补充 macOS / Linux 字体。
- 服务端依赖升级：`multer` 2.x、`zod` 4.x、`fast-xml-parser` 5.x，修复相关安全公告，生产依赖 `npm audit` 为 0。

### 修复 (Fixed)

- 修复 Windows 盘符 / 空格 / 中文路径下基于 `new URL(...).pathname` 的路径解析错误。
- 修复历史 Windows 反斜杠存储路径导致的附件无法读取（迁移 `012_normalize_storage_paths.sql` 自动归一化）。
- 修复中文文件名下载在浏览器中变成百分号编码或 `filename="md"` 的问题。
- 修复前端下载使用错误令牌键导致 401 的问题；修复 Markdown 预览潜在 XSS 并为同源附件自动附加访问令牌。
- 修复 `tar` 归档校验和计算顺序与长文件名处理，确保含中文路径的备份可往返还原。

## 0.1.0

### 新增

- 企业知识库基础版本：三栏工作台、笔记本与笔记、标签、Markdown 编辑器、附件 SHA-256 去重与 HTTP Range 流式传输、全文检索、版本历史、评论与 @提及、通知中心、回收站、RBAC 与多工作区、审计日志、下载治理、Microsoft Entra ID SSO、ENEX 导入、ZIP 导出、混合 AI 网关、只读 Agent API 与 MCP 底座。
