export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  authProvider?: string;
  role?: string;
}

export interface Workspace {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  role?: string;
}

export interface Notebook {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  parentId?: string;
  noteCount?: number;
  isPinned?: boolean;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  orgId?: string;
  name: string;
  color?: string;
}

export interface Attachment {
  id: string;
  noteId: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  hashSha256: string;
  createdAt: string;
}

export interface Note {
  id: string;
  notebookId: string;
  notebookName?: string;
  title: string;
  content: string;
  contentFormat: 'markdown' | 'html';
  ownerId: string;
  ownerName?: string;
  isTrashed: boolean;
  isPinned?: boolean;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
  tags?: Tag[];
  attachments?: Attachment[];
  currentUserRole?: 'owner' | 'editor' | 'viewer';
  canEdit?: boolean;
  isOwner?: boolean;
  sharedUserCount?: number;
  sourceUrl?: string | null;
  metadata?: Record<string, any>;
}

export interface NoteListItem {
  id: string;
  notebookId: string;
  notebookName: string;
  title: string;
  preview: string;
  contentFormat: 'markdown' | 'html';
  ownerId: string;
  ownerName: string;
  isTrashed: boolean;
  isPinned?: boolean;
  isFavorite?: boolean;
  attachmentCount?: number;
  hasAttachment?: boolean;
  sharedUserCount?: number;
  isOwner?: boolean;
  currentUserRole?: 'owner' | 'editor' | 'viewer';
  sharedRole?: string;
  canEdit?: boolean;
  sourceUrl?: string | null;
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
  tags: Tag[];
}

export interface Template {
  id: string;
  title: string;
  content: string;
  contentFormat?: string;
  category: string;
  description?: string;
  icon?: string;
  ownerId?: string | null;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteListResponse {
  total: number;
  items: NoteListItem[];
  limit: number;
  offset: number;
}

export interface PermissionDefinition {
  key: string;
  name: string;
  description: string;
  category: string;
  categoryName: string;
}

export interface PermissionGroup {
  id: string;
  name: string;
  description: string;
  permissions: PermissionDefinition[];
}

export interface RoleItem {
  id: string;
  orgId: string;
  name: string;
  description: string;
  isSystem: boolean;
  memberCount: number;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OrgMember {
  id: string;
  email: string;
  displayName: string;
  status: 'active' | 'disabled';
  orgRole: string;
  roleId?: string | null;
  roleName?: string;
  roleIsSystem?: boolean;
  roleDescription?: string;
  joinedAt: string;
  orgId: string;
  orgName: string;
  deptId?: string;
  deptName?: string;
}

export interface NoteVersion {
  id: string;
  note_id: string;
  version_number: number;
  title: string;
  content?: string;
  created_by: string;
  created_at: string;
  creator_name?: string;
  creator_email?: string;
}

export interface OrgAiConfig {
  providerType: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl: string;
  model: string;
  enabled: boolean;
  timeoutMs: number;
  hasApiKey: boolean;
  apiKeyMasked: string;
  updatedAt: string | null;
}

export interface UpdateOrgAiConfigInput {
  providerType: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl: string;
  apiKey?: string;
  model: string;
  enabled?: boolean;
  timeoutMs?: number;
}

export interface TestAiConnectionInput {
  providerType?: 'local' | 'openai_compatible' | 'azure_openai';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

export interface TestAiConnectionResult {
  success: boolean;
  latencyMs?: number;
  message?: string;
  error?: string;
}

export interface ClipperImportInput {
  url: string;
  notebookId: string;
  title?: string;
  contentHtml?: string;
  contentText?: string;
}

export interface ClipperImportResult {
  note: Note;
  importedUrl: string;
  title: string;
}




