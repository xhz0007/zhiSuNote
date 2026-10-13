import React from 'react';
import { NoteListItem } from '../../types';
import { formatDate, cn } from '../../lib/utils';
import { FileText, Clock, Folder, Plus } from 'lucide-react';

interface NoteListPaneProps {
  notes: NoteListItem[];
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
  onNewNote: () => void;
  isLoading: boolean;
  title: string;
}

export const NoteListPane: React.FC<NoteListPaneProps> = ({
  notes,
  selectedNoteId,
  onSelectNote,
  onNewNote,
  isLoading,
  title,
}) => {
  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 select-none">
      {/* List Header */}
      <div className="h-11 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">{title}</span>
          <span className="text-xs text-zinc-400 font-mono">({notes.length})</span>
        </div>
        <button
          type="button"
          onClick={onNewNote}
          className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          title="新建笔记 (N)"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* List Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/60">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="animate-pulse space-y-2 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/40">
                <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-3/4" />
                <div className="h-3 bg-zinc-200 dark:bg-zinc-700/60 rounded w-full" />
                <div className="h-3 bg-zinc-200 dark:bg-zinc-700/40 rounded w-1/3" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center text-zinc-400">
            <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-3">
              <FileText className="w-6 h-6 text-zinc-300 dark:text-zinc-600" />
            </div>
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">暂无相关笔记</p>
            <p className="text-[11px] text-zinc-400 mt-1 max-w-[200px]">
              点击右上角「新建」或按键盘 <kbd className="font-mono bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 rounded">N</kbd> 记录想法
            </p>
          </div>
        ) : (
          notes.map((note) => {
            const isSelected = note.id === selectedNoteId;
            return (
              <div
                key={note.id}
                onClick={() => onSelectNote(note.id)}
                className={cn(
                  'p-3.5 cursor-pointer transition-all text-left relative',
                  isSelected
                    ? 'bg-brand-50/70 dark:bg-brand-950/40'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                )}
              >
                {/* Active Left Indicator Bar */}
                {isSelected && (
                  <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-brand-600 dark:bg-brand-400" />
                )}

                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3
                    className={cn(
                      'text-xs font-semibold truncate flex-1',
                      isSelected
                        ? 'text-brand-900 dark:text-brand-200'
                        : 'text-zinc-900 dark:text-zinc-100'
                    )}
                  >
                    {note.title || '无标题笔记'}
                  </h3>
                  <span className="text-[10px] text-zinc-400 shrink-0 flex items-center gap-1 font-mono">
                    <Clock className="w-2.5 h-2.5" />
                    {formatDate(note.updatedAt)}
                  </span>
                </div>

                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-relaxed mb-2">
                  {note.preview || '（空白笔记）'}
                </p>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {note.notebookName && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                      <Folder className="w-2.5 h-2.5 text-zinc-400" />
                      <span className="truncate max-w-[90px]">{note.notebookName}</span>
                    </span>
                  )}

                  {note.tags &&
                    note.tags.map((tag) => (
                      <span
                        key={tag.id}
                        className="inline-flex items-center text-[10px] px-1.5 py-0.5 rounded font-medium"
                        style={{
                          backgroundColor: `${tag.color || '#3b82f6'}15`,
                          color: tag.color || '#3b82f6',
                        }}
                      >
                        #{tag.name}
                      </span>
                    ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
