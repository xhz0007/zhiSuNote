# 贡献指南 (Contributing Guide)

感谢你愿意为 **知序 (Zhisu)** 做出贡献！无论是缺陷修复、文档改进、跨平台兼容性反馈还是新功能建议，都欢迎提交 Issue 或 Pull Request。

## 开发环境

- **Node.js**：>= 18（推荐 22 LTS，与 Docker 镜像和 CI 一致）
- **npm**：10+（随 Node 22 附带）
- **PostgreSQL**：16（可用 Docker 仅启动数据库，无需本机安装）
- **Docker**：可选，用于运行 PostgreSQL 或完整容器化环境
- **操作系统**：Windows 10/11、macOS 12+、Linux 均可，CI 会在三个平台同时验证

## 快速开始

```bash
# 1) 安装 server / web 依赖、构建前端并同步到 server/public
npm run setup

# 2) 启动 PostgreSQL（本机已有 PostgreSQL 16 可跳过，并将 .env 的 DB_HOST 改为 localhost）
docker compose up -d postgres

# 3) 复制并按需修改 .env
cp .env.example .env

# 4) 同时启动后端 (:3000) 与前端开发服务器 (:5173)，Ctrl+C 一起停止
npm run dev
```

仅需后端时：`npm --prefix server run build && npm --prefix server start`。

## 项目结构

```text
bin/                  零依赖 CLI 与 MCP stdio 服务端 (zhisu / zhisu-mcp)
scripts/              跨平台 Node 脚本（setup / dev / backup / restore / 验证）
server/src/           Express + TypeScript API（modules / middleware / db / utils）
web/src/              React 18 + Vite + Tailwind 前端
server/public/        前端构建产物（由 `npm run setup` 或构建脚本生成并同步）
deploy/               生产部署配置（Nginx + Docker Compose）
```

## 修改代码后的验证

提交 PR 前请在本地至少运行：

```bash
npm run build:server                 # TypeScript 编译
npm run build:web                    # 前端类型检查与生产构建
npm run test:cross-platform          # 跨平台回归验证（无需数据库 / Docker / 外网）
```

- 如果修改了前端源码，记得将 `web/dist` 重新同步到 `server/public`：直接运行 `npm run setup`（或 `npm run build:web` 后手动复制）。
- 依赖数据库的 `scripts/verify_stage_*.js`、`scripts/verify_e2e_*.js`、`npm run test:mcp` 需要先启动完整服务并准备好种子数据；`test:mcp` 通过环境变量 `ZHISU_TOKEN` 提供令牌。
- 涉及依赖变更时，请提交更新后的 `package-lock.json`，并确认 `npm --prefix server audit --omit=dev` 无已知漏洞。

## 跨平台编码约定

- **换行符**：仓库通过 `.gitattributes` 固定 `*.sh` 为 LF、`*.ps1` 为 CRLF，其余文本为 LF，请勿手动改回。
- **路径**：Node 脚本中一律使用 `path.join` / `path.resolve`，禁止拼接 `/` 或 `\`；ESM 中获取目录请使用 `fileURLToPath(import.meta.url)`，不要使用 `new URL(...).pathname`。
- **存储路径**：写入数据库的 `storage_path` 必须使用 POSIX 正斜杠，并通过 `server/src/utils/storage.ts` 的辅助函数生成与解析。
- **文件名**：上传 / 导出文件名请使用 `server/src/utils/filename.ts` 中的 `sanitizeFilename`、`normalizeUploadFilename` 与 `contentDisposition`。
- **脚本**：跨平台脚本统一用 Node 实现（`.sh` / `.ps1` 仅作薄包装），避免依赖 `tar`、`sha256sum`、`sed` 等平台差异较大的工具。
- **前端**：快捷键提示使用 `web/src/lib/platform.ts` 的 `shortcutLabel`，剪贴板使用 `web/src/lib/clipboard.ts` 的 `copyText`，不要直接写 `Cmd` 或未降级的 `navigator.clipboard`。
- **测试脚本**：不要硬编码过期令牌或本机绝对路径；通过环境变量或命令行参数注入配置。

## 提交规范

- 提交信息建议遵循 [Conventional Commits](https://www.conventionalcommits.org/)：`feat:`、`fix:`、`docs:`、`perf:`、`refactor:`、`test:`、`chore:`，可附带 `scope`（如 `fix(export): …`）。
- 一个 PR 尽量聚焦单一主题；行为变更请同步更新 `README.md` 与 `CHANGELOG.md`。
- 新增接口或配置项时，请补充默认值、`.env.example` 说明以及相应的验证检查（`scripts/verify_cross_platform.js` 或对应阶段脚本）。
- 请确保 CI（Ubuntu / Windows / macOS 矩阵 + Docker 构建）全部通过后再请求合并。

## 报告问题

- 普通缺陷与功能建议请使用 GitHub Issues，并注明操作系统、Node 版本、复现步骤与相关日志。
- 安全漏洞请勿公开提交 Issue，请按 [SECURITY.md](SECURITY.md) 中的私密渠道报告。
