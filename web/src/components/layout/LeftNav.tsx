import React, { useState, useRef, useEffect } from 'react';
import { Notebook, Tag } from '../../types';
import {
  FileText,
  Trash2,
  Folder,
  FolderOpen,
  Plus,
  Users,
  Star,
  Pin,
  LayoutTemplate,
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  Edit2,
  Check,
  Download,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { api } from '../../lib/api';
import { useToast } from '../common/Toast';

interface LeftNavProps {
  notebooks: Notebook[];
  tags: Tag[];
  selectedNotebookId: string | null;
  selectedTagId: string | null;
  isTrashActive: boolean;
  isSharedActive?: boolean;
  isFavoritesActive?: boolean;
  onSelectAllNotes: () => void;
  onSelectSharedWithMe?: () => void;
  onSelectFavorites?: () => void;
  onOpenTemplates?: () => void;
  onSelectNotebook: (id: string) => void;
  onSelectTag: (id: string) => void;
  onSelectTrash: () => void;
  onCreateNotebook: (parentId?: string) => void;
  onCreateTag: () => void;
  onRefreshNotebooks?: () => void;
}

export const LeftNav: React.FC<LeftNavProps> = ({
  notebooks,
  tags,
  selectedNotebookId,
  selectedTagId,
  isTrashActive,
  isSharedActive,
  isFavoritesActive,
  onSelectAllNotes,
  onSelectSharedWithMe,
  onSelectFavorites,
  onOpenTemplates,
  onSelectNotebook,
  onSelectTag,
  onSelectTrash,
  onCreateNotebook,
  onCreateTag,
  onRefreshNotebooks,
}) => {
  const { success, error: toastError, info } = useToast();
  const isAllNotesActive =
    !selectedNotebookId && !selectedTagId && !isTrashActive && !isSharedActive && !isFavoritesActive;

  // Track collapsed folder IDs
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  // Notebook action menu popover
  const [activeMenuNbId, setActiveMenuNbId] = useState<string | null>(null);
  const [editingNbId, setEditingNbId] = useState<string | null>(null);
  const [editNbName, setEditNbName] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenuNbId(null);
      }
    };
    if (activeMenuNbId) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeMenuNbId]);

  const toggleCollapse = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Deduplication & Hierarchy Tree Builder
  // Ensures unique IDs and safe parenting even if test artifacts have duplicate IDs or orphan parentIds
  const seenIds = new Set<string>();
  const uniqueNotebooks = notebooks.filter((nb) => {
    if (!nb || !nb.id || seenIds.has(nb.id)) return false;
    seenIds.add(nb.id);
    return true;
  });

  const notebookIdSet = new Set(uniqueNotebooks.map((nb) => nb.id));
  const rootNotebooks = uniqueNotebooks.filter(
    (nb) => !nb.parentId || !notebookIdSet.has(nb.parentId)
  );

  const childMap = new Map<string, Notebook[]>();
  uniqueNotebooks.forEach((nb) => {
    if (nb.parentId && notebookIdSet.has(nb.parentId)) {
      const list = childMap.get(nb.parentId) || [];
      list.push(nb);
      childMap.set(nb.parentId, list);
    }
  });

  const handleStartRename = (nb: Notebook, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveMenuNbId(null);
    setEditingNbId(nb.id);
    setEditNbName(nb.name);
  };

  const handleSaveRename = async (nbId: string) => {
    if (!editNbName.trim()) {
      setEditingNbId(null);
      return;
    }
    try {
      await api.notebooks.update(nbId, { name: editNbName.trim() });
      success('笔记本已重命名');
      setEditingNbId(null);
      if (onRefreshNotebooks) onRefreshNotebooks();
    } catch (err: any) {
      toastError(err.message || '重命名失败');
    }
  };

  const handleDeleteNotebook = async (nbId: string, nbName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveMenuNbId(null);
    if (!confirm(`确定删除笔记本 "${nbName}"？笔记本内的笔记也将被删除。`)) return;
    try {
      await api.notebooks.delete(nbId);
      success(`笔记本 "${nbName}" 已删除`);
      if (onRefreshNotebooks) onRefreshNotebooks();
    } catch (err: any) {
      toastError(err.message || '删除失败');
    }
  };

  const handleTogglePinNotebook = async (nb: Notebook, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveMenuNbId(null);
    try {
      const next = !nb.isPinned;
      await api.notebooks.update(nb.id, { isPinned: next });
      success(next ? '已置顶笔记本' : '已取消置顶');
      if (onRefreshNotebooks) onRefreshNotebooks();
    } catch (err: any) {
      toastError(err.message || '操作失败');
    }
  };

  const renderNotebookTree = (items: Notebook[], depth = 0) => {
    return items.map((nb) => {
      const children = childMap.get(nb.id) || [];
      const hasChildren = children.length > 0;
      const isCollapsed = collapsedIds.has(nb.id);
      const isActive = selectedNotebookId === nb.id && !isTrashActive;
      const isEditing = editingNbId === nb.id;

      return (
        <React.Fragment key={nb.id}>
          <div
            onClick={() => !isEditing && onSelectNotebook(nb.id)}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
            className={cn(
              'group relative flex items-center justify-between py-2 sm:py-1.5 pr-2 rounded-lg text-xs transition-colors cursor-pointer select-none min-h-[40px] sm:min-h-0',
              isActive
                ? 'bg-indigo-50/80 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200 font-medium'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200'
            )}
          >
            {/* Active Left Indicator */}
            {isActive && (
              <div className="absolute left-0 top-1 bottom-1 w-1 rounded-r bg-indigo-600 dark:bg-indigo-500" />
            )}

            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {/* Expand / Collapse Toggle */}
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => toggleCollapse(nb.id, e)}
                  className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3 h-3 stroke-[2]" />
                  ) : (
                    <ChevronDown className="w-3 h-3 stroke-[2]" />
                  )}
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}

              {/* Folder Icon */}
              {isCollapsed ? (
                <Folder
                  className={cn(
                    'w-3.5 h-3.5 shrink-0 transition-colors',
                    isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400 dark:text-zinc-500'
                  )}
                />
              ) : (
                <FolderOpen
                  className={cn(
                    'w-3.5 h-3.5 shrink-0 transition-colors',
                    isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400 dark:text-zinc-500'
                  )}
                />
              )}

              {/* Editable Name or Text */}
              {isEditing ? (
                <div
                  className="flex items-center gap-1 flex-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="text"
                    value={editNbName}
                    onChange={(e) => setEditNbName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(nb.id);
                      if (e.key === 'Escape') setEditingNbId(null);
                    }}
                    autoFocus
                    className="flex-1 bg-white dark:bg-zinc-800 border border-indigo-400 rounded px-1.5 py-0.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveRename(nb.id)}
                    className="p-0.5 text-emerald-600 hover:bg-emerald-50 rounded"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <span className="truncate">{nb.name}</span>
              )}
            </div>

            {/* Right badges & Overflow menu button */}
            {!isEditing && (
              <div className="flex items-center gap-1 shrink-0 ml-1">
                {nb.isPinned && (
                  <span title="置顶笔记本" className="text-indigo-500 shrink-0">
                    <Pin className="w-2.5 h-2.5 fill-current rotate-45" />
                  </span>
                )}
                {nb.isFavorite && (
                  <span title="收藏笔记本" className="text-amber-500 shrink-0">
                    <Star className="w-2.5 h-2.5 fill-current" />
                  </span>
                )}

                {nb.noteCount !== undefined && nb.noteCount > 0 && (
                  <span className="text-[10px] text-zinc-400 dark:text-zinc-500 px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800/80 font-mono">
                    {nb.noteCount}
                  </span>
                )}

                {/* Overflow (···) Menu Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuNbId(activeMenuNbId === nb.id ? null : nb.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-opacity"
                  title="更多操作"
                >
                  <MoreHorizontal className="w-3 h-3" />
                </button>

                {/* Popover Action Menu */}
                {activeMenuNbId === nb.id && (
                  <div
                    ref={menuRef}
                    className="absolute right-2 top-8 w-36 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 shadow-dropdown p-1 z-30 text-xs animate-in fade-in zoom-in-95 duration-75"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuNbId(null);
                        onCreateNotebook(nb.id);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                    >
                      <Plus className="w-3 h-3 text-zinc-400" />
                      <span>新建子笔记本</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleStartRename(nb, e)}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                    >
                      <Edit2 className="w-3 h-3 text-zinc-400" />
                      <span>重命名</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleTogglePinNotebook(nb, e)}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                    >
                      <Pin className="w-3 h-3 text-zinc-400 rotate-45" />
                      <span>{nb.isPinned ? '取消置顶' : '置顶笔记本'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        setActiveMenuNbId(null);
                        try {
                          info(`正在打包导出 "${nb.name}"...`);
                          await api.notebooks.downloadZip(nb.id, nb.name);
                          success(`笔记本 "${nb.name}" ZIP 导出完成`);
                        } catch (err: any) {
                          toastError(`导出失败: ${err.message}`);
                        }
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                    >
                      <Download className="w-3 h-3 text-zinc-400" />
                      <span>导出为 ZIP</span>
                    </button>

                    <div className="h-[1px] bg-zinc-100 dark:bg-zinc-800 my-1" />

                    <button
                      type="button"
                      onClick={(e) => handleDeleteNotebook(nb.id, nb.name, e)}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 text-left"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>删除笔记本</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Children items */}
          {hasChildren && !isCollapsed && renderNotebookTree(children, depth + 1)}
        </React.Fragment>
      );
    });
  };

  return (
    <nav className="h-full flex flex-col justify-between select-none text-xs text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-900 border-r border-zinc-200/80 dark:border-zinc-800/80">
      <div className="p-3 space-y-4 overflow-y-auto">
        {/* Section 1: Smart Views (All / Shared / Favorites / Templates / Trash) */}
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={onSelectAllNotes}
            className={cn(
              'w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg font-medium transition-colors text-left min-h-[40px] sm:min-h-0',
              isAllNotesActive
                ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200 font-semibold'
                : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
            )}
          >
            <FileText className="w-4 h-4 shrink-0 text-zinc-400 dark:text-zinc-500" />
            <span className="flex-1 truncate">全部笔记</span>
          </button>

          {onSelectSharedWithMe && (
            <button
              type="button"
              onClick={onSelectSharedWithMe}
              className={cn(
                'w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg font-medium transition-colors text-left min-h-[40px] sm:min-h-0',
                isSharedActive
                  ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200 font-semibold'
                  : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              <Users className="w-4 h-4 shrink-0 text-zinc-400 dark:text-zinc-500" />
              <span className="flex-1 truncate">与我共享</span>
            </button>
          )}

          {onSelectFavorites && (
            <button
              type="button"
              onClick={onSelectFavorites}
              className={cn(
                'w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg font-medium transition-colors text-left min-h-[40px] sm:min-h-0',
                isFavoritesActive
                  ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200 font-semibold'
                  : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              <Star className="w-4 h-4 shrink-0 text-amber-500 fill-current" />
              <span className="flex-1 truncate">快捷收藏</span>
            </button>
          )}

          {onOpenTemplates && (
            <button
              type="button"
              onClick={onOpenTemplates}
              className="w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg font-medium transition-colors text-left hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100 min-h-[40px] sm:min-h-0"
            >
              <LayoutTemplate className="w-4 h-4 shrink-0 text-blue-500" />
              <span className="flex-1 truncate">知识库模板</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSelectTrash}
            className={cn(
              'w-full flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg font-medium transition-colors text-left min-h-[40px] sm:min-h-0',
              isTrashActive
                ? 'bg-red-50 text-red-900 dark:bg-red-950/50 dark:text-red-200 font-semibold'
                : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
            )}
          >
            <Trash2 className="w-4 h-4 shrink-0 text-zinc-400 dark:text-zinc-500" />
            <span className="flex-1 truncate">回收站</span>
          </button>
        </div>

        {/* Section 2: Notebooks Tree */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
            <span>笔记本</span>
            <button
              type="button"
              onClick={() => onCreateNotebook()}
              className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
              title="新建根笔记本"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {rootNotebooks.length === 0 ? (
              <p className="px-2 py-2 text-zinc-400 italic text-[11px]">暂无笔记本</p>
            ) : (
              renderNotebookTree(rootNotebooks)
            )}
          </div>
        </div>

        {/* Section 3: Tags */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
            <span>标签</span>
            <button
              type="button"
              onClick={onCreateTag}
              className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
              title="新建标签"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {tags.length === 0 ? (
              <p className="px-2 py-2 text-zinc-400 italic text-[11px]">暂无标签</p>
            ) : (
              tags.map((tag) => {
                const isActive = selectedTagId === tag.id && !isTrashActive;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => onSelectTag(tag.id)}
                    className={cn(
                      'w-full flex items-center justify-between px-2.5 py-2 sm:py-1.5 rounded-lg transition-colors text-left group min-h-[40px] sm:min-h-0',
                      isActive
                        ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200 font-semibold'
                        : 'hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200 text-zinc-600 dark:text-zinc-400'
                    )}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: tag.color || '#6366f1' }}
                      />
                      <span className="truncate">{tag.name}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Subdued Footer: Connection status */}
      <div className="px-3.5 py-2.5 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-400 dark:text-zinc-500">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-2xs" />
          <span>云端已实时同步</span>
        </div>
        <span className="font-mono text-[10px]">v2.1</span>
      </div>
    </nav>
  );
};
