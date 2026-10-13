import React from 'react';
import { Notebook, Tag } from '../../types';
import {
  FileText,
  Trash2,
  Folder,
  Plus,
  Database,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface LeftNavProps {
  notebooks: Notebook[];
  tags: Tag[];
  selectedNotebookId: string | null;
  selectedTagId: string | null;
  isTrashActive: boolean;
  onSelectAllNotes: () => void;
  onSelectNotebook: (id: string) => void;
  onSelectTag: (id: string) => void;
  onSelectTrash: () => void;
  onCreateNotebook: () => void;
  onCreateTag: () => void;
}

export const LeftNav: React.FC<LeftNavProps> = ({
  notebooks,
  tags,
  selectedNotebookId,
  selectedTagId,
  isTrashActive,
  onSelectAllNotes,
  onSelectNotebook,
  onSelectTag,
  onSelectTrash,
  onCreateNotebook,
  onCreateTag,
}) => {
  const isAllNotesActive = !selectedNotebookId && !selectedTagId && !isTrashActive;

  return (
    <nav className="h-full flex flex-col justify-between select-none text-xs text-zinc-600 dark:text-zinc-400">
      <div className="p-3 space-y-5 overflow-y-auto">
        {/* Main Section */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={onSelectAllNotes}
            className={cn(
              'w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md font-medium transition-colors text-left',
              isAllNotesActive
                ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 font-semibold'
                : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
            )}
          >
            <FileText className="w-4 h-4 shrink-0 text-zinc-400" />
            <span className="flex-1 truncate">全部笔记</span>
          </button>

          <button
            type="button"
            onClick={onSelectTrash}
            className={cn(
              'w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md font-medium transition-colors text-left',
              isTrashActive
                ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 font-semibold'
                : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
            )}
          >
            <Trash2 className="w-4 h-4 shrink-0 text-zinc-400" />
            <span className="flex-1 truncate">回收站</span>
          </button>
        </div>

        {/* Notebooks Section */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-2 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
            <span>笔记本</span>
            <button
              type="button"
              onClick={onCreateNotebook}
              className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
              title="新建笔记本"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-0.5">
            {notebooks.length === 0 ? (
              <p className="px-2 py-1 text-zinc-400 italic">暂无笔记本</p>
            ) : (
              notebooks.map((nb) => {
                const isActive = selectedNotebookId === nb.id && !isTrashActive;
                return (
                  <button
                    key={nb.id}
                    type="button"
                    onClick={() => onSelectNotebook(nb.id)}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md transition-colors text-left group',
                      isActive
                        ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 font-medium'
                        : 'hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    <Folder className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-brand-600' : 'text-zinc-400')} />
                    <span className="flex-1 truncate">{nb.name}</span>
                    {nb.noteCount !== undefined && nb.noteCount > 0 && (
                      <span className="text-[10px] text-zinc-400 dark:text-zinc-500 px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800">
                        {nb.noteCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Tags Section */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-2 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
            <span>标签</span>
            <button
              type="button"
              onClick={onCreateTag}
              className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
              title="新建标签"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-0.5">
            {tags.length === 0 ? (
              <p className="px-2 py-1 text-zinc-400 italic">暂无标签</p>
            ) : (
              tags.map((tag) => {
                const isActive = selectedTagId === tag.id && !isTrashActive;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => onSelectTag(tag.id)}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md transition-colors text-left group',
                      isActive
                        ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 font-medium'
                        : 'hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: tag.color || '#3b82f6' }}
                    />
                    <span className="flex-1 truncate">{tag.name}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Service Status */}
      <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50">
        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span>PostgreSQL 16 已连接</span>
          </div>
          <Database className="w-3.5 h-3.5 text-zinc-400" />
        </div>
      </div>
    </nav>
  );
};
