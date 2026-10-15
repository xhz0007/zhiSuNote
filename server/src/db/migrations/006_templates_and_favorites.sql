-- Migration 006: Templates and Favorites/Pinning support

-- 1. Add is_pinned and is_favorite to notes
ALTER TABLE notes 
ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_notes_pinned ON notes (is_pinned);
CREATE INDEX IF NOT EXISTS idx_notes_favorite ON notes (is_favorite);

-- 2. Add is_pinned and is_favorite to notebooks
ALTER TABLE notebooks
ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT false;

-- 3. Templates table
CREATE TABLE IF NOT EXISTS templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(500) NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  content_format VARCHAR(50) NOT NULL DEFAULT 'markdown',
  category VARCHAR(50) NOT NULL DEFAULT 'custom',
  description VARCHAR(500) DEFAULT '',
  icon VARCHAR(50) DEFAULT 'DocumentTextIcon',
  owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_templates_system ON templates (is_system);
CREATE INDEX IF NOT EXISTS idx_templates_owner ON templates (owner_id);

-- 4. Seed built-in standard enterprise templates
DELETE FROM templates WHERE is_system = true;

INSERT INTO templates (title, category, description, icon, is_system, content)
VALUES
(
  '会议纪要模板',
  'builtin',
  '结构化会议记录，包含背景、讨论要点、决策项及待办行动项',
  'UserGroupIcon',
  true,
  $$# 📋 会议纪要

**会议主题**：
**时间**：2026-10-14
**主持人**：
**与会人员**：

---

## 一、 背景与议程
1. 
2. 

## 二、 讨论要点与决策
- **决策 1**：
- **决策 2**：

## 三、 Action Items 待办清单
- [ ] **行动项 1**：负责人 @xxx，截止时间 yyyy-mm-dd
- [ ] **行动项 2**：负责人 @xxx，截止时间 yyyy-mm-dd

## 四、 备忘与下次会议
- 下次同步时间：$$
),
(
  '技术架构设计方案 (RFC / Spec)',
  'builtin',
  '标准软件工程技术评审规范文档，涵盖背景、架构图、数据模型与容灾考虑',
  'CpuChipIcon',
  true,
  $$# 🏛️ 技术架构设计规范 (RFC)

**作者**：
**创建日期**：2026-10-14
**状态**：`Draft` (评审中)

---

## 1. 背景与业务痛点
简要描述该系统/功能解决的核心问题及业务价值。

## 2. 核心架构与系统拓扑
- **前端接入**：
- **后端服务**：
- **数据流转**：

## 3. 详细设计
### 3.1 数据模型设计
```sql
-- 关键表与索引设计
CREATE TABLE example (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 3.2 核心接口设计
- `POST /api/v1/...`
- `GET /api/v1/...`

## 4. 容灾、性能与安全性
- **性能指标**：QPS 预期、延迟要求。
- **数据安全**：鉴权 RBAC、审计防篡改。

## 5. 上线检查清单
- [ ] 单元测试覆盖率 > 80%
- [ ] 灰度发布方案确认
- [ ] 告警监控就绪$$
),
(
  '每周工作复盘与计划 (周报)',
  'builtin',
  '团队周度产出汇总、重点项目里程碑进度与下周工作计划',
  'CalendarDaysIcon',
  true,
  $$# 📊 每周工作复盘与计划

**汇报人**：
**归属部门**：
**统计周期**：本周

---

## 一、 本周重点成果回顾
1. **项目 A**：完成核心功能交付并通过测试。
2. **项目 B**：完成线上架构评审与部署验证。

## 二、 关键指标与进度
- 交付项：100% 按期完成
- 遇到的阻塞点与解决方案：已闭环

## 三、 下周计划与待办
- [ ] **优先事项 1**：
- [ ] **优先事项 2**：
- [ ] **协作事项**：

## 四、 思考与总结
- $$
);
