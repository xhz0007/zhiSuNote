import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../lib/api';
import { NoteListItem } from '../../types';
import {
  Search,
  Plus,
  LayoutTemplate,
  Trash2,
  Users,
  Sun,
  UploadCloud,
  Shield,
  FileText,
  CornerDownLeft,
  ArrowUpDown,
  Loader2,
  Globe,
} from 'lucide-react';
import { cn, formatDate } from '../../lib/utils';
import { useBranding } from '../../context/BrandingContext';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNewNote: () => void;
  onOpenTemplates: () => void;
  onOpenSearch: () => void;
  onOpenTrash: () => void;
  onOpenShared: () => void;
  onOpenEnex: () => void;
  onOpenClipper?: () => void;
  onToggleTheme: () => void;
  onSelectNote: (noteId: string) => void;
  onOpenAdminConsole?: () => void;
}

interface ActionItem {
  id: string;
  title: string;
  icon: React.ReactNode;
  shortcut?: string;
  action: () => void;
  group: 'actions';
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNewNote,
  onOpenTemplates,
  onOpenSearch,
  onOpenTrash,
  onOpenShared,
  onOpenEnex,
  onOpenClipper,
  onToggleTheme,
  onSelectNote,
  onOpenAdminConsole,
}) => {
  const { brandName } = useBranding();
  const [query, setQuery] = useState('');
  const [matchingNotes, setMatchingNotes] = useState<NoteListItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions: ActionItem[] = [
    {
      id: 'new-note',
      title: '新建空白笔记',
      icon: <Plus className="w-4 h-4 text-indigo-500" />,
      shortcut: 'N',
      action: () => {
        onNewNote();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'template-note',
      title: '从模板新建笔记...',
      icon: <LayoutTemplate className="w-4 h-4 text-blue-500" />,
      action: () => {
        onOpenTemplates();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'global-search',
      title: '全文关键词深度搜索',
      icon: <Search className="w-4 h-4 text-zinc-400" />,
      shortcut: '/',
      action: () => {
        onOpenSearch();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'shared-with-me',
      title: '查看与我共享的笔记',
      icon: <Users className="w-4 h-4 text-purple-500" />,
      action: () => {
        onOpenShared();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'toggle-theme',
      title: '切换深色 / 浅色模式',
      icon: <Sun className="w-4 h-4 text-amber-500" />,
      action: () => {
        onToggleTheme();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'open-trash',
      title: '打开回收站',
      icon: <Trash2 className="w-4 h-4 text-red-500" />,
      action: () => {
        onOpenTrash();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'enex-import',
      title: '导入 Evernote / 印象笔记 (.enex)',
      icon: <UploadCloud className="w-4 h-4 text-emerald-500" />,
      action: () => {
        onOpenEnex();
        onClose();
      },
      group: 'actions',
    },
    {
      id: 'web-clipper',
      title: '从链接剪藏网页文章 (Web Clipper)...',
      icon: <Globe className="w-4 h-4 text-emerald-600" />,
      action: () => {
        if (onOpenClipper) onOpenClipper();
        onClose();
      },
      group: 'actions',
    },
  ];

  if (onOpenAdminConsole) {
    actions.push({
      id: 'admin-console',
      title: '打开企业组织管理控制台',
      icon: <Shield className="w-4 h-4 text-indigo-600" />,
      action: () => {
        onOpenAdminConsole();
        onClose();
      },
      group: 'actions',
    });
  }

  // Filter actions based on query
  const filteredActions = actions.filter((a) =>
    a.title.toLowerCase().includes(query.toLowerCase())
  );

  // Search notes when user types
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setMatchingNotes([]);
      setSelectedIndex(0);
      return;
    }

    // Auto-focus search input
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  }, [isOpen]);

  useEffect(() => {
    if (!query.trim()) {
      setMatchingNotes([]);
      setLoadingNotes(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingNotes(true);
      try {
        const res = await api.notes.list({ q: query.trim(), limit: 5 });
        setMatchingNotes(res.items || []);
      } catch (err) {
        console.error('Command palette search error:', err);
      } finally {
        setLoadingNotes(false);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [query]);

  // Combined selectable list items
  const allItems = [
    ...filteredActions.map((a) => ({ type: 'action' as const, data: a })),
    ...matchingNotes.map((n) => ({ type: 'note' as const, data: n })),
  ];

  // Keep index within bounds
  useEffect(() => {
    if (selectedIndex >= allItems.length) {
      setSelectedIndex(Math.max(0, allItems.length - 1));
    }
  }, [allItems.length, selectedIndex]);

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, allItems.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + allItems.length) % Math.max(1, allItems.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const current = allItems[selectedIndex];
      if (current) {
        if (current.type === 'action') {
          current.data.action();
        } else {
          onSelectNote(current.data.id);
          onClose();
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 bg-black/40 backdrop-blur-xs select-none animate-in fade-in duration-100"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-100"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Top Search Input */}
        <div className="h-12 px-3.5 border-b border-zinc-100 dark:border-zinc-800/80 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder={`在 ${brandName || '知序'} 中搜索笔记或执行指令...`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none"
          />
          {loadingNotes && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500 shrink-0 mr-1" />
          )}
          <kbd className="text-[10px] font-mono text-zinc-400 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            ESC
          </kbd>
        </div>

        {/* Scrollable list */}
        <div className="max-h-[360px] overflow-y-auto p-1.5 divide-y divide-transparent">
          {/* Actions group */}
          {filteredActions.length > 0 && (
            <div className="space-y-0.5 mb-2">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                快捷指令
              </div>
              {filteredActions.map((item, idx) => {
                const isSelected = selectedIndex === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.action}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={cn(
                      'w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors text-left',
                      isSelected
                        ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200 font-medium'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50'
                    )}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      {item.icon}
                      <span className="truncate">{item.title}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.shortcut && (
                        <kbd className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-400">
                          {item.shortcut}
                        </kbd>
                      )}
                      {isSelected && (
                        <CornerDownLeft className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Notes group */}
          {matchingNotes.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                相关笔记
              </div>
              {matchingNotes.map((note, nIdx) => {
                const globalIdx = filteredActions.length + nIdx;
                const isSelected = selectedIndex === globalIdx;

                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => {
                      onSelectNote(note.id);
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(globalIdx)}
                    className={cn(
                      'w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors text-left',
                      isSelected
                        ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200 font-medium'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50'
                    )}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate font-medium">{note.title || '无标题笔记'}</span>
                      {note.notebookName && (
                        <span className="text-[10px] text-zinc-400 px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 truncate max-w-[100px]">
                          {note.notebookName}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-zinc-400 text-[10px] font-mono">
                      <span>{formatDate(note.updatedAt)}</span>
                      {isSelected && (
                        <CornerDownLeft className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {allItems.length === 0 && (
            <div className="py-8 text-center text-xs text-zinc-400">
              未找到与 "{query}" 相关的指令或笔记
            </div>
          )}
        </div>

        {/* Linear-Style Compact Keyboard Footer */}
        <div className="px-3 py-2 border-t border-zinc-100 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-900/50 flex items-center justify-between text-[11px] text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3" />
              <span>上下选择</span>
            </span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3" />
              <span>确认执行</span>
            </span>
          </div>

          <span>按 ESC 退出</span>
        </div>
      </div>
    </div>
  );
};
