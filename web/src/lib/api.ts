import {
  RoleItem,
  PermissionGroup,
  PermissionDefinition,
  OrgAiConfig,
  UpdateOrgAiConfigInput,
  TestAiConnectionInput,
  TestAiConnectionResult,
  ClipperImportInput,
  ClipperImportResult,
} from '../types';

const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  data: any;
  /** Stable machine-readable code returned by the API (e.g. VALIDATION_ERROR, TOO_MANY_REQUESTS). */
  code?: string;
  /** Request correlation id (X-Request-Id) for support and log lookup. */
  requestId?: string;

  constructor(status: number, message: string, data?: any, code?: string, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.code = code;
    this.requestId = requestId;
  }
}

// Keep the UI responsive: no request should hang forever on a dead connection.
const DEFAULT_TIMEOUT_MS = 30000;

export interface RequestOptions extends RequestInit {
  /** Per-request timeout in milliseconds (default 30s). */
  timeoutMs?: number;
}

const STATUS_FALLBACK_MESSAGES: Record<number, string> = {
  400: '请求参数有误 (400 Bad Request)',
  401: '登录会话已过期，请重新登录 (401 Unauthorized)',
  403: '无权访问该资源或执行此操作 (403 Forbidden)',
  404: '请求的资源不存在 (404 Not Found)',
  409: '操作与当前数据状态冲突 (409 Conflict)',
  413: '提交的内容过大 (413 Payload Too Large)',
  429: '请求过于频繁，请稍后重试 (429 Too Many Requests)',
  502: '网关错误，服务暂时不可用 (502 Bad Gateway)',
  503: '服务暂时不可用，请稍后重试 (503 Service Unavailable)',
  504: '服务响应超时，请稍后重试 (504 Gateway Timeout)',
};

export function getToken(): string | null {
  return localStorage.getItem('antigravity_token');
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem('antigravity_token', token);
  } else {
    localStorage.removeItem('antigravity_token');
  }
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const token = getToken();
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!(fetchOptions.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const url = `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const externalSignal = fetchOptions.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(url, { ...fetchOptions, headers, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      if (externalSignal?.aborted) throw err;
      throw new ApiError(
        0,
        `请求超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络后重试`,
        null,
        'REQUEST_TIMEOUT'
      );
    }
    throw new ApiError(0, '网络连接失败，请检查网络或服务是否可用', null, 'NETWORK_ERROR');
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }

  if (response.status === 401) {
    // Session expired or invalid
    setToken(null);
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }

  if (!response.ok) {
    let errorMsg = STATUS_FALLBACK_MESSAGES[response.status] || `HTTP Error ${response.status}`;
    let errData: any = null;
    try {
      errData = await response.json();
      errorMsg = errData.error || errData.message || errorMsg;
    } catch {
      // ignore json parse error
    }

    if (response.status === 429) {
      const retryAfter = Number(errData?.retryAfterSeconds ?? response.headers.get('retry-after') ?? 0);
      errorMsg = retryAfter > 0
        ? `请求过于频繁，请在 ${retryAfter} 秒后重试 (429 Too Many Requests)`
        : '请求过于频繁，请稍后重试 (429 Too Many Requests)';
    }

    const requestId = errData?.requestId || response.headers.get('x-request-id') || undefined;
    const code = typeof errData?.code === 'string' ? errData.code : undefined;
    throw new ApiError(response.status, errorMsg, errData, code, requestId);
  }

  // Handle empty responses (like 204)
  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

function withTokenQuery(url: string): string {
  const token = getToken();
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

export async function downloadFileWithAuth(url: string, filename: string, options: RequestInit = {}) {
  // NOTE: the auth token is stored under 'antigravity_token' via setToken().
  // Previously this function read the wrong localStorage key ("token"), so no
  // Authorization header was sent and every ZIP/Markdown download failed with 401.
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let err = '下载失败';
    try {
      const data = await res.json();
      err = data.error || data.message || err;
    } catch {
      // ignore
    }
    throw new Error(err);
  }
  const blob = await res.blob();
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Delay revocation: Safari / iOS may cancel the download if the object URL
  // is revoked synchronously right after click().
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);
}

export const api = {
  auth: {
    login: (credentials: { email: string; password: string }) =>
      request<{ token: string; user: any }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      }),
    register: (data: { email: string; password: string; displayName?: string }) =>
      request<{ token: string; user: any }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    me: () => request<{ user: any }>('/auth/me'),
    searchUsers: (q = '') => request<any[]>(`/auth/users?q=${encodeURIComponent(q)}`),
    getMicrosoftLoginUrl: () => `${API_BASE}/auth/microsoft/login`,
  },
  notebooks: {
    list: (workspaceId?: string) =>
      request<any[]>(`/notebooks${workspaceId ? `?workspaceId=${workspaceId}` : ''}`),
    create: (data: { workspaceId: string; name: string; description?: string; parentId?: string }) =>
      request<any>('/notebooks', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    get: (id: string) => request<any>(`/notebooks/${id}`),
    togglePin: (id: string, isPinned?: boolean) =>
      request<any>(`/notebooks/${id}/pin`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned }),
      }),
    toggleFavorite: (id: string, isFavorite?: boolean) =>
      request<any>(`/notebooks/${id}/favorite`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite }),
      }),
    update: (id: string, data: { name?: string; description?: string; isPinned?: boolean; isFavorite?: boolean }) =>
      request<any>(`/notebooks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<any>(`/notebooks/${id}`, {
        method: 'DELETE',
      }),
    exportZipUrl: (id: string) =>
      withTokenQuery(`${API_BASE}/notebooks/${id}/export/zip`),
    downloadZip: (id: string, notebookName = 'notebook') =>
      downloadFileWithAuth(
        `${API_BASE}/notebooks/${id}/export/zip`,
        `${notebookName}-export-${Date.now()}.zip`
      ),
  },
  notes: {
    list: (params: {
      notebookId?: string;
      tag?: string;
      q?: string;
      sortBy?: string;
      sortOrder?: string;
      limit?: number;
      offset?: number;
      includeTrashed?: boolean;
      isPinned?: boolean;
      isFavorite?: boolean;
      startDate?: string;
      endDate?: string;
      hasAttachment?: boolean;
    } = {}) => {
      const q = new URLSearchParams();
      if (params.notebookId) q.set('notebookId', params.notebookId);
      if (params.tag) q.set('tag', params.tag);
      if (params.q) q.set('q', params.q);
      if (params.sortBy) q.set('sortBy', params.sortBy);
      if (params.sortOrder) q.set('sortOrder', params.sortOrder);
      if (params.limit !== undefined) q.set('limit', String(params.limit));
      if (params.offset !== undefined) q.set('offset', String(params.offset));
      if (params.includeTrashed) q.set('includeTrashed', 'true');
      if (params.isPinned !== undefined) q.set('isPinned', String(params.isPinned));
      if (params.isFavorite !== undefined) q.set('isFavorite', String(params.isFavorite));
      if (params.startDate) q.set('startDate', params.startDate);
      if (params.endDate) q.set('endDate', params.endDate);
      if (params.hasAttachment !== undefined) q.set('hasAttachment', String(params.hasAttachment));
      return request<any>(`/notes?${q.toString()}`);
    },
    get: (id: string) => request<any>(`/notes/${id}`),
    create: (data: { notebookId: string; title: string; content?: string; contentFormat?: string }) =>
      request<any>('/notes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    createFromTemplate: (templateId: string, data: { notebookId: string; title?: string }) =>
      request<any>(`/notes/from-template/${templateId}`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { title?: string; content?: string; notebookId?: string; isPinned?: boolean; isFavorite?: boolean }) =>
      request<any>(`/notes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    batchTrash: (noteIds: string[]) =>
      request<{ success: boolean; count: number; trashedIds: string[] }>('/notes/batch/trash', {
        method: 'POST',
        body: JSON.stringify({ noteIds }),
      }),
    batchTag: (noteIds: string[], tagIds: string[], action: 'add' | 'remove' = 'add') =>
      request<{ success: boolean; count: number }>('/notes/batch/tags', {
        method: 'POST',
        body: JSON.stringify({ noteIds, tagIds, action }),
      }),
    batchMove: (noteIds: string[], targetNotebookId: string) =>
      request<{ success: boolean; count: number }>('/notes/batch/move', {
        method: 'POST',
        body: JSON.stringify({ noteIds, targetNotebookId }),
      }),
    togglePin: (id: string, isPinned?: boolean) =>
      request<any>(`/notes/${id}/pin`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned }),
      }),
    toggleFavorite: (id: string, isFavorite?: boolean) =>
      request<any>(`/notes/${id}/favorite`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite }),
      }),
    trash: (id: string) =>
      request<any>(`/notes/${id}`, {
        method: 'DELETE',
      }),
    listTrash: (limit = 50, offset = 0) =>
      request<any>(`/notes/trash?limit=${limit}&offset=${offset}`),
    restore: (id: string) =>
      request<any>(`/notes/${id}/restore`, {
        method: 'POST',
      }),
    permanentDelete: (id: string) =>
      request<any>(`/notes/${id}/permanent`, {
        method: 'DELETE',
      }),
    emptyTrash: () =>
      request<{ success: boolean; count: number; message: string }>('/notes/trash/empty', {
        method: 'DELETE',
      }),
    listVersions: (id: string) => request<any[]>(`/notes/${id}/versions`),
    getVersion: (id: string, versionId: string) =>
      request<any>(`/notes/${id}/versions/${versionId}`),
    restoreVersion: (id: string, versionId: string) =>
      request<any>(`/notes/${id}/versions/${versionId}/restore`, {
        method: 'POST',
      }),
    listPermissions: (id: string) => request<any>(`/notes/${id}/permissions`),
    grantPermission: (id: string, data: { email?: string; targetUserId?: string; role: 'viewer' | 'editor' }) =>
      request<any>(`/notes/${id}/permissions`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    revokePermission: (id: string, targetUserId: string) =>
      request<any>(`/notes/${id}/permissions/${targetUserId}`, {
        method: 'DELETE',
      }),
    listShared: (limit = 50, offset = 0) =>
      request<any>(`/notes/shared?limit=${limit}&offset=${offset}`),
    backlinks: (id: string) => request<any[]>(`/notes/${id}/backlinks`),
    batchExportZip: (noteIds: string[]) =>
      downloadFileWithAuth(
        `${API_BASE}/notes/batch/export/zip`,
        `batch-notes-export-${Date.now()}.zip`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ noteIds }),
        }
      ),
    listComments: (noteId: string) => request<any[]>(`/notes/${noteId}/comments`),
    addComment: (noteId: string, content: string, parentId?: string) =>
      request<any>(`/notes/${noteId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content, parentId }),
      }),
    deleteComment: (noteId: string, commentId: string) =>
      request<any>(`/notes/${noteId}/comments/${commentId}`, {
        method: 'DELETE',
      }),
    exportUrl: (id: string, format: 'markdown' | 'zip') =>
      withTokenQuery(`${API_BASE}/notes/${id}/export?format=${format}`),
  },
  notifications: {
    list: (params: { isRead?: boolean; limit?: number; offset?: number } = {}) => {
      const q = new URLSearchParams();
      if (params.isRead !== undefined) q.set('isRead', String(params.isRead));
      if (params.limit !== undefined) q.set('limit', String(params.limit));
      if (params.offset !== undefined) q.set('offset', String(params.offset));
      return request<{ total: number; unreadCount: number; items: any[]; limit: number; offset: number }>(
        `/notifications?${q.toString()}`
      );
    },
    markRead: (id: string) =>
      request<{ success: boolean; id: string }>(`/notifications/${id}/read`, {
        method: 'PATCH',
      }),
    markAsRead: (id: string) =>
      request<{ success: boolean; id: string }>(`/notifications/${id}/read`, {
        method: 'PATCH',
      }),
    markAllRead: () =>
      request<{ success: boolean; updatedCount: number }>('/notifications/read-all', {
        method: 'POST',
      }),
    markAllAsRead: () =>
      request<{ success: boolean; updatedCount: number }>('/notifications/read-all', {
        method: 'POST',
      }),
  },
  templates: {
    list: () => request<any[]>('/templates'),
    get: (id: string) => request<any>(`/templates/${id}`),
    create: (data: { title: string; content: string; contentFormat?: string; description?: string; icon?: string }) =>
      request<any>('/templates', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<any>(`/templates/${id}`, {
        method: 'DELETE',
      }),
    instantiate: (templateId: string, data: { notebookId: string; title?: string }) =>
      request<any>(`/templates/${templateId}/instantiate`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },
  tags: {
    list: () => request<any[]>('/tags'),
    create: (data: { name: string; color?: string }) =>
      request<any>('/tags', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    addTagToNote: (noteId: string, tagId: string) =>
      request<any>(`/notes/${noteId}/tags`, {
        method: 'POST',
        body: JSON.stringify({ tagId }),
      }),
    removeTagFromNote: (noteId: string, tagId: string) =>
      request<any>(`/notes/${noteId}/tags/${tagId}`, {
        method: 'DELETE',
      }),
  },
  attachments: {
    list: (noteId: string) => request<any[]>(`/notes/${noteId}/attachments`),
    upload: (noteId: string, file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return request<any>(`/notes/${noteId}/attachments`, {
        method: 'POST',
        body: formData,
      });
    },
    delete: (attachmentId: string) =>
      request<any>(`/attachments/${attachmentId}`, {
        method: 'DELETE',
      }),
    // <img src> and <a href> cannot send Authorization headers, so the bearer
    // token is appended as a query parameter (supported by requireAuth).
    downloadUrl: (attachmentId: string) =>
      withTokenQuery(`${API_BASE}/attachments/${attachmentId}`),
  },
  import: {
    enex: (notebookId: string, file: File) => {
      const formData = new FormData();
      formData.append('notebookId', notebookId);
      formData.append('file', file);
      return request<any>('/import/enex', {
        method: 'POST',
        body: formData,
      });
    },
    downloadReport: (report: any, notebookName?: string) =>
      downloadFileWithAuth(
        `${API_BASE}/import/enex/report/download`,
        `enex-reconciliation-report-${Date.now()}.md`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ report, notebookName }),
        }
      ),
  },
  ai: {
    summarize: (noteId: string, provider?: string, model?: string) =>
      request<any>('/ai/summarize', {
        method: 'POST',
        body: JSON.stringify({ noteId, provider, model }),
      }),
    ask: (noteId: string, question: string, provider?: string, model?: string) =>
      request<any>('/ai/ask', {
        method: 'POST',
        body: JSON.stringify({ noteId, question, provider, model }),
      }),
    audit: () => request<any>('/ai/audit'),
  },
  admin: {
    listMembers: (orgId?: string) =>
      request<any[]>(`/admin/members${orgId ? `?orgId=${orgId}` : ''}`),
    updateMemberStatus: (id: string, status: 'active' | 'disabled', orgId?: string) =>
      request<any>(`/admin/members/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, orgId }),
      }),
    updateMemberRole: (
      id: string,
      roleOrPayload: 'admin' | 'member' | { roleId?: string; role?: 'admin' | 'member'; orgId?: string },
      orgId?: string
    ) => {
      const payload =
        typeof roleOrPayload === 'string'
          ? { role: roleOrPayload, orgId }
          : { ...roleOrPayload, orgId: orgId || roleOrPayload.orgId };
      return request<any>(`/admin/members/${id}/role`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    listWorkspaces: (orgId?: string) =>
      request<any[]>(`/admin/workspaces${orgId ? `?orgId=${orgId}` : ''}`),
    listAuditLogs: (limit = 50, offset = 0) =>
      request<any>(`/admin/audit-logs?limit=${limit}&offset=${offset}`),
    getStorageUsage: () => request<any>('/admin/storage-usage'),
    listDownloadResources: () =>
      request<any[]>('/admin/downloads/resources'),
    updateDownloadPolicy: (type: 'note' | 'attachment', id: string, policy: { allowDownload?: boolean; maxDownloads?: number | null; resetCount?: boolean }) =>
      request<any>(`/admin/downloads/resources/${type}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(policy),
      }),
    listDownloadLogs: (params: { q?: string; status?: string; startDate?: string; endDate?: string; limit?: number; offset?: number } = {}) => {
      const q = new URLSearchParams();
      if (params.q) q.set('q', params.q);
      if (params.status) q.set('status', params.status);
      if (params.startDate) q.set('startDate', params.startDate);
      if (params.endDate) q.set('endDate', params.endDate);
      if (params.limit !== undefined) q.set('limit', String(params.limit));
      if (params.offset !== undefined) q.set('offset', String(params.offset));
      return request<any>(`/admin/downloads/logs?${q.toString()}`);
    },
    listSystemLogs: (params: { q?: string; action?: string; startDate?: string; endDate?: string; limit?: number; offset?: number } = {}) => {
      const q = new URLSearchParams();
      if (params.q) q.set('q', params.q);
      if (params.action) q.set('action', params.action);
      if (params.startDate) q.set('startDate', params.startDate);
      if (params.endDate) q.set('endDate', params.endDate);
      if (params.limit !== undefined) q.set('limit', String(params.limit));
      if (params.offset !== undefined) q.set('offset', String(params.offset));
      return request<any>(`/admin/system-logs?${q.toString()}`);
    },
    getGovernanceSettings: () => request<{ trashRetentionDays: number }>('/admin/governance/settings'),
    updateGovernanceSettings: (data: { trashRetentionDays: number }) =>
      request<{ success: boolean; trashRetentionDays: number }>('/admin/governance/settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    purgeExpiredTrash: (days?: number) =>
      request<{ success: boolean; purgedCount: number; retentionDays: number }>('/admin/trash/purge-expired', {
        method: 'POST',
        body: JSON.stringify({ days }),
      }),
    inviteMember: (data: {
      email: string;
      role?: 'admin' | 'member';
      roleId?: string;
      deptId?: string;
      displayName?: string;
      orgId?: string;
    }) =>
      request<any>('/admin/members/invite', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    removeMember: (id: string, orgId?: string) =>
      request<any>(`/admin/members/${id}${orgId ? `?orgId=${orgId}` : ''}`, {
        method: 'DELETE',
      }),
  },
  roles: {
    list: (orgId?: string) =>
      request<RoleItem[]>(`/org/roles${orgId ? `?orgId=${orgId}` : ''}`),
    get: (id: string, orgId?: string) =>
      request<RoleItem>(`/org/roles/${id}${orgId ? `?orgId=${orgId}` : ''}`),
    create: (data: {
      name: string;
      description?: string;
      permissions?: string[];
      copyFromRoleId?: string;
      orgId?: string;
    }) =>
      request<RoleItem>('/org/roles', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { name?: string; description?: string; orgId?: string }) =>
      request<RoleItem>(`/org/roles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string, orgId?: string) =>
      request<{ success: boolean; deletedRoleId: string }>(
        `/org/roles/${id}${orgId ? `?orgId=${orgId}` : ''}`,
        { method: 'DELETE' }
      ),
    updatePermissions: (id: string, permissions: string[], orgId?: string) =>
      request<RoleItem>(`/org/roles/${id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions, orgId }),
      }),
    getPermissions: () =>
      request<{ groups: PermissionGroup[]; catalog: PermissionDefinition[] }>('/org/permissions'),
  },
  workspaces: {
    list: () => request<any[]>('/workspaces'),
    create: (data: { name: string; description?: string; isPrivate?: boolean; orgId?: string }) =>
      request<any>('/workspaces', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { name?: string; description?: string }) =>
      request<any>(`/workspaces/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
  },
  comments: {
    list: (noteId: string) => request<any[]>(`/notes/${noteId}/comments`),
    create: (noteId: string, content: string, parentId?: string) =>
      request<any>(`/notes/${noteId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content, parentId }),
      }),
    delete: (noteId: string, commentId: string) =>
      request<any>(`/notes/${noteId}/comments/${commentId}`, {
        method: 'DELETE',
      }),
  },
  branding: {
    get: (orgId?: string) =>
      request<{
        orgId: string | null;
        brandName: string;
        brandLogoUrl: string | null;
        isCustom: boolean;
        updatedAt: string | null;
      }>(`/org/branding${orgId ? `?orgId=${orgId}` : ''}`),
    update: (data: { brandName?: string | null; orgId?: string }) =>
      request<{
        orgId: string | null;
        brandName: string;
        brandLogoUrl: string | null;
        isCustom: boolean;
        updatedAt: string | null;
      }>('/org/branding', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    uploadLogo: (file: File, orgId?: string) => {
      const formData = new FormData();
      formData.append('file', file);
      if (orgId) formData.append('orgId', orgId);
      return request<{
        orgId: string | null;
        brandName: string;
        brandLogoUrl: string | null;
        isCustom: boolean;
        updatedAt: string | null;
      }>('/org/branding/logo', {
        method: 'POST',
        body: formData,
      });
    },
    deleteLogo: (orgId?: string) =>
      request<{
        orgId: string | null;
        brandName: string;
        brandLogoUrl: string | null;
        isCustom: boolean;
        updatedAt: string | null;
      }>(`/org/branding/logo${orgId ? `?orgId=${orgId}` : ''}`, {
        method: 'DELETE',
      }),
  },
  aiConfig: {
    get: (orgId?: string) =>
      request<OrgAiConfig>(`/org/ai-config${orgId ? `?orgId=${orgId}` : ''}`),
    update: (data: UpdateOrgAiConfigInput, orgId?: string) =>
      request<OrgAiConfig>(`/org/ai-config${orgId ? `?orgId=${orgId}` : ''}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    test: (data: TestAiConnectionInput, orgId?: string) =>
      request<TestAiConnectionResult>(`/org/ai-config/test${orgId ? `?orgId=${orgId}` : ''}`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },
  clipper: {
    import: (data: ClipperImportInput) =>
      request<ClipperImportResult>('/clipper/import', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },
};

