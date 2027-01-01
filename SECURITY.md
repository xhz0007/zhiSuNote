# 安全策略 (Security Policy)

## 支持的版本

| 版本 | 是否接收安全更新 |
| :--- | :---: |
| `1.2.x` | ✅ |
| `< 1.2` | ❌ |

## 报告漏洞

**请勿在公开 Issue 中披露漏洞细节。**

请通过 GitHub 私密漏洞报告（Security Advisories）提交：

<https://github.com/xhz0007/zhiSuNote/security/advisories/new>

为便于快速定位，请在报告中尽量包含：

- 受影响的版本、组件或接口（如 `/api/agent/v1/search`、`bin/zhisu.js`、某个上传/导出流程）
- 复现步骤或最小 PoC（不包含真实生产数据）
- 影响评估（越权、信息泄露、拒绝服务、XSS 等）
- 可选：修复建议或补丁

我们会在 **72 小时**内确认收到并给出初步评估，在修复版本发布后公开致谢（如你愿意）。

## 安全设计要点

- **身份认证**：密码使用 bcrypt 哈希存储且执行强度策略（8–72 位，需包含字母与数字）；JWT 固定 `HS256` 并校验 `iss` / `aud` / `jti` 与 5 秒时钟容差；登录 / 注册接口按「客户端 IP + 路由」固定窗口限流（`AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS`），超限返回 `429` 与 `Retry-After`；登录成功与失败（未知邮箱、密码错误、账号禁用、仅 SSO 账号）均写入系统审计日志并记录来源 IP 与 User-Agent。
- **启动配置校验**：生产环境（`NODE_ENV=production`）使用默认或不足 32 位的 `JWT_SECRET`、默认 `DB_PASSWORD` 时进程拒绝启动；本地 Compose 只能通过显式 `ALLOW_INSECURE_DEFAULTS=true` 放行，生产编排使用 `${VAR:?}` 强制填写。
- **代理信任边界**：仅在显式配置 `TRUST_PROXY` 时才信任 `X-Forwarded-For`（生产环境的 `deploy/docker-compose.prod.yml` 已固定为 `TRUST_PROXY=1` 并置于 Nginx 之后），避免客户端伪造来源 IP 绕过限流。
- **授权**：RBAC 在每次请求时重新校验；智能体 API 严格继承调用者权限，并记录 `AGENT_SEARCH` / `AGENT_NOTE_READ` / `AGENT_CONTEXT_PACK` 审计日志；无权访问统一返回 403 / 404。
- **文件与路径**：存储相对路径统一 POSIX 正斜杠并阻断 `..` 路径穿越；上传文件名修复 UTF-8/Latin-1 乱码、过滤控制字符与 Windows 保留设备名；下载响应使用 RFC 6266 / RFC 5987 编码，避免响应头注入。
- **Web 安全**：Markdown 预览经 DOM 清洗后渲染（移除脚本、内嵌框架、事件属性与 `javascript:` 链接）；响应隐藏 `X-Powered-By` 并附带 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy`、`Cross-Origin-Resource-Policy`、严格 `Content-Security-Policy`（`script-src 'self'`、`object-src 'none'`、`frame-ancestors 'self'`），HTTPS 请求按条件下发 HSTS；CORS 默认生产同源，跨域需显式 `CORS_ORIGINS` 白名单。
- **输入与错误处理**：请求体使用 Zod 校验；畸形 JSON、超限上传、未知异常统一归一化为 `{ error, code, requestId }`，生产环境 5xx 不回显内部异常信息；`/api/*` 设有通用 IP 限流与请求超时保护（`API_RATE_LIMIT_*`、`REQUEST_TIMEOUT_MS`）。
- **日志与指标**：结构化日志对 password / token / authorization / cookie / apiKey 字段与 URL 中 `?token=` 自动脱敏；`/api/metrics` 默认关闭，仅在配置 `METRICS_TOKEN` 后要求 `Authorization: Bearer`（恒定时间比较）。
- **依赖安全**：服务端生产依赖执行 `npm audit --omit=dev` 为 0 已知漏洞；CI 在 Ubuntu / Windows / macOS 三平台构建并运行回归验证，Ubuntu 任务额外以 `--audit-level=high` 阻断高危生产依赖漏洞，另含 Docker 镜像构建检查。

## 生产部署建议

1. 首次部署前修改 `.env` 中的 `DB_PASSWORD` 与 `JWT_SECRET`（至少 32 位随机字符），不要使用示例默认值——生产模式下未设置会直接拒绝启动。
2. 通过 `deploy/docker-compose.prod.yml` 在 Nginx 后以 HTTPS 暴露服务；不要将 PostgreSQL（`5432`）直接暴露到公网。
3. 按需调整 `MAX_UPLOAD_SIZE_MB` 与 `AUTH_RATE_LIMIT_MAX`，定期使用 `npm run backup` 备份并妥善保管 `.sha256` 校验文件。
4. 若前置了其他网关或负载均衡，请正确配置 `TRUST_PROXY`（跳数或受信网段），不要随意开启。
5. 关注 GitHub Security Advisories 与本文件顶部的支持版本说明，及时升级到已修复版本。
