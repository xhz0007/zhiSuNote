import React, { useState } from 'react';
import { Tag } from '../../types';
import { Filter, Calendar, Paperclip, X, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface AdvancedFilterState {
  datePreset: 'all' | '7d' | '30d' | 'custom';
  startDate?: string;
  endDate?: string;
  attachmentFilter: 'all' | 'has' | 'none';
  selectedTagNames: string[];
}

interface AdvancedFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: AdvancedFilterState;
  onApplyFilters: (filters: AdvancedFilterState) => void;
  onResetFilters: () => void;
  allTags: Tag[];
}

export const AdvancedFilterDrawer: React.FC<AdvancedFilterDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onApplyFilters,
  onResetFilters,
  allTags,
}) => {
  const [localFilters, setLocalFilters] = useState<AdvancedFilterState>(filters);

  if (!isOpen) return null;

  const handleDatePresetChange = (preset: 'all' | '7d' | '30d' | 'custom') => {
    let start: string | undefined = undefined;
    const now = new Date();

    if (preset === '7d') {
      const d = new Date();
      d.setDate(now.getDate() - 7);
      start = d.toISOString();
    } else if (preset === '30d') {
      const d = new Date();
      d.setDate(now.getDate() - 30);
      start = d.toISOString();
    }

    setLocalFilters((prev) => ({
      ...prev,
      datePreset: preset,
      startDate: start,
      endDate: preset === '7d' || preset === '30d' ? now.toISOString() : prev.endDate,
    }));
  };

  const toggleTag = (tagName: string) => {
    setLocalFilters((prev) => ({
      ...prev,
      selectedTagNames: prev.selectedTagNames.includes(tagName)
        ? prev.selectedTagNames.filter((t) => t !== tagName)
        : [...prev.selectedTagNames, tagName],
    }));
  };

  const handleApply = () => {
    onApplyFilters(localFilters);
    onClose();
  };

  const handleReset = () => {
    onResetFilters();
    setLocalFilters({
      datePreset: 'all',
      attachmentFilter: 'all',
      selectedTagNames: [],
    });
    onClose();
  };

  return (
    <div className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3.5 space-y-3.5 text-xs animate-in slide-in-from-top-2 duration-150">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
          <Filter className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
          <span>高级组合筛选</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleReset}
            className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
            title="重置筛选条件"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Date Range Selector */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
          <Calendar className="w-3 h-3" />
          更新时间范围
        </label>
        <div className="grid grid-cols-4 gap-1">
          {(['all', '7d', '30d', 'custom'] as const).map((preset) => {
            const labels = {
              all: '全部时间',
              '7d': '最近7天',
              '30d': '最近30天',
              custom: '自定义',
            };
            const isSelected = localFilters.datePreset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handleDatePresetChange(preset)}
                className={cn(
                  'py-1 rounded text-[11px] font-medium text-center transition-colors border',
                  isSelected
                    ? 'bg-white dark:bg-zinc-900 border-brand-500 text-brand-700 dark:text-brand-300 shadow-xs'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-900'
                )}
              >
                {labels[preset]}
              </button>
            );
          })}
        </div>

        {localFilters.datePreset === 'custom' && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <input
              type="date"
              value={localFilters.startDate ? localFilters.startDate.substring(0, 10) : ''}
              onChange={(e) =>
                setLocalFilters((prev) => ({
                  ...prev,
                  startDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                }))
              }
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs"
            />
            <input
              type="date"
              value={localFilters.endDate ? localFilters.endDate.substring(0, 10) : ''}
              onChange={(e) =>
                setLocalFilters((prev) => ({
                  ...prev,
                  endDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                }))
              }
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs"
            />
          </div>
        )}
      </div>

      {/* Attachment Filter */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
          <Paperclip className="w-3 h-3" />
          附件过滤
        </label>
        <div className="grid grid-cols-3 gap-1">
          {(['all', 'has', 'none'] as const).map((opt) => {
            const labels = { all: '全部', has: '仅含附件', none: '无附件' };
            const isSelected = localFilters.attachmentFilter === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setLocalFilters((prev) => ({ ...prev, attachmentFilter: opt }))}
                className={cn(
                  'py-1 rounded text-[11px] font-medium text-center transition-colors border',
                  isSelected
                    ? 'bg-white dark:bg-zinc-900 border-brand-500 text-brand-700 dark:text-brand-300 shadow-xs'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-900'
                )}
              >
                {labels[opt]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tags Filter */}
      {allTags.length > 0 && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            按标签联合筛选
          </label>
          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
            {allTags.map((tag) => {
              const isSelected = localFilters.selectedTagNames.includes(tag.name);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.name)}
                  className={cn(
                    'px-2 py-0.5 rounded text-[10px] font-medium transition-all border',
                    isSelected
                      ? 'bg-brand-50 border-brand-500 text-brand-700 dark:bg-brand-950 dark:border-brand-400 dark:text-brand-300'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  )}
                >
                  #{tag.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={handleReset}
          className="px-2.5 py-1 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
        >
          重置
        </button>
        <button
          type="button"
          onClick={handleApply}
          className="px-3.5 py-1 text-xs font-medium rounded bg-brand-600 hover:bg-brand-700 text-white shadow-xs"
        >
          应用筛选
        </button>
      </div>
    </div>
  );
};
