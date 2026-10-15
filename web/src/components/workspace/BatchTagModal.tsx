import React, { useState } from 'react';
import { Tag } from '../../types';
import { api } from '../../lib/api';
import { useToast } from '../common/Toast';
import { Tag as TagIcon, X, Check } from 'lucide-react';
import { cn } from '../../lib/utils';

interface BatchTagModalProps {
  isOpen: boolean;
  onClose: () => void;
  noteIds: string[];
  allTags: Tag[];
  onSuccess: () => void;
}

export const BatchTagModal: React.FC<BatchTagModalProps> = ({
  isOpen,
  onClose,
  noteIds,
  allTags,
  onSuccess,
}) => {
  const { success, error: toastError } = useToast();
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [action, setAction] = useState<'add' | 'remove'>('add');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const toggleTag = (id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  };

  const handleConfirm = async () => {
    if (selectedTagIds.length === 0) return;
    setLoading(true);
    try {
      await api.notes.batchTag(noteIds, selectedTagIds, action);
      success(
        action === 'add'
          ? `已成功为 ${noteIds.length} 篇笔记打上所选标签`
          : `已从 ${noteIds.length} 篇笔记中移除所选标签`
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      toastError(err.message || '批量标签操作失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-sm bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <TagIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                批量标签操作 ({noteIds.length} 篇)
              </h3>
              <p className="text-[11px] text-zinc-400">选择要批量添加或移除的标签</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Toggle (Add vs Remove) */}
        <div className="px-5 pt-3">
          <div className="flex rounded-lg bg-zinc-100 dark:bg-zinc-800 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setAction('add')}
              className={cn(
                'flex-1 py-1 text-center rounded-md transition-colors',
                action === 'add'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              添加标签
            </button>
            <button
              type="button"
              onClick={() => setAction('remove')}
              className={cn(
                'flex-1 py-1 text-center rounded-md transition-colors',
                action === 'remove'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              移除标签
            </button>
          </div>
        </div>

        {/* Tags Selection List */}
        <div className="p-5 flex-1 overflow-y-auto max-h-56">
          {allTags.length === 0 ? (
            <p className="text-center py-4 text-xs text-zinc-400">暂无可用的标签</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {allTags.map((tag) => {
                const isSelected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all border',
                      isSelected
                        ? 'bg-brand-50 border-brand-500 text-brand-700 dark:bg-brand-950 dark:border-brand-500 dark:text-brand-300 font-medium'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    )}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: tag.color || '#3b82f6' }}
                    />
                    <span>{tag.name}</span>
                    {isSelected && <Check className="w-3 h-3 text-brand-600 dark:text-brand-400" />}
                  </button>
                );
              })}
            </div>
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
            disabled={loading || selectedTagIds.length === 0}
            onClick={handleConfirm}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-brand-600 hover:bg-brand-700 text-white shadow-xs transition-colors disabled:opacity-50"
          >
            {loading ? '处理中...' : action === 'add' ? '确认添加' : '确认移除'}
          </button>
        </div>
      </div>
    </div>
  );
};
