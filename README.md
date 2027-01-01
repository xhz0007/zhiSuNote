> **English Overview** — Zhisu (知序) is a self-hosted, open-source (Apache-2.0) enterprise knowledge base and note-taking platform — an open alternative to Evernote / Notion for teams. It ships with role-based access control (RBAC), multi-workspace isolation, Evernote ENEX migration, note version history, comments & @mentions, PostgreSQL full-text search, audit logs, download governance, a hybrid AI gateway (Ollama / OpenAI-compatible providers), and a read-only **MCP server + REST API for coding agents such as Claude Code and OpenAI Codex**, so agents can retrieve team architecture docs and coding standards under the caller's own permissions with a full audit trail.
>
> **Stack:** React 18 + TypeScript + Vite + Tailwind CSS · Node.js 22 + Express + Zod · PostgreSQL 16 · Nginx · Docker Compose
>
> **Cross-platform:** runs identically on **Windows, macOS and Linux** — via Docker Desktop/Engine or native Node.js 22 + PostgreSQL, with a zero-dependency CLI/MCP client that persists its config per OS, a unified pure-Node `tar.gz` backup/restore, OS-aware keyboard hints, portable POSIX storage paths and RFC 5987 UTF-8 download filenames.
>
> **Enterprise operations:** structured JSON logs with request IDs and credential redaction, Prometheus metrics (`/api/metrics`, opt-in via `METRICS_TOKEN`), strict CSP + security headers, controlled CORS, pinned HS256 JWT (iss/aud), startup config validation that refuses default secrets in production, unified error envelope with stable codes and `requestId`, OpenAPI 3.0 contract at `/api/openapi.yaml`, blocking DB migrations (advisory lock + checksum drift detection), parameterised connection pool and per-request timeouts.
>
> **Quick start:** `docker compose up -d --build` → http://localhost:3000
>
> **License:** Apache-2.0

[![CI](https://github.com/xhz0007/zhiSuNote/actions/workflows/ci.yml/badge.svg)](https://github.com/xhz0007/zhiSuNote/actions/workflows/ci.yml)
[![Node.js 22](https://img.shields.io/badge/node-22.x-339933.svg)](https://nodejs.org)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0ea5e9.svg)](#3-跨平台支持-windows--macos--linux)

# 知序 (Zhisu) - 企业级开源知识库系统

> 深度替代印象笔记 (Evernote) 的现代化企业开源知识库系统。基于 **Apache-2.0** 许可证，无任何商业闭源或侵权风险。融合 Notion 的呼吸感排版、Linear 的键盘效率与印象笔记的三栏高效组织工作流。支持 Claude Code、Codex 等编码智能体安全检索企业规范与架构设计文档。

---

## 一、系统架构与技术选型

### 1. 软件许可证 (Open Source License)
- **Apache License 2.0**：允许企业完全自由商用、私有化部署和二次开发，具备专利授权保护，杜绝 AGPL/GPL 传染性开源约束。

### 2. 核心技术栈架构
- **前端工作台**：React 18 + TypeScript + Vite + Tailwind CSS + Lucide Icons + Marked
- **设计系统**：Design System 2.0（三层背景 tokens、标准中文字体族、8pt 网格呼吸感留白、极轻阴影、命令面板）
- **后端服务**：Node.js 22 LTS + TypeScript + Express + Zod 严格数据校验
- **数据持久化**：PostgreSQL 16.8（单一可靠数据源，GIN 全文倒排索引、外键严格级联约束）
- **反向代理与网关**：Nginx 1.27 Alpine（HTTP/2，WebSocket 代理，100MB 上传限制，Gzip 压缩，透传 `X-Request-Id`；安全响应头统一由应用层输出避免重复）
- **存储与流式传输**：基于 **SHA-256 内容寻址哈希物理去重**，支持 HTTP Range `206 Partial Content` 范围流式传输与 `ETag` / `304 Not Modified` 客户端缓存。
- **混合 AI 网关**：Ollama 本地大模型 ($0 隐私合规) + 企业云端大模型接口，带脱敏审计日志与 Token 成本测算。

### 3. 跨平台支持 (Windows / macOS / Linux)

| 平台 | 推荐运行方式 | 开发 / 脚本环境 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows 10 / 11** (x64 / ARM64) | Docker Desktop (WSL2 后端) | PowerShell 5.1+ / PowerShell 7 / CMD / Git Bash | 提供 `.ps1` 包装脚本；Windows 保留文件名、非法字符、盘符路径自动处理 |
| **macOS 12+** (Intel / Apple Silicon) | Docker Desktop / Colima | zsh / bash | 自动显示 `⌘` 快捷键提示；备份路径默认落在系统临时目录 |
| **Linux** (x64 / ARM64) | Docker Engine + Compose v2（推荐生产） | bash / sh | 推荐生产部署；原生开发需 Node.js 22 与 PostgreSQL 16 |

**跨平台一致性设计**

- **数据可移植**：附件在数据库中的 `storage_path` 一律使用 POSIX 正斜杠（`files/<sha256>.ext`），迁移 `012_normalize_storage_paths.sql` 会自动归一化历史 Windows 反斜杠路径，数据库备份可在三个系统之间直接迁移。
- **文件名与编码**：上传文件名自动修复 UTF-8 被误判为 Latin-1 的中文乱码；导出与下载统一使用 RFC 6266 / RFC 5987 的 `filename*=UTF-8''…` 响应头，中文文件名在 Chrome / Edge / Safari / Firefox 均不再变成 `%E6%B5%8B…`；ZIP 条目强制 `/` 分隔、启用 UTF-8 标志并按大小写不敏感规则去重（避免 Windows / macOS 解压时同名覆盖）。
- **跨平台脚本**：备份/恢复统一由纯 Node 实现的 `scripts/backup.js` / `scripts/restore.js` 完成（`.sh` 与 `.ps1` 仅为薄包装），输出统一的 `.tar.gz` + `.sha256`；`.gitattributes` 保证 `.sh` 始终以 LF 检出，避免 Linux / macOS 上出现 `bash\r` 错误。
- **前端自适应**：自动识别 macOS 与 Windows/Linux 显示 `⌘K` 或 `Ctrl+K`；剪贴板复制在非 HTTPS 的局域网 HTTP 部署下自动降级为 `execCommand('copy')`；Markdown 预览内置 XSS 清洗并自动为附件图片附加访问令牌。
- **服务端健壮性**：支持 `SIGINT` / `SIGTERM` 优雅停机（Docker 与本地 Ctrl+C 均可），启动时自动加载仓库根目录或 `server/` 下的 `.env`，`STORAGE_DIR` 支持相对路径与 `~` 家目录写法；登录 / 注册接口按「客户端 IP + 路由」限流（`AUTH_RATE_LIMIT_*`，超限返回 `429` 与 `Retry-After`），仅在显式配置 `TRUST_PROXY` 时才信任 `X-Forwarded-For`；提供不依赖数据库的存活探针 `/api/health/live` 与带数据库延迟的就绪探针 `/api/health`。
- **Web 性能与安全**：响应启用 gzip/deflate 压缩、隐藏 `X-Powered-By` 并附带 `X-Content-Type-Options` / `X-Frame-Options` / `Referrer-Policy` / `Permissions-Policy` 基线安全头；带内容哈希的静态资源使用 `Cache-Control: immutable` 长期缓存，SPA 入口 `no-cache` 保证发版立即生效；前端按路由懒加载（登录页与工作区独立分包）、Vite `manualChunks` 拆分 React 与 Markdown 依赖，首屏仅加载必要代码。

### 4. 企业级可观测性与安全基线

| 能力 | 实现方式 | 关键配置 |
| :--- | :--- | :--- |
| **结构化日志** | `server/src/lib/logger.ts` 零依赖日志器：生产环境输出 JSON Lines（`time/level/service/version/msg` + 字段），开发环境彩色 pretty 输出；密码、token、Authorization、Cookie、apiKey 等字段与 URL 中的 `?token=` 一律脱敏为 `[REDACTED]` | `LOG_LEVEL`、`LOG_FORMAT=json\|pretty`、`NO_COLOR` |
| **请求追踪** | `middleware/requestContext.ts` 为每个请求分配/透传 `X-Request-Id`（客户端传入合法 ID 则原样回显），所有访问日志、错误响应体 `requestId` 与响应头一致，前端 `ApiError` 同时携带 `requestId`，便于跨端排障 | 请求头 `X-Request-Id` |
| **访问日志与指标** | 每个响应结束后记录 `method/path/route/status/durationMs/ip/userId`（`/api/health*` 探针成功时降为 debug）；`lib/metrics.ts` 采集请求计数、延迟直方图（累计分桶）、并发请求数、进程内存/运行时长、PostgreSQL 连接池状态与构建信息，以 Prometheus 文本格式暴露 | `METRICS_TOKEN`（未配置时 `/api/metrics` 返回 404 关闭；配置后需 `Authorization: Bearer <token>`，恒定时间比较） |
| **统一错误契约** | `lib/errors.ts` 将 `AppError`、Zod 校验、畸形 JSON、上传超限、未知异常统一归一化为 `{ error, code, details?, requestId }`；4xx/5xx 分级日志，生产环境 5xx 不回显内部异常信息；所有控制器校验失败统一走 `validationError()` | 错误码如 `VALIDATION_ERROR` / `INVALID_JSON` / `TOKEN_EXPIRED` / `ACCOUNT_DISABLED` / `RATE_LIMITED` 等 |
| **启动配置校验** | `validateEnv()` 在启动阶段快速失败：生产环境使用默认/过短的 `JWT_SECRET` 或默认 `DB_PASSWORD` 直接拒绝启动，非法 `PORT`/`DB_PORT` 报错，其余可疑配置输出警告；本地 Compose 通过 `ALLOW_INSECURE_DEFAULTS=true` 显式放行默认密钥，生产编排使用 `${VAR:?}` 强制填写 | `ALLOW_INSECURE_DEFAULTS`（仅本地编排） |
| **认证加固** | JWT 固定 `HS256` 算法并校验 `iss=zhisu`、`aud=zhisu-api`、`jti` 与 5 秒时钟容差；注册密码策略（≥8 位、≤72 位、含字母和数字）；登录成功/失败（未知邮箱、密码错误、账号禁用、仅 SSO 账号）均写入系统审计日志并记录来源 IP 与 User-Agent | `JWT_SECRET`（≥32 位随机）、`JWT_EXPIRES_IN` |
| **HTTP 安全基线** | 全局 Content-Security-Policy（`script-src 'self'`、`object-src 'none'`、`frame-ancestors 'self'` 等）、按 `req.secure` 条件下发 HSTS、`X-DNS-Prefetch-Control`、`X-Permitted-Cross-Domain-Policies`、`X-XSS-Protection: 0`；CORS 默认生产同源，`CORS_ORIGINS` 显式白名单（开发模式默认放行 Vite 源）；Nginx 不再重复下发安全头，统一由应用输出 | `CORS_ORIGINS`、`TRUST_PROXY` |
| **限流与超时** | 登录/注册按 IP+路由固定窗口限流；全部 `/api/*` 另有粗粒度 IP 限流；单请求处理超过 `REQUEST_TIMEOUT_MS` 返回 `503 REQUEST_TIMEOUT`；Node `keepAliveTimeout`/`headersTimeout`/`requestTimeout` 与 Nginx 上游保持参数对齐 | `AUTH_RATE_LIMIT_*`、`API_RATE_LIMIT_*`、`REQUEST_TIMEOUT_MS`、`KEEP_ALIVE_TIMEOUT_MS`、`SERVER_REQUEST_TIMEOUT_MS` |
| **数据库可靠性** | 连接池参数全部可调（`DB_POOL_MAX`、`DB_POOL_IDLE_TIMEOUT_MS`、`DB_CONNECTION_TIMEOUT_MS`、`DB_STATEMENT_TIMEOUT_MS`），`application_name=zhisu-server`；迁移执行使用 PostgreSQL 咨询锁避免多副本并发竞争，并校验已应用迁移的 SHA-256 校验和（文件被篡改/误改时拒绝启动） | 见环境变量表 |
| **API 契约** | `docs/openapi.yaml`（OpenAPI 3.0.3）覆盖运维、认证、笔记本、笔记、标签附件与 Agent v1 接口，运行期通过 `GET /api/openapi.yaml` 提供 | `docs/openapi.yaml` |

**生产环境最小验证**

```bash
# 就绪 / 存活探针
curl -s http://localhost:3000/api/health | head -c 300
curl -s http://localhost:3000/api/health/live

# Prometheus 抓取配置示例（METRICS_TOKEN 与 .env 保持一致）
# - job_name: zhisu
#   authorization: { type: Bearer, credentials: <METRICS_TOKEN> }
#   static_configs: [{ targets: ['zhisu:3000'] }]
#   metrics_path: /api/metrics
curl -s -H "Authorization: Bearer <METRICS_TOKEN>" http://localhost:3000/api/metrics | grep '^zhisu_http_requests_total'

# 容器日志为 JSON Lines，可直接被 Loki / ELK / 云日志服务采集
docker compose logs app | tail -n 5
```


---

## 二、系统功能全景图 (Feature Matrix: H0 → H5)

### 阶段 H0：字体与 Design System 2.0 视觉收口
- **标准中文字体栈**：全局统一应用 `"Microsoft YaHei"`, `"微软雅黑"`, `"PingFang SC"`, `"Hiragino Sans GB"`, `"Noto Sans SC"`, `"Source Han Sans SC"`, `"WenQuanYi Micro Hei"`, `"Segoe UI"`, `system-ui`, `-apple-system`, `sans-serif`，覆盖 Windows / macOS / Linux 三大平台的中文显示；等宽代码字体使用 `ui-monospace`, `SFMono-Regular`, `Menlo`, `Monaco`, `Consolas`, `"Liberation Mono"`, `"Courier New"`, `monospace`。
- **三层背景与留白**：Canvas / Surface / Elevated 三级背景分层，消除生硬硬线条，呼吸感布局对标 Linear + Notion。
- **命令面板 (Command Palette)**：<kbd>Cmd</kbd> + <kbd>K</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> 极速唤出，支持全文快速定位、新建笔记、切换外观、回收站直达与管理台调起。

### 阶段 H1：真实企业身份与组织拓扑
- **微软 Entra ID (Azure AD) 企业 SSO 认证**：支持标准 OIDC 协议，内置 `state` 与 `nonce` 防篡改校验，杜绝重放与 CSRF 攻击；支持根据企业邮箱自动开通与账号合并。
- **组织成员全生命周期治理**：支持成员邀请、账号启用/禁用（即刻吊销 JWT 凭证与踢出）、管理员角色提升与降级、防止管理员自禁用保护。
- **多工作空间 (Workspaces) 拓扑**：支持创建协作空间与私有空间，顶栏支持平滑切换空间与团队数据隔离。

### 阶段 H2：数据迁移与知识内容治理
- **Evernote ENEX 深度迁移与对账报告**：解析复杂 XML、标签集合、时间戳与二进制附件；提供可视化迁移对账明细并支持下载 Markdown 对账报告 (`/api/import/enex/report/download`)。
- **笔记本级与批量笔记 ZIP 导出**：支持整本笔记本或勾选多篇笔记打包导出为标准 PKZIP 压缩包，内置 Markdown 正文与 `attachments/` 附件子目录，支持直接浏览器下载。
- **双向笔记内链与反向链接 (Backlinks)**：支持 `[[笔记标题]]` 与笔记短链引用，编辑器抽屉支持查看反向链接（Backlinks），附带严格跨空间跨用户 RBAC 边界保护。
- **下载安全审计与限额管控**：管理员可针对笔记和附件设置下载权限开关、最大允许下载次数，并记录全量用户每一次下载动作的 IP、状态与时间。

### 阶段 H3：团队深度协作与通知中心
- **笔记评论系统 (Note Comments)**：支持在笔记侧栏发起协同讨论，支持父子层级回复与作者/管理员精细化删除审核。
- **智能 @Mention 解析与通知**：评论中输入 `@用户名` 自动正则匹配组织成员，并触发实时系统通知。
- **笔记共享协同通知**：向协作者授予 `viewer` / `editor` 权限时，自动向其通知中心发送共享提醒。
- **顶栏通知中心 (Notification Center)**：实时未读小红点角标，抽屉下拉支持单条标记已读、一键全标已读，点击直达对应笔记。

### 阶段 H4：管理合规、存储与数据生命周期
- **存储用量全景大盘**：监控有效笔记数、回收站笔记数、历史版本快照数、评论数、附件总数与落盘字节容量，对比企业总配额 (10 GB) 实时呈现使用百分比。
- **回收站保留生命周期治理 (Retention Policy)**：支持管理员自定义回收站保留天数 (1~3650 天)；提供「立即清理过期回收站」功能，物理永久擦除过期笔记并自动清理孤立磁盘附件。
- **全要素系统操作审计日志**：留存账号邀请、角色调配、状态启停、下载管控调整、保留策略更新及回收站清理日志，支持基于操作动作与起止日期 (`startDate`/`endDate`) 进行精准检索。

### 阶段 H5：性能优化与生产交付
- **大附件 HTTP Range 流式传输**：支持视频/音频/PDF 的断点续传与拖拽进度播放 (`206 Partial Content`)。
- **ETag 与条件请求优化**：计算弱/强 ETag 校验标识，命中缓存即返回 `304 Not Modified`，大幅减少企业出口带宽消耗。
- **生产级反向代理与编排**：提供标准化 `deploy/nginx.conf` 与 `deploy/docker-compose.prod.yml`，具备开箱即用的高并发负载与安全防护。

---

## 三、快捷键一览表

| 快捷键 | 功能说明 | 适用场景 |
| :--- | :--- | :--- |
| <kbd>Cmd</kbd> + <kbd>K</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> | 打开全局指令面板 (Command Palette) | 全局任意界面 |
| <kbd>N</kbd> | 新建笔记并聚焦编辑器 | 工作区任意界面（输入框外） |
| <kbd>/</kbd> | 快速聚焦顶栏全文检索输入框 | 工作区任意界面 |
| <kbd>Cmd</kbd> + <kbd>S</kbd> / <kbd>Ctrl</kbd> + <kbd>S</kbd> | 立即保存当前笔记 | 笔记编辑区 |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> / <kbd>Cmd</kbd> + <kbd>V</kbd> | 剪贴板截图直接上传并插入正文 | 笔记 Markdown 编辑框 |
| <kbd>Esc</kbd> | 快速关闭当前打开的弹窗或抽屉 | 模态框与面板活跃时 |

---

## 四、默认预设测试账号

| 账号邮箱 | 默认密码 | 角色 | 权限说明 |
| :--- | :--- | :--- | :--- |
| **alice@enterprise.com** | `AliceSecurePass123!` | 组织管理员 (Admin) | 拥有组织全部读写、治理、管理控制台与审计权限 |
| **bob@enterprise.com** | `BobSecurePass123!` | 协作成员 (Collaborator) | 用于跨租户隔离验证、笔记共享协作 (Viewer/Editor) 测试 |
| **frank_test@enterprise.com** | `FrankPassword123!` | 标准成员 (Member) | 用于组织普通成员权限测试及禁用/启用治理验证 |

---

## 五、RBAC 权限矩阵模型

| 操作功能 | 组织管理员 (Admin) | 工作区所有者 (Owner) | 笔记编辑者 (Editor) | 笔记只读者 (Viewer) |
| :--- | :---: | :---: | :---: | :---: |
| 浏览笔记正文与附件 | ✅ | ✅ | ✅ | ✅ |
| 查看文档大纲与阅读统计 | ✅ | ✅ | ✅ | ✅ |
| 发表评论与 @成员 | ✅ | ✅ | ✅ | ❌ |
| 导出笔记 (MD/ZIP/PDF) | ✅ (受控) | ✅ (受控) | ✅ (受控) | ✅ (受控) |
| 编辑笔记内容与重命名 | ✅ | ✅ | ✅ | ❌ |
| 笔记版本回滚与恢复 | ✅ | ✅ | ✅ | ❌ |
| 授予他人共享权限 | ✅ | ✅ | ✅ (若为Owner) | ❌ |
| 移入回收站 / 恢复 | ✅ | ✅ | ❌ | ❌ |
| 组织成员邀请与启停 | ✅ | ❌ | ❌ | ❌ |
| 下载限额与权限开关策略 | ✅ | ❌ | ❌ | ❌ |
| 回收站保留策略与物理清理 | ✅ | ❌ | ❌ | ❌ |
| 查看系统全量审计流水 | ✅ | ❌ | ❌ | ❌ |

---

## 六、环境变量配置参考

| 变量名 | 默认值 / 示例 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `3000` | 后端服务监听端口 |
| `HOST` | `0.0.0.0` | 后端监听地址（Docker 内必须为 `0.0.0.0`；仅本机访问可设为 `127.0.0.1`） |
| `NODE_ENV` | `production` | 运行环境模式 (`development` / `production`) |
| `DB_HOST` | `postgres` | PostgreSQL 主机地址 |
| `DB_PORT` | `5432` | PostgreSQL 端口 |
| `DB_NAME` | `antigravity_notes` | 数据库名称 |
| `DB_USER` | `notes_admin` | 数据库访问用户名 |
| `DB_PASSWORD` | 随机强口令 | 数据库访问口令；`NODE_ENV=production` 时使用默认口令会被启动校验拒绝（本地 Compose 通过 `ALLOW_INSECURE_DEFAULTS=true` 显式豁免） |
| `DB_POOL_MAX` | `20` | PostgreSQL 连接池最大连接数 |
| `DB_POOL_IDLE_TIMEOUT_MS` | `30000` | 连接池空闲连接回收时间（毫秒） |
| `DB_CONNECTION_TIMEOUT_MS` | `5000` | 从连接池获取连接的超时（毫秒） |
| `DB_STATEMENT_TIMEOUT_MS` | `60000` | 应用 SQL 语句超时（毫秒），迁移脚本不受此限制 |
| `JWT_SECRET` | 32位以上随机字符串 | JWT 签名密钥；生产环境必须设置 ≥32 位随机值（可用 `openssl rand -base64 48` 生成），否则拒绝启动 |
| `JWT_EXPIRES_IN` | `7d` | 用户登录凭据过期周期 |
| `TRUST_PROXY` | `false` | 仅在受信反向代理（Nginx / Ingress）之后设为 `1`（或跳数/受信网段），使 `req.ip` 使用 `X-Forwarded-For`；直连部署保持 `false` 防伪造 |
| `AUTH_RATE_LIMIT_MAX` | `30` | 登录 / 注册接口在单个窗口内同一客户端 IP + 路由允许的最大请求数，超限返回 `429` 与 `Retry-After` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` | 登录 / 注册限流窗口（毫秒），默认 15 分钟 |
| `API_RATE_LIMIT_MAX` | `1200` | 全部 `/api/*` 接口（不含健康检查与指标）的粗粒度 IP 限流阈值（次 / 窗口） |
| `API_RATE_LIMIT_WINDOW_MS` | `60000` | 通用 API 限流窗口（毫秒），默认 1 分钟 |
| `CORS_ORIGINS` | 空 | 允许跨域调用 API 的浏览器源，逗号分隔（如 `https://notes.example.com`）；留空时生产环境仅同源，开发环境默认放行 `http://localhost:5173` |
| `LOG_LEVEL` | `info` | 日志级别：`debug` / `info` / `warn` / `error` / `silent` |
| `LOG_FORMAT` | 生产 `json`<br>开发 `pretty` | 日志格式：`json`（结构化 JSON Lines，推荐生产采集）或 `pretty`（终端可读） |
| `METRICS_TOKEN` | 空 | Prometheus 指标抓取令牌；留空时 `/api/metrics` 返回 404 关闭，配置后需 `Authorization: Bearer <METRICS_TOKEN>` |
| `REQUEST_TIMEOUT_MS` | `120000` | 单个 `/api/*` 请求处理上限（毫秒），超时返回 `503 REQUEST_TIMEOUT` |
| `KEEP_ALIVE_TIMEOUT_MS` | `65000` | Node keep-alive 超时（毫秒），需高于 Nginx 上游 keepalive（60 秒） |
| `SERVER_REQUEST_TIMEOUT_MS` | `300000` | 接收完整请求（含大文件上传）的硬性上限（毫秒） |
| `ALLOW_INSECURE_DEFAULTS` | 未设置 | 仅用于本地 `docker-compose.yml`：允许 `NODE_ENV=production` 下使用内置默认 `JWT_SECRET` / `DB_PASSWORD`；生产部署（`deploy/docker-compose.prod.yml`）不得开启 |
| `STORAGE_DIR` | `/app/data/storage`（Docker）<br>`./data/storage`（原生） | 附件物理磁盘落盘目录；支持相对路径与 `~`，Windows 请使用 `D:/zhisu-data/storage` 或 `./data/storage` 之类的路径 |
| `MAX_UPLOAD_SIZE_MB` | `100` | 单文件最大上传限制 (MB) |
| `AZURE_AD_CLIENT_ID` | `<client-id-uuid>` | 微软 Entra ID 应用程序客户端 ID |
| `AZURE_AD_CLIENT_SECRET` | `<client-secret>` | 微软 Entra ID 客户端机密 |
| `AZURE_AD_TENANT_ID` | `common` / `<tenant-uuid>` | 微软 Entra ID 租户 ID |
| `AZURE_AD_REDIRECT_URI` | `https://your-domain.com/api/auth/microsoft/callback` | OIDC 身份认证重定向回调地址 |

### 命令行 / MCP 客户端环境变量（`bin/zhisu.js`）

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `ZHISU_BASE_URL` | `http://localhost:3000` | 知识库服务地址（优先级高于配置文件） |
| `ZHISU_TOKEN` | 无 | 用户或智能体 Bearer 访问令牌（优先级高于配置文件） |
| `ZHISU_TIMEOUT_MS` | `15000` | 请求超时毫秒数 |
| `ZHISU_CONFIG_DIR` | 各系统标准配置目录 | 自定义配置目录（便于测试或多环境隔离） |
| `NO_COLOR` | 未设置 | 设为任意值关闭终端彩色输出（非 TTY 环境自动关闭） |

---

## 七、运维部署与数据备份（跨平台）

### 1. 方式 A：Docker Compose 一键启动（Windows / macOS / Linux 通用）

前置条件：安装 Docker Desktop（Windows / macOS）或 Docker Engine + Compose v2（Linux）。

```bash
# 在项目根目录执行（Windows PowerShell / CMD、macOS、Linux 命令一致）
docker compose up -d --build

# 查看服务状态与日志
docker compose ps
docker compose logs -f app

# 访问地址
http://localhost:3000
```

> Dockerfile 为多阶段构建：`web-builder` 从 `web/` 源码构建前端，`server-builder` 编译后端 TypeScript，运行镜像只包含后端产物与构建后的静态资源。`npm run start` / `npm run stop` 为等价快捷命令。

### 2. 方式 B：本机原生开发（Node.js 22 + PostgreSQL 16）

```bash
# 1) 安装依赖、构建前端并同步到 server/public（Windows / macOS / Linux 通用）
npm run setup

# 2) 仅启动 PostgreSQL 容器（本机已安装 PostgreSQL 16 可跳过，并调整 .env 的 DB_HOST）
docker compose up -d postgres

# 3) 同时启动后端 (:3000) 与前端开发服务器 (:5173)，Ctrl+C 一起停止
npm run dev
```

- 复制 `.env.example` 为 `.env` 后按需修改 `DB_HOST=localhost`、`STORAGE_DIR=./data/storage` 等。
- 仅启动后端生产模式：`npm --prefix server run build && npm --prefix server start`。
- Windows 下无需 Git Bash，PowerShell / CMD 直接运行上述 `npm` 脚本即可；`scripts/dev.js` 会自动处理 `npm.cmd` 与子进程回收。

### 3. 方式 C：生产环境高可用部署（带 Nginx 反向代理）

```bash
cd deploy
# 生产编排强制要求显式提供强密钥（未设置会直接报错，不再回退到默认值）
export JWT_SECRET="$(openssl rand -base64 48)"
export DB_PASSWORD="<强数据库口令>"
# 可选：开启 Prometheus 指标（留空则 /api/metrics 关闭）；日志固定为 JSON Lines
export METRICS_TOKEN="<指标抓取令牌>"

docker compose -f docker-compose.prod.yml up -d --build

# 验证 Nginx 与 App 健康状态（curl 在 Windows 10+ 中已内置）
curl -s http://localhost/healthz
curl -s http://localhost/api/health
```

> 生产模式启动时会执行配置校验：`NODE_ENV=production` 且 `JWT_SECRET` 过短/为默认值、或 `DB_PASSWORD` 为默认值时进程直接退出并输出 JSON 错误日志，避免弱密钥被带上线。`deploy/docker-compose.prod.yml` 已使用 `${JWT_SECRET:?…}` / `${DB_PASSWORD:?…}` 在编排层提前拦截。

### 4. 数据备份与灾难恢复（统一格式，三平台一致）

备份与恢复逻辑全部位于纯 Node 脚本 `scripts/backup.js` / `scripts/restore.js`，不依赖 `tar`、`sha256sum`、`curl` 等平台工具，输出统一的 **`.tar.gz` 归档 + `.sha256` 校验文件**，内含 `database.dump`（PostgreSQL custom 格式）、`storage/`（附件原始目录）与 `manifest.json`。

```bash
# 备份（默认输出到 ./backups）
npm run backup
node scripts/backup.js --out D:/zhisu-backups        # 指定输出目录

# 恢复（自动校验 SHA-256 → 还原数据库与附件 → 健康检查）
npm run restore -- backups/zhisu_backup_20270101_120000.tar.gz
node scripts/restore.js backups/zhisu_backup_20270101_120000.tar.gz --skip-health
```

兼容原有脚本入口（内部均委托给 Node 脚本）：

```bash
# Linux / macOS / Git Bash
./scripts/backup.sh backups
./scripts/restore.sh backups/zhisu_backup_20270101_120000.tar.gz

# Windows PowerShell（若执行策略受限请加 -ExecutionPolicy Bypass）
powershell -ExecutionPolicy Bypass -File scripts/backup.ps1 -OutputDir "D:\zhisu-backups"
powershell -ExecutionPolicy Bypass -File scripts/restore.ps1 -BackupArchive "backups\zhisu_backup_20270101_120000.tar.gz"
```

可通过环境变量覆盖容器名与数据库参数（Compose 使用非默认容器名/库名时）：

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `ZHISU_PG_CONTAINER` | `note_postgres` | PostgreSQL 容器名 |
| `ZHISU_APP_CONTAINER` | `note_app` | 应用容器名 |
| `DB_USER` / `DB_NAME` | `notes_admin` / `antigravity_notes` | 数据库用户与库名 |
| `ZHISU_HEALTH_URL` | `http://localhost:3000/api/health` | 恢复后的健康检查地址 |

> 备份前请确认容器处于运行状态（`docker ps`）。若未启动 Docker 守护进程，脚本会给出明确的中文错误提示并清理临时目录。

### 5. 跨平台注意事项

- **换行符**：仓库通过 `.gitattributes` 强制 `*.sh` 以 LF 检出、`*.ps1` 以 CRLF 检出；修改脚本后请勿手工提交 CRLF 的 `.sh` 文件。
- **Linux 可执行权限**：通过 ZIP 下载源码后如提示 `Permission denied`，执行 `chmod +x scripts/*.sh`。
- **Windows 路径**：`.env` 中 `STORAGE_DIR` 推荐使用正斜杠（`D:/zhisu-data/storage`）或相对路径（`./data/storage`），避免反斜杠被当作转义字符。
- **`localhost` 与 `127.0.0.1`**：如果 Windows 上访问 `http://localhost:3000` 出现连接被拒绝，请改用 `http://127.0.0.1:3000`（部分网络环境优先解析 IPv6 `::1`）。
- **防火墙**：局域网内其他设备访问时，放行 3000 端口（Windows Defender 防火墙 / `ufw allow 3000`），并将 `HOST` 设为 `0.0.0.0`。

---

## 八、全量自动化测试与质量门禁

项目配备了严格的分阶段自动化测试套件、跨平台回归测试与全量端到端 (E2E) 门禁脚本：

```bash
# 0. 跨平台与细节修复回归（无需数据库 / Docker / 外网，本地模拟服务即可运行）
node scripts/verify_cross_platform.js      # 或: npm run test:cross-platform

# 1. 运行 Stage H1 (Entra ID SSO, 组织成员与工作区拓扑)
node scripts/verify_stage_h1.js

# 2. 运行 Stage H2 (ENEX 导入对账, 笔记本/批量 ZIP 导出, 双向内链 RBAC)
node scripts/verify_stage_h2.js

# 3. 运行 Stage H3 (笔记评论协同, @Mention 即时通知, 共享通知中心)
node scripts/verify_stage_h3.js

# 4. 运行 Stage H4 (存储用量指标, 回收站保留策略与清理, 操作审计检索)
node scripts/verify_stage_h4.js

# 5. 运行 Stage H5 全量生产门禁 (Master E2E Gate: 包含 H0-H5 与 HTTP Range 流式传输验证)
node scripts/verify_e2e_gate.js

# 6. 运行 Stage I1+I2 智能体底座与 Context Pack 验收
node scripts/verify_agent_api.js

# 7. MCP stdio 协议验收（需先启动服务，并通过 ZHISU_TOKEN 提供有效访问令牌）
ZHISU_TOKEN="<token>" node scripts/test_mcp_stdio.js
```

`verify_cross_platform.js` 共 **118 项**检查，覆盖：文件名校验与乱码修复、RFC 5987 下载响应头、POSIX 存储路径与路径穿越防护、ZIP 条目规范化、纯 Node `tar.gz` 归档往返（含中文文件名）、CLI 配置/诊断/`mcp install`、MCP JSON-RPC 协议（初始化协商、工具调用、错误语义、批量请求）、前端构建产物与分包；真实启动 Express 应用后的运行期 HTTP 行为（安全头/CSP、gzip 压缩、静态资源不可变缓存、SPA 深链接回退、`X-Request-Id` 透传与生成、畸形 JSON 400 `INVALID_JSON`、注册密码策略、统一 404 错误契约、CORS 白名单、`/api/metrics` 令牌保护、`/api/openapi.yaml`、登录 429 限流）；以及企业级能力单测（结构化日志 JSON/pretty/级别过滤/敏感字段与 URL 令牌脱敏、`validateEnv` 配置校验规则、错误归一化、JWT `HS256/iss/aud/jti` 与签发者校验、连接池统计、Prometheus 指标与令牌鉴权、迁移咨询锁与校验和检测、生产编排/CI/Nginx/OpenAPI 静态契约）。

> **持续集成 (CI)**：仓库内置 GitHub Actions 工作流 `.github/workflows/ci.yml`，在 **Ubuntu / Windows / macOS** 三个平台矩阵上使用 Node.js 22 执行 `npm run setup`、后端编译、CLI 冒烟与 `npm run test:cross-platform`，无需数据库或 Docker 即可验证跨平台行为；Ubuntu 任务还会执行 `npm audit --omit=dev --audit-level=high` 阻断高危生产依赖漏洞，`docker-build` 任务构建生产镜像并校验 `/app/dist`、`/app/public`、`/app/docs/openapi.yaml` 与运行时依赖。

> 仓库根目录下的 `test_*.ps1` 与 `scripts/verify_e2e_frontend.ps1` 为 Windows PowerShell 自动化脚本，依赖已启动的完整服务与种子数据；其他平台请使用上面的 Node 验证脚本。

---

## 九、编码智能体接入 (Coding Agent & MCP Integration)

知序内置专为 **Claude Code**、**OpenAI Codex** 及企业内部 Agent 设计的安全只读知识底座，使智能体能够精准检索团队代码规范、架构方案与技术设计文档。

### 1. 安全与架构原则
- **禁止直连数据库**：智能体通过标准 HTTP RESTful API 或 stdio MCP Server 访问，严禁任何数据库直连。
- **严格继承人权 RBAC**：智能体调用时必须携带成员 Bearer Token，完全继承调用方的数据权限，未授权的私有笔记绝对不可见（返回 403 / 404 或空结果）。
- **全量审计留痕**：每一次检索 (`AGENT_SEARCH`)、单篇读取 (`AGENT_NOTE_READ`) 与上下文打包 (`AGENT_CONTEXT_PACK`) 均实时记录到系统审计流水 (`system_audit_logs`)。

### 2. 一键接入编码客户端（推荐，Windows / macOS / Linux 通用）

先用 CLI 保存服务地址与访问令牌（令牌会写入当前系统的用户配置目录，权限 `0600`，MCP 进程会自动读取，无需在客户端配置里明文重复填写）：

```bash
node bin/zhisu.js login http://localhost:3000 "<your_bearer_token>"
node bin/zhisu.js doctor        # 检查 Node 版本、服务健康状态与令牌鉴权
```

然后自动写入对应客户端的 MCP 配置（`command` 使用当前 `node` 的绝对路径，GUI 客户端在未加载 shell PATH 时也能正常启动）：

```bash
# 自动探测已安装的客户端；也可显式指定 claude-code | codex | cursor | claude-desktop
node bin/zhisu.js mcp install claude-code
node bin/zhisu.js mcp install codex
node bin/zhisu.js mcp install cursor
node bin/zhisu.js mcp install claude-desktop

# 仅打印配置片段（不写文件），或覆盖已有 zhisu 配置
node bin/zhisu.js mcp install codex --print
node bin/zhisu.js mcp install claude-code --force
```

各客户端配置文件位置：

| 客户端 | Windows | macOS | Linux |
| :--- | :--- | :--- | :--- |
| Claude Code | `%USERPROFILE%\.claude.json` | `~/.claude.json` | `~/.claude.json` |
| OpenAI Codex | `%USERPROFILE%\.codex\config.toml`（TOML） | `~/.codex/config.toml`（TOML） | `~/.codex/config.toml`（TOML） |
| Cursor | `%USERPROFILE%\.cursor\mcp.json` | `~/.cursor/mcp.json` | `~/.cursor/mcp.json` |
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` | `~/Library/Application Support/Claude/claude_desktop_config.json` | `~/.config/Claude/claude_desktop_config.json` |

手动配置等价片段（Claude Code / Cursor / Claude Desktop 使用 JSON，Codex 使用 TOML）：

```json
{
  "mcpServers": {
    "zhisu": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": ["D:/code/zhiSuNote/bin/zhisu-mcp.js"],
      "env": {
        "ZHISU_BASE_URL": "http://localhost:3000",
        "ZHISU_TOKEN": "YOUR_ZHISU_BEARER_JWT_TOKEN"
      }
    }
  }
}
```

```toml
# ~/.codex/config.toml
[mcp_servers.zhisu]
command = "node"
args = ["/absolute/path/to/bin/zhisu-mcp.js"]
env = { ZHISU_BASE_URL = "http://localhost:3000", ZHISU_TOKEN = "YOUR_ZHISU_BEARER_JWT_TOKEN" }
```

> macOS / Linux 上路径写 `/absolute/path/to/bin/zhisu-mcp.js` 即可；Windows 推荐使用正斜杠或 JSON 转义的双反斜杠。使用 `zhisu login` 后 `env` 可省略（会自动读取配置文件）。

内置 4 大只读 MCP Tools：
- `search_notes`：在知识库中按关键词、笔记本或标签搜索设计规范与技术文档。
- `get_note`：根据笔记 ID 获取完整 Markdown 正文内容与元数据。
- `list_notebooks`：列出当前账号有权访问的所有知识笔记本及笔记统计。
- `get_context_pack`：合并多篇相关规范为单一 Markdown 上下文，适合在代码重构或新功能设计前一键注入 LLM。

### 3. OpenAI Codex / 内部 Agent 接入配置 (RESTful API 模式)
在 Python / TypeScript 或外部 Agent 工作流中，直接调用 `/api/agent/v1` 端点：

```bash
# 1. 搜索相关技术规范
curl -s -H "Authorization: Bearer $ZHISU_TOKEN" \
  "http://localhost:3000/api/agent/v1/search?q=API设计规范&limit=5"

# 2. 读取单篇详细 Markdown
curl -s -H "Authorization: Bearer $ZHISU_TOKEN" \
  "http://localhost:3000/api/agent/v1/notes/{noteId}"

# 3. 提取特定笔记本或标签的打包上下文 (自动超长截断)
curl -s -H "Authorization: Bearer $ZHISU_TOKEN" \
  "http://localhost:3000/api/agent/v1/context/pack?notebookId={notebookId}&maxChars=50000"
```

### 4. 命令行 CLI 工具 (`bin/zhisu.js`)

工程根目录下内置零依赖跨平台 CLI（只需 Node.js 18+，推荐 `npm link` 后直接使用 `zhisu` 命令，或通过 `node bin/zhisu.js` 调用）：

```bash
# 保存连接配置（交互输入时令牌隐藏显示）
zhisu login http://localhost:3000 "<your_token>"
zhisu config                                   # 查看当前生效配置与来源
zhisu doctor                                   # 环境、服务与令牌连通性诊断

# 搜索技术规范
zhisu search "架构设计" --limit 10

# 获取单篇笔记正文
zhisu get "3c63e1a5-054d-4922-a8bc-d2d6a5d2687a"

# 打包指定笔记本的全部规范文档并输出为本地 Markdown 文件
zhisu pack --notebook "aa9f301c-4e9b-4a7e-b49d-2dccf783a998" --max-chars 30000 --out context.md
```

不用 `zhisu login` 时也可以按系统设置环境变量：

```bash
# macOS / Linux / Git Bash
export ZHISU_TOKEN="your_bearer_token"
export ZHISU_BASE_URL="http://localhost:3000"

# Windows PowerShell
$env:ZHISU_TOKEN="your_bearer_token"
$env:ZHISU_BASE_URL="http://localhost:3000"

# Windows CMD
set ZHISU_TOKEN=your_bearer_token
set ZHISU_BASE_URL=http://localhost:3000
```

CLI 配置文件位于各系统标准目录：Windows `%APPDATA%\zhisu\config.json`、macOS `~/Library/Application Support/zhisu/config.json`、Linux `~/.config/zhisu/config.json`（可用 `ZHISU_CONFIG_DIR` 覆盖）。优先级：环境变量 > 配置文件 > 默认值。

---

## 十、跨平台常见问题 (FAQ)

| 现象 | 原因 | 解决方案 |
| :--- | :--- | :--- |
| Windows 上 `localhost:3000` 无法访问 | 系统优先解析 IPv6 `::1` | 改用 `http://127.0.0.1:3000`，或设置 `ZHISU_BASE_URL` |
| Linux / macOS 执行 `./scripts/backup.sh` 报 `bash\r: No such file or directory` | 脚本被转成了 CRLF | 仓库已用 `.gitattributes` 强制 LF；已有文件可执行 `sed -i 's/\r$//' scripts/*.sh` |
| 下载的中文文件名变成 `%E6%B5%8B%E8%AF%95.md` | 旧版本 `Content-Disposition` 直接 percent-encode | 已升级为 RFC 5987 `filename*=UTF-8''…`，重新构建服务即可 |
| 上传的中文文件名显示为 `æµ‹è¯•.png` | 客户端以 Latin-1 解码了 UTF-8 文件名 | 服务端会自动修复乱码，无需手工改名 |
| 附件图片在预览中显示为裂图 | `<img>` 请求无法携带 `Authorization` 头 | 已在前端为附件 URL 自动附加 `?token=`，并支持 Markdown 预览自动重写 |
| 局域网 HTTP 部署下点击复制无反应 | 非安全上下文禁用 `navigator.clipboard` | 已内置 `execCommand('copy')` 降级方案 |
| Windows PowerShell 运行 `.ps1` 被禁止 | 默认执行策略限制 | `powershell -ExecutionPolicy Bypass -File scripts\backup.ps1` |
| Docker 备份提示找不到 `docker` 命令 | Docker Desktop / Engine 未启动或未加入 PATH | 启动 Docker 后重试；`docker ps` 应能正常输出 |
| 旧库在 Linux 上读不到 Windows 上传的附件 | 历史数据里 `storage_path` 使用反斜杠 | 启动时自动执行迁移 `012_normalize_storage_paths.sql`，无需手工处理 |

---

## 十一、参与贡献、安全与版本记录

- **参与贡献**：开发环境搭建、代码规范、跨平台编码约定与 PR 检查清单见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- **安全策略**：漏洞私密报告渠道、支持版本与安全设计要点见 [SECURITY.md](SECURITY.md)。
- **API 契约**：OpenAPI 3.0 描述见 [docs/openapi.yaml](docs/openapi.yaml)，运行期可通过 `GET /api/openapi.yaml` 获取。
- **更新日志**：版本变更历史见 [CHANGELOG.md](CHANGELOG.md)（当前版本 `1.2.0`）。
