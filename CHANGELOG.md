# 更新日志 (Changelog)

本文件记录知序 (Zhisu) 的重要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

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
