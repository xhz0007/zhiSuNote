import React, { useState } from 'react';
import { Notebook } from '../../types';
import { api } from '../../lib/api';
import { useToast } from '../common/Toast';
import { Folder, FolderInput, X, Check } from 'lucide-react';
import { cn } from '../../lib/utils';

interface MoveNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  noteIds: string[];
  notebooks: Notebook[];
  currentNotebookId?: string;
  onMoved: () => void;
}

export const MoveNoteModal: React.FC<MoveNoteModalProps> = ({
  isOpen,
  onClose,
  noteIds,
  notebooks,
  currentNotebookId,
  onMoved,
}) => {
  const { success, error: toastError } = useToast();
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>(
    currentNotebookId || (notebooks[0]?.id ?? '')
  );
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  // Build tree structure for notebooks
  const rootNotebooks = notebooks.filter((nb) => !nb.parentId);
  const childMap = new Map<string, Notebook[]>();
  notebooks.forEach((nb) => {
    if (nb.parentId) {
      const list = childMap.get(nb.parentId) || [];
      list.push(nb);
      childMap.set(nb.parentId, list);
    }
  });

  const renderTree = (items: Notebook[], depth = 0) => {
    return items.map((nb) => {
      const children = childMap.get(nb.id) || [];
      const isSelected = selectedNotebookId === nb.id;
      const isCurrent = currentNotebookId === nb.id && noteIds.length === 1;

      return (
        <React.Fragment key={nb.id}>
          <div
            onClick={() => setSelectedNotebookId(nb.id)}
            style={{ paddingLeft: `${depth * 20 + 12}px` }}
            className={cn(
              'flex items-center justify-between py-2 pr-3 rounded-md cursor-pointer transition-colors text-xs',
              isSelected
                ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 font-medium'
                : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
            )}
          >
            <div className="flex items-center gap-2 truncate">
              <Folder
                className={cn(
                  'w-4 h-4 shrink-0',
                  isSelected ? 'text-brand-600' : 'text-zinc-400'
                )}
              />
              <span className="truncate">{nb.name}</span>
              {isCurrent && (
                <span className="text-[10px] text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                  当前位置
                </span>
              )}
            </div>
            {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
          </div>
          {children.length > 0 && renderTree(children, depth + 1)}
        </React.Fragment>
      );
    });
  };

  const handleConfirmMove = async () => {
    if (!selectedNotebookId) return;
    if (noteIds.length === 1 && selectedNotebookId === currentNotebookId) {
      onClose();
      return;
    }

    setLoading(true);
    try {
      if (noteIds.length === 1) {
        await api.notes.update(noteIds[0], { notebookId: selectedNotebookId });
        success('笔记已成功移动到目标笔记本');
      } else {
        await api.notes.batchMove(noteIds, selectedNotebookId);
        success(`已批量将 ${noteIds.length} 篇笔记移动到目标笔记本`);
      }
      onMoved();
      onClose();
    } catch (err: any) {
      toastError(err.message || '移动笔记失败，请确认是否有该笔记本的写权限');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <FolderInput className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {noteIds.length > 1 ? `批量移动 ${noteIds.length} 篇笔记` : '移动笔记到...'}
              </h3>
              <p className="text-[11px] text-zinc-400">请选择目标存放笔记本目录</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notebook List Tree */}
        <div className="p-3 flex-1 overflow-y-auto max-h-72 space-y-1">
          {notebooks.length === 0 ? (
            <p className="text-center py-6 text-xs text-zinc-400">暂无可用的笔记本</p>
          ) : (
            renderTree(rootNotebooks)
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            disabled={loading || !selectedNotebookId}
            onClick={handleConfirmMove}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-brand-600 hover:bg-brand-700 text-white shadow-xs transition-colors disabled:opacity-50"
          >
            {loading ? '移动中...' : '确认移动'}
          </button>
        </div>
      </div>
    </div>
  );
};
