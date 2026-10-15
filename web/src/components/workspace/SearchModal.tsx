import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../lib/api';
import { Search, FileText, Folder, Clock, Loader2, ArrowRight, X } from 'lucide-react';
import { formatDate, cn } from '../../lib/utils';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectNote: (id: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose, onSelectNote }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setResults([]);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const handleQueryChange = (val: string) => {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!val.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await api.notes.list({ q: val.trim(), limit: 20 });
        setResults(res.items || []);
        setSelectedIndex(0);
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setLoading(false);
      }
    }, 250);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < results.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        onSelectNote(results[selectedIndex].id);
        onClose();
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-3 sm:pt-20 p-2 sm:p-4 z-50 animate-in fade-in duration-100">
      <div
        className="w-full max-w-xl bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden text-xs flex flex-col max-h-[85vh] sm:max-h-[70vh]"
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="h-13 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-3 shrink-0">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="搜索全文内容、代码、标题或标签..."
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-brand-600" />}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-100 dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-700">
            Esc
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="sm:hidden p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 min-h-[36px] min-w-[36px] flex items-center justify-center"
            title="关闭搜索"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-96 overflow-y-auto p-2">
          {query.trim() && !loading && results.length === 0 && (
            <div className="py-12 text-center text-zinc-400 italic">
              未找到与 &quot;{query}&quot; 相关的笔记
            </div>
          )}

          {!query.trim() && (
            <div className="py-8 text-center text-zinc-400 space-y-1">
              <p className="font-medium text-zinc-600 dark:text-zinc-300">全局全文检索引擎</p>
              <p className="text-[11px]">基于 PostgreSQL GIN 全文索引，仅检索您有权访问的笔记。</p>
            </div>
          )}

          {results.map((note, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <div
                key={note.id}
                onClick={() => {
                  onSelectNote(note.id);
                  onClose();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={cn(
                  'p-3 rounded-lg cursor-pointer transition-colors flex items-center justify-between gap-3',
                  isSelected
                    ? 'bg-brand-50 text-brand-900 dark:bg-brand-950/60 dark:text-brand-100'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40 text-zinc-800 dark:text-zinc-200'
                )}
              >
                <div className="flex-1 truncate">
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 shrink-0 text-brand-600" />
                    <span className="font-semibold text-xs truncate">
                      {note.title || '无标题笔记'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-1 pl-5">
                    {note.preview || '（无预览文本）'}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-[10px] text-zinc-400 shrink-0">
                  {note.notebookName && (
                    <span className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                      <Folder className="w-2.5 h-2.5" />
                      {note.notebookName}
                    </span>
                  )}
                  <span className="flex items-center gap-1 font-mono">
                    <Clock className="w-2.5 h-2.5" />
                    {formatDate(note.updatedAt || note.created_at)}
                  </span>
                  {isSelected && <ArrowRight className="w-3 h-3 text-brand-600" />}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
