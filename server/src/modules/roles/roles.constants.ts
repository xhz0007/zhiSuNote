export interface PermissionDefinition {
  key: string;
  name: string;
  description: string;
  category: 'members_and_roles' | 'governance_and_compliance' | 'creation_and_collaboration';
  categoryName: string;
}

export interface PermissionGroup {
  id: string;
  name: string;
  description: string;
  permissions: PermissionDefinition[];
}

export const PERMISSION_GROUPS = [
  {
    id: 'members_and_roles',
    name: '成员与角色治理',
    description: '管理组织成员账号、邀请加入、自定义角色创建及细粒度权限配置',
  },
  {
    id: 'governance_and_compliance',
    name: '系统合规与配置',
    description: '管理企业白标、审计日志查询、存储生命周期治理与下载管控',
  },
  {
    id: 'creation_and_collaboration',
    name: '内容创作与协作',
    description: '控制组织成员在知识库中的笔记创建、协同共享、AI 助手与导出权限',
  },
];

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  // 1. 成员与角色治理
  {
    key: 'members.manage',
    name: '成员管理',
    description: '邀请新成员、修改成员状态（启用/停用）、移除成员及分配组织角色',
    category: 'members_and_roles',
    categoryName: '成员与角色治理',
  },
  {
    key: 'roles.manage',
    name: '角色与权限治理',
    description: '创建、编辑、删除自定义角色，并配置角色的细粒度权限点',
    category: 'members_and_roles',
    categoryName: '成员与角色治理',
  },

  // 2. 系统合规与配置
  {
    key: 'branding.manage',
    name: '企业白标与品牌',
    description: '配置组织名称、自定义企业 Logo、管理白标定制信息',
    category: 'governance_and_compliance',
    categoryName: '系统合规与配置',
  },
  {
    key: 'audit.read',
    name: '审计与日志查阅',
    description: '查阅组织内 AI 使用审计、系统关键操作审计与下载安全追踪日志',
    category: 'governance_and_compliance',
    categoryName: '系统合规与配置',
  },
  {
    key: 'download_policy.manage',
    name: '下载安全管控',
    description: '设置笔记及附件的下载权限开关与最大下载频次上限',
    category: 'governance_and_compliance',
    categoryName: '系统合规与配置',
  },
  {
    key: 'storage.manage',
    name: '存储与生命周期',
    description: '查看组织存储用量与配额、配置回收站自动保留期及清理垃圾',
    category: 'governance_and_compliance',
    categoryName: '系统合规与配置',
  },
  {
    key: 'agent.manage',
    name: '智能体管理',
    description: '管理编码助手及外部 Agent（Claude Code/Codex）的 API 接入与访问',
    category: 'governance_and_compliance',
    categoryName: '系统合规与配置',
  },
  {
    key: 'ai.manage',
    name: '模型与 AI 提供商管理',
    description: '配置企业大模型提供商（本地/OpenAI兼容/Azure OpenAI）、测试连接与启用状态',
    category: 'governance_and_compliance',
    categoryName: '系统合规与配置',
  },

  // 3. 内容创作与协作
  {
    key: 'notebooks.create',
    name: '新建笔记本',
    description: '允许在组织关联的工作区内创建新的知识库笔记本',
    category: 'creation_and_collaboration',
    categoryName: '内容创作与协作',
  },
  {
    key: 'notes.create',
    name: '新建笔记',
    description: '允许在笔记本中创建新的文档与笔记',
    category: 'creation_and_collaboration',
    categoryName: '内容创作与协作',
  },
  {
    key: 'sharing.manage',
    name: '协作共享管理',
    description: '允许为笔记添加协作者并分配所有者/可编辑/可查看等内容角色',
    category: 'creation_and_collaboration',
    categoryName: '内容创作与协作',
  },
  {
    key: 'ai.use',
    name: 'AI 智能助手使用',
    description: '允许使用 AI 写作润色、摘要生成、知识问答等智能模型服务',
    category: 'creation_and_collaboration',
    categoryName: '内容创作与协作',
  },
  {
    key: 'export.use',
    name: '知识库与文档导出',
    description: '允许导出单篇 Markdown、整本笔记或整库 ZIP 归档包',
    category: 'creation_and_collaboration',
    categoryName: '内容创作与协作',
  },
];

export const ALL_PERMISSION_KEYS = PERMISSION_CATALOG.map((p) => p.key);

export const SYSTEM_ROLE_ADMIN_PERMISSIONS = ALL_PERMISSION_KEYS;

export const SYSTEM_ROLE_MEMBER_PERMISSIONS = [
  'notebooks.create',
  'notes.create',
  'sharing.manage',
  'ai.use',
  'export.use',
];

export const SYSTEM_ROLE_READONLY_PERMISSIONS = ['export.use'];
