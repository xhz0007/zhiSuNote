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
  createdAt: string;
  updatedAt: string;
  tags?: Tag[];
  attachments?: Attachment[];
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
  createdAt: string;
  updatedAt: string;
  tags: Tag[];
}

export interface NoteListResponse {
  total: number;
  items: NoteListItem[];
  limit: number;
  offset: number;
}
