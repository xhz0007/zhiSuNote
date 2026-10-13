const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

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

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const url = `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    // Session expired or invalid
    setToken(null);
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }

  if (!response.ok) {
    let errorMsg = `HTTP Error ${response.status}`;
    let errData: any = null;
    try {
      errData = await response.json();
      errorMsg = errData.error || errData.message || errorMsg;
    } catch {
      // ignore json parse error
    }
    throw new ApiError(response.status, errorMsg, errData);
  }

  // Handle empty responses (like 204)
  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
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
    getMicrosoftLoginUrl: () => `${API_BASE}/auth/microsoft/login`,
  },
  notebooks: {
    list: (workspaceId?: string) =>
      request<any[]>(`/notebooks${workspaceId ? `?workspaceId=${workspaceId}` : ''}`),
    create: (data: { workspaceId: string; name: string; description?: string }) =>
      request<any>('/notebooks', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    get: (id: string) => request<any>(`/notebooks/${id}`),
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
      return request<any>(`/notes?${q.toString()}`);
    },
    get: (id: string) => request<any>(`/notes/${id}`),
    create: (data: { notebookId: string; title: string; content?: string; contentFormat?: string }) =>
      request<any>('/notes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { title?: string; content?: string; notebookId?: string }) =>
      request<any>(`/notes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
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
    exportUrl: (id: string, format: 'markdown' | 'zip') =>
      `${API_BASE}/notes/${id}/export?format=${format}`,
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
    downloadUrl: (attachmentId: string) => `${API_BASE}/attachments/${attachmentId}`,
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
};
