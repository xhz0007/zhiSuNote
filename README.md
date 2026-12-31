> **English Overview** — Zhisu (知序) is a self-hosted, open-source (Apache-2.0) enterprise knowledge base and note-taking platform — an open alternative to Evernote / Notion for teams. It ships with role-based access control (RBAC), multi-workspace isolation, Evernote ENEX migration, note version history, comments & @mentions, PostgreSQL full-text search, audit logs, download governance, a hybrid AI gateway (Ollama / OpenAI-compatible providers), and a read-only **MCP server + REST API for coding agents such as Claude Code and OpenAI Codex**, so agents can retrieve team architecture docs and coding standards under the caller's own permissions with a full audit trail.
>
> **Stack:** React 18 + TypeScript + Vite + Tailwind CSS · Node.js 22 + Express + Zod · PostgreSQL 16 · Nginx · Docker Compose
>
> **Quick start:** `docker compose up -d --build` → http://localhost:3000
>
> **License:** Apache-2.0

# 知序 (Zhisu) - 企业级开源知识库系统

> 深度替代印象笔记 (Evernote) 的现代化企业开源知识库系统。基于 **Apache-2.0** 许可证，无任何商业闭源或侵权风险。融合 Notion 的呼吸感排版、Linear 的键盘效率与印象笔记的三栏高效组织工作流。支持 Claude Code、Codex 等编码智能体安全检索企业规范与架构设计文档。

---

## 一、系统架构与技术选型

### 1. 软件许可证 (Open Source License)
- **Apache License 2.0**：允许企业完全自由商用、私有化部署和二次开发，具备专利授权保护，杜绝 AGPL/GPL 传染性开源约束。

### 2. 核心技术栈架构
- **前端工作台**：React 18 + TypeScript + Vite + Tailwind CSS + Lucide Icons + Marked + KaTeX
- **设计系统**：Design System 2.0（三层背景 tokens、标准中文字体族、8pt 网格呼吸感留白、极轻阴影、命令面板）
- **后端服务**：Node.js 22 LTS + TypeScript + Express + Zod 严格数据校验
- **数据持久化**：PostgreSQL 16.8（单一可靠数据源，GIN 全文倒排索引、外键严格级联约束）
- **反向代理与网关**：Nginx 1.27 Alpine（HTTP/2, WebSocket 代理, 100MB 上传限制, Gzip 压缩, 安全响应头）
- **存储与流式传输**：基于 **SHA-256 内容寻址哈希物理去重**，支持 HTTP Range `206 Partial Content` 范围流式传输与 `ETag` / `304 Not Modified` 客户端缓存。
- **混合 AI 网关**：Ollama 本地大模型 ($0 隐私合规) + 企业云端大模型接口，带脱敏审计日志与 Token 成本测算。

---

## 二、系统功能全景图 (Feature Matrix: H0 → H5)

### 阶段 H0：字体与 Design System 2.0 视觉收口
- **标准中文字体栈**：全局统一应用 `"Microsoft YaHei", "微软雅黑", "PingFang SC", "Noto Sans SC", "Segoe UI", system-ui, -apple-system, sans-serif`，等宽代码字体支持 `monospace`。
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
| `NODE_ENV` | `production` | 运行环境模式 (`development` / `production`) |
| `DB_HOST` | `postgres` | PostgreSQL 主机地址 |
| `DB_PORT` | `5432` | PostgreSQL 端口 |
| `DB_NAME` | `antigravity_notes` | 数据库名称 |
| `DB_USER` | `notes_admin` | 数据库访问用户名 |
| `DB_PASSWORD` | `notes_prod_pass_secure_987` | 数据库访问口令 |
| `JWT_SECRET` | 32位以上随机字符串 | JWT 签名加密密钥 (生产环境务必替换) |
| `JWT_EXPIRES_IN` | `7d` | 用户登录凭据过期周期 |
| `STORAGE_DIR` | `/app/data/storage` | 附件物理磁盘落盘目录 |
| `MAX_UPLOAD_SIZE_MB` | `100` | 单文件最大上传限制 (MB) |
| `AZURE_AD_CLIENT_ID` | `<client-id-uuid>` | 微软 Entra ID 应用程序客户端 ID |
| `AZURE_AD_CLIENT_SECRET` | `<client-secret>` | 微软 Entra ID 客户端机密 |
| `AZURE_AD_TENANT_ID` | `common` / `<tenant-uuid>` | 微软 Entra ID 租户 ID |
| `AZURE_AD_REDIRECT_URI` | `https://your-domain.com/api/auth/microsoft/callback` | OIDC 身份认证重定向回调地址 |

---

## 七、运维部署与数据备份

### 1. 开发与测试环境启动
```bash
# 启动基础开发依赖容器
docker compose up -d --build

# 访问地址
http://localhost:3000
```

### 2. 生产环境高可用部署 (带 Nginx 反代)
```bash
cd deploy
docker compose -f docker-compose.prod.yml up -d --build

# 验证 Nginx 与 App 健康状态
curl -s http://localhost/healthz
curl -s http://localhost/api/health
```

### 3. 数据备份与灾难恢复
#### PostgreSQL 数据库快照备份：
```bash
docker exec -t note_postgres pg_dump -U notes_admin antigravity_notes > backup_$(date +%Y%m%d_%H%M%S).sql
```

#### 附件物理存储卷归档备份：
```bash
docker run --rm -v note_app_storage:/data -v $(pwd):/backup alpine tar czf /backup/attachments_$(date +%Y%m%d).tar.gz /data
```

#### 恢复数据库：
```bash
docker exec -i note_postgres psql -U notes_admin antigravity_notes < backup_20261014.sql
```

---

## 八、全量自动化测试与质量门禁

项目配备了严格的分阶段自动化测试套件与全量端到端 (E2E) 门禁脚本：

```bash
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
```

---

## 九、编码智能体接入 (Coding Agent & MCP Integration)

知序内置专为 **Claude Code**、**OpenAI Codex** 及企业内部 Agent 设计的安全只读知识底座，使智能体能够精准检索团队代码规范、架构方案与技术设计文档。

### 1. 安全与架构原则
- **禁止直连数据库**：智能体通过标准 HTTP RESTful API 或 stdio MCP Server 访问，严禁任何数据库直连。
- **严格继承人权 RBAC**：智能体调用时必须携带成员 Bearer Token，完全继承调用方的数据权限，未授权的私有笔记绝对不可见（返回 403 / 404 或空结果）。
- **全量审计留痕**：每一次检索 (`AGENT_SEARCH`)、单篇读取 (`AGENT_NOTE_READ`) 与上下文打包 (`AGENT_CONTEXT_PACK`) 均实时记录到系统审计流水 (`system_audit_logs`)。

### 2. Claude Code 接入配置 (MCP 模式)
在您的 Claude Code 配置文件（或 `~/.claude.json` / Claude Desktop `claude_desktop_config.json`）中添加以下 MCP Server 配置：

```json
{
  "mcpServers": {
    "zhisu": {
      "command": "node",
      "args": ["/absolute/path/to/bin/zhisu-mcp.js"],
      "env": {
        "ZHISU_BASE_URL": "http://localhost:3000",
        "ZHISU_TOKEN": "YOUR_ZHISU_BEARER_JWT_TOKEN"
      }
    }
  }
}
```

内置 4 大 MCP Tools：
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
工程根目录下已内置跨平台 CLI 工具：

```bash
export ZHISU_TOKEN="your_bearer_token"

# 搜索技术规范
node bin/zhisu.js search "架构设计"

# 获取单篇笔记正文
node bin/zhisu.js get "3c63e1a5-054d-4922-a8bc-d2d6a5d2687a"

# 打包指定笔记本的全部规范文档并输出为本地 Markdown 文件
node bin/zhisu.js pack --notebook "aa9f301c-4e9b-4a7e-b49d-2dccf783a998" --max-chars 30000 --out context.md
```
