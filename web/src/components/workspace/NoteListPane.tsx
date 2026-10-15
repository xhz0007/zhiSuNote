import React, { useState } from 'react';
import { NoteListItem, Notebook, Tag } from '../../types';
import { formatDate, cleanExcerpt, cn } from '../../lib/utils';
import { api } from '../../lib/api';
import { useToast } from '../common/Toast';
import {
  Folder,
  Plus,
  Pin,
  Star,
  Paperclip,
  CheckSquare,
  Square,
  Trash2,
  Tag as TagIcon,
  FolderInput,
  X,
  SlidersHorizontal,
  Download,
  Users,
} from 'lucide-react';
import {
  AdvancedFilterDrawer,
  AdvancedFilterState,
} from './AdvancedFilterDrawer';
import { MoveNoteModal } from './MoveNoteModal';
import { BatchTagModal } from './BatchTagModal';
import { EmptyState } from '../common/EmptyState';
import { OnboardingBanner } from './OnboardingBanner';

interface NoteListPaneProps {
  notes: NoteListItem[];
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
  onNewNote: () => void;
  isLoading: boolean;
  title: string;
  notebooks?: Notebook[];
  allTags?: Tag[];
  onRefreshNotes: () => void;
  advancedFilters?: AdvancedFilterState;
  onApplyAdvancedFilters?: (filters: AdvancedFilterState) => void;
  onResetAdvancedFilters?: () => void;
  onCreateNotebook?: () => void;
  onOpenSearch?: () => void;
}

export const NoteListPane: React.FC<NoteListPaneProps> = ({
  notes,
  selectedNoteId,
  onSelectNote,
  onNewNote,
  isLoading,
  title,
  notebooks = [],
  allTags = [],
  onRefreshNotes,
  advancedFilters,
  onApplyAdvancedFilters,
  onResetAdvancedFilters,
  onCreateNotebook = () => {},
  onOpenSearch = () => {},
}) => {
  const { success, error: toastError } = useToast();
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());

  // Batch action modals
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showTagModal, setShowTagModal] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);

  const toggleSelectNote = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedNoteIds.size === notes.length) {
      setSelectedNoteIds(new Set());
    } else {
      setSelectedNoteIds(new Set(notes.map((n) => n.id)));
    }
  };

  const handleBatchTrash = async () => {
    if (selectedNoteIds.size === 0) return;
    if (!confirm(`确定将选中的 ${selectedNoteIds.size} 篇笔记移入回收站？`)) return;

    setBatchLoading(true);
    try {
      const ids = Array.from(selectedNoteIds);
      await api.notes.batchTrash(ids);
      success(`已成功将 ${ids.length} 篇笔记移入回收站`);
      setSelectedNoteIds(new Set());
      setIsSelectMode(false);
      onRefreshNotes();
    } catch (err: any) {
      toastError(err.message || '批量删除失败');
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchExport = async () => {
    if (selectedNoteIds.size === 0) return;
    setBatchLoading(true);
    try {
      const ids = Array.from(selectedNoteIds);
      await api.notes.batchExportZip(ids);
      success(`已成功打包导出 ${ids.length} 篇笔记`);
    } catch (err: any) {
      toastError(err.message || '批量导出失败');
    } finally {
      setBatchLoading(false);
    }
  };

  const hasActiveFilters =
    advancedFilters &&
    (advancedFilters.datePreset !== 'all' ||
      advancedFilters.attachmentFilter !== 'all' ||
      advancedFilters.selectedTagNames.length > 0);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-900 border-r border-zinc-200/80 dark:border-zinc-800/80 select-none relative transition-colors">
      {/* List Header */}
      <div className="h-12 px-3.5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 truncate">
          <span className="font-semibold text-xs tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
            {title}
          </span>
          <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
            {notes.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Advanced Filter Button */}
          {onApplyAdvancedFilters && (
            <button
              type="button"
              onClick={() => setShowFilterDrawer(!showFilterDrawer)}
              className={cn(
                'p-1.5 rounded-md transition-colors relative',
                hasActiveFilters
                  ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60'
                  : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              )}
              title="高级筛选"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {hasActiveFilters && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-indigo-600" />
              )}
            </button>
          )}

          {/* Toggle Multi-Select Mode */}
          <button
            type="button"
            onClick={() => {
              setIsSelectMode(!isSelectMode);
              if (isSelectMode) setSelectedNoteIds(new Set());
            }}
            className={cn(
              'p-1.5 rounded-md transition-colors',
              isSelectMode
                ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60'
                : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            )}
            title={isSelectMode ? '退出批量选择' : '批量操作'}
          >
            <CheckSquare className="w-3.5 h-3.5" />
          </button>

          {/* New Note Button */}
          <button
            type="button"
            onClick={onNewNote}
            className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 transition-colors"
            title="新建笔记 (快捷键 N)"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Optional Onboarding 3-Step Banner */}
      <OnboardingBanner
        onCreateNotebook={onCreateNotebook}
        onNewNote={onNewNote}
        onOpenSearch={onOpenSearch}
        notebooksCount={notebooks.length}
        notesCount={notes.length}
      />

      {/* Batch Operations Bar */}
      {isSelectMode && (
        <div className="px-3 py-2 bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/50 flex items-center justify-between text-xs animate-in slide-in-from-top-1 duration-150">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSelectAll}
              className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
            >
              {selectedNoteIds.size === notes.length ? '取消全选' : '全选'}
            </button>
            <span className="text-[11px] text-zinc-500">已选 {selectedNoteIds.size} 篇</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={selectedNoteIds.size === 0 || batchLoading}
              onClick={() => setShowMoveModal(true)}
              className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 disabled:opacity-40"
              title="批量移动到笔记本"
            >
              <FolderInput className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={selectedNoteIds.size === 0 || batchLoading}
              onClick={() => setShowTagModal(true)}
              className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 disabled:opacity-40"
              title="批量添加标签"
            >
              <TagIcon className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={selectedNoteIds.size === 0 || batchLoading}
              onClick={handleBatchExport}
              className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 disabled:opacity-40"
              title="批量导出为 ZIP 打包"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={selectedNoteIds.size === 0 || batchLoading}
              onClick={handleBatchTrash}
              className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-40"
              title="批量移入回收站"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setIsSelectMode(false);
                setSelectedNoteIds(new Set());
              }}
              className="p-1 rounded text-zinc-400 hover:text-zinc-600 hover:bg-white dark:hover:bg-zinc-800 ml-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Advanced Filter Drawer */}
      {showFilterDrawer && advancedFilters && onApplyAdvancedFilters && onResetAdvancedFilters && (
        <AdvancedFilterDrawer
          isOpen={showFilterDrawer}
          onClose={() => setShowFilterDrawer(false)}
          filters={advancedFilters}
          onApplyFilters={onApplyAdvancedFilters}
          onResetFilters={onResetAdvancedFilters}
          allTags={allTags}
        />
      )}

      {/* List Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/50">
        {isLoading ? (
          <div className="p-3.5 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="animate-pulse space-y-2 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40">
                <div className="h-3.5 bg-zinc-200 dark:bg-zinc-700/80 rounded w-3/4" />
                <div className="h-2.5 bg-zinc-200 dark:bg-zinc-700/50 rounded w-full" />
                <div className="h-2 bg-zinc-200 dark:bg-zinc-700/30 rounded w-1/3" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="h-full flex items-center justify-center py-12">
            <EmptyState
              variant={hasActiveFilters ? 'search' : 'notes'}
              onAction={hasActiveFilters && onResetAdvancedFilters ? onResetAdvancedFilters : onNewNote}
            />
          </div>
        ) : (
          notes.map((note) => {
            const isSelected = note.id === selectedNoteId;
            const isChecked = selectedNoteIds.has(note.id);
            const excerpt = cleanExcerpt(note.preview, note.title);

            return (
              <div
                key={note.id}
                onClick={() => {
                  if (isSelectMode) {
                    toggleSelectNote(note.id, {} as any);
                  } else {
                    onSelectNote(note.id);
                  }
                }}
                className={cn(
                  'p-3 cursor-pointer transition-colors text-left relative group',
                  isSelected && !isSelectMode
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'hover:bg-zinc-50/80 dark:hover:bg-zinc-800/30',
                  isChecked && 'bg-indigo-50/90 dark:bg-indigo-950/60'
                )}
              >
                {/* Clean 2px Left Active Brand Indicator */}
                {isSelected && !isSelectMode && (
                  <div className="absolute left-0 top-1 bottom-1 w-0.5 rounded-r bg-indigo-600 dark:bg-indigo-500" />
                )}

                {/* Row 1: Title + Badges + Time */}
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {isSelectMode && (
                      <button
                        type="button"
                        onClick={(e) => toggleSelectNote(note.id, e)}
                        className="mr-1 text-zinc-400 hover:text-indigo-600 shrink-0"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-3.5 h-3.5 text-indigo-600 fill-current/20" />
                        ) : (
                          <Square className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    {note.isPinned && (
                      <span title="已置顶" className="shrink-0 text-indigo-600 dark:text-indigo-400">
                        <Pin className="w-3 h-3 fill-current rotate-45" />
                      </span>
                    )}
                    {note.isFavorite && (
                      <span title="快捷访问 (收藏)" className="shrink-0 text-amber-500">
                        <Star className="w-3 h-3 fill-current" />
                      </span>
                    )}

                    {/* Permission / Role Badges */}
                    {note.isOwner === false ? (
                      note.currentUserRole === 'editor' || note.sharedRole === 'editor' ? (
                        <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/50">
                          可编辑
                        </span>
                      ) : (
                        <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/50">
                          可查看
                        </span>
                      )
                    ) : note.sharedUserCount && note.sharedUserCount > 0 ? (
                      <span title={`已共享 · ${note.sharedUserCount}人`} className="shrink-0 text-brand-600 dark:text-brand-400">
                        <Users className="w-3 h-3" />
                      </span>
                    ) : null}

                    <h3
                      className={cn(
                        'text-xs font-semibold truncate tracking-tight',
                        isSelected && !isSelectMode
                          ? 'text-indigo-950 dark:text-indigo-100'
                          : 'text-zinc-900 dark:text-zinc-100'
                      )}
                    >
                      {note.title || '无标题笔记'}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {note.attachmentCount !== undefined && note.attachmentCount > 0 && (
                      <span
                        title={`含 ${note.attachmentCount} 个附件`}
                        className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 flex items-center"
                      >
                        <Paperclip className="w-3 h-3" />
                      </span>
                    )}
                    <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-mono">
                      {formatDate(note.updatedAt)}
                    </span>
                  </div>
                </div>

                {/* Row 2: Clean Excerpt (first 60-80 chars) */}
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1 leading-relaxed mb-2">
                  {excerpt}
                </p>

                {/* Row 3: Subdued Notebook Pill, Owner info & Tag Dots */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {note.isOwner === false && note.ownerName && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-medium">
                      <span>所有者: {note.ownerName}</span>
                    </span>
                  )}

                  {note.notebookName && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                      <Folder className="w-2.5 h-2.5 text-zinc-400" />
                      <span className="truncate max-w-[100px]">{note.notebookName}</span>
                    </span>
                  )}

                  {note.tags &&
                    note.tags.map((tag) => (
                      <span
                        key={tag.id}
                        className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.2 rounded-md font-medium"
                        style={{
                          backgroundColor: `${tag.color || '#6366f1'}15`,
                          color: tag.color || '#6366f1',
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: tag.color || '#6366f1' }}
                        />
                        {tag.name}
                      </span>
                    ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Batch Move Modal */}
      {showMoveModal && (
        <MoveNoteModal
          isOpen={showMoveModal}
          onClose={() => setShowMoveModal(false)}
          noteIds={Array.from(selectedNoteIds)}
          notebooks={notebooks}
          onMoved={() => {
            setSelectedNoteIds(new Set());
            setIsSelectMode(false);
            onRefreshNotes();
          }}
        />
      )}

      {/* Batch Tag Modal */}
      {showTagModal && (
        <BatchTagModal
          isOpen={showTagModal}
          onClose={() => setShowTagModal(false)}
          noteIds={Array.from(selectedNoteIds)}
          allTags={allTags}
          onSuccess={() => {
            setSelectedNoteIds(new Set());
            setIsSelectMode(false);
            onRefreshNotes();
          }}
        />
      )}
    </div>
  );
};
