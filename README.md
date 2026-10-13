# Antigravity Notes (企业级知识库系统)

> 替代印象笔记 (Evernote) 的组织级开源知识库系统。基于 Apache-2.0 许可证，无任何商业闭源或受限许可证法律风险。

---

## 架构决策与选型

### 1. 许可证 (License)
- **选型**: **Apache License 2.0**
- **理由**:
  - 允许组织内部无限制商业及内部生产环境使用与二次开发。
  - 具备明确的专利授权（Patent Grant）和保护条款。
  - 严格避免 AGPL/GPL 的传染性开源风险与商业受限条款（如 SSPL、Personal Use Only 限制）。

### 2. 技术栈 (Tech Stack)
- **后端**: Node.js 22 LTS + TypeScript + Express
  - 强类型、高吞吐、生态成熟，解析 Evernote ENEX（XML/HTML/二进制附件）具备高效流式处理能力。
- **数据库**: PostgreSQL 16 (强制单一生产数据源，禁止 SQLite 作为生产默认)
  - 原生支持 `gen_random_uuid()`、严格外键级联控制、事务隔离、GIN 索引全文检索 (`tsvector`)。
- **前端 (Phase 1 规划)**: React + Vite + TypeScript
- **部署模式**: Docker Compose 容器编排，固定镜像 tag，消除环境差异。
- **隔离与存储**: Docker 独立卷 (`postgres_data`, `app_storage`)，附件基于 SHA-256 哈希去重存储。

---

## 目录结构

```text
note/
├── LICENSE                     # Apache-2.0 许可证
├── README.md                   # 架构说明与部署指南
├── docker-compose.yml          # 容器服务编排 (Postgres 16 + Note App)
├── Dockerfile                  # 多阶段构建文件 (Node 22 Alpine)
├── .env.example                # 环境变量范例
├── .env                        # 本地环境配置 (不提交生产密钥)
├── .gitignore                  # Git 忽略配置
├── server/                     # 后端 API 服务
│   ├── src/
│   │   ├── config/             # 配置管理
│   │   ├── db/                 # 数据库连接池与迁移系统
│   │   │   ├── index.ts        # pg Pool 与连接探针
│   │   │   ├── migrate.ts      # 幂等式数据库迁移执行器
│   │   │   └── migrations/     # 核心 SQL 模式迁移脚本
│   │   │       └── 001_initial_schema.sql
│   │   ├── app.ts              # Express 应用与中间件
│   │   └── index.ts            # 服务引导入口
│   ├── package.json
│   └── tsconfig.json
└── web/                        # 前端应用 (后续阶段挂载)
```

---

## 核心数据模型 (PostgreSQL)

本系统采用多层级组织权限隔离模型：

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ DEPARTMENTS : contains
    ORGANIZATIONS ||--o{ ORG_MEMBERS : has
    USERS ||--o{ ORG_MEMBERS : belongs_to
    ORGANIZATIONS ||--o{ WORKSPACES : owns
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : manages
    WORKSPACES ||--o{ NOTEBOOKS : organizes
    NOTEBOOKS ||--o{ NOTES : contains
    NOTES ||--o{ ATTACHMENTS : includes
    NOTES ||--o{ NOTE_VERSIONS : tracks
    NOTES ||--o{ NOTE_TAGS : labeled
    TAGS ||--o{ NOTE_TAGS : associates
    NOTES ||--o{ NOTE_PERMISSIONS : grants
```

1. **组织与层级 (Multi-tenancy & Hierarchy)**:
   - `organizations`: 顶级租户隔离单位。
   - `departments`: 树形部门架构（支持 `parent_id` 嵌套）。
   - `users`: 全局用户。
   - `org_members`: 用户与部门/组织绑定，支持 `admin` / `member` / `guest` 角色。
2. **工作区与笔记本 (Workspaces & Notebooks)**:
   - `workspaces`: 项目/团队隔离空间，支持私有空间或成员共享。
   - `workspace_members`: 工作区成员及部门继承授权 (`owner`, `editor`, `viewer`)。
   - `notebooks`: 笔记本容器，支持层级树状嵌套。
3. **笔记与内容 (Notes & Content)**:
   - `notes`: 存储 Markdown / 富文本，包含 `is_trashed` 软删除状态。
   - `note_versions`: 完整历史版本记录 (`version_number`, `title`, `content`, `created_by`)。
   - `tags` / `note_tags`: 组织级标签体系。
   - `attachments`: 附件元数据表（记录文件名、MIME、字节大小、磁盘相对路径、SHA-256校验哈希）。
   - `note_permissions`: 细粒度笔记级共享（支持指定用户或部门的只读/编辑授权）。

---

## 部署与验证

### 快速启动
```bash
docker compose up -d --build
```

### 健康检查
```bash
curl -s http://localhost:3000/api/health
```

返回示例：
```json
{
  "status": "healthy",
  "uptime": 12.34,
  "timestamp": "2026-10-13T01:10:00.000Z",
  "version": "0.1.0",
  "environment": "production",
  "services": {
    "database": {
      "status": "healthy",
      "latencyMs": 2
    }
  }
}
```
