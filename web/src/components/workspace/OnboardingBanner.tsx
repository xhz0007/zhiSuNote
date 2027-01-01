import React, { useState } from 'react';
import {
  FolderPlus,
  Edit3,
  Search,
  CheckCircle2,
  X,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { shortcutLabel } from '../../lib/platform';

interface OnboardingBannerProps {
  onCreateNotebook: () => void;
  onNewNote: () => void;
  onOpenSearch: () => void;
  notebooksCount: number;
  notesCount: number;
}

const STORAGE_KEY = 'antigravity_onboarding_dismissed';

export const OnboardingBanner: React.FC<OnboardingBannerProps> = ({
  onCreateNotebook,
  onNewNote,
  onOpenSearch,
  notebooksCount,
  notesCount,
}) => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  });

  const step1Done = notebooksCount > 0;
  const step2Done = notesCount > 0;
  const [step3Done, setStep3Done] = useState(false);

  const completedCount = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0);

  if (dismissed || (step1Done && step2Done && step3Done)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem(STORAGE_KEY, 'true');
  };

  const handleSearchStep = () => {
    setStep3Done(true);
    onOpenSearch();
  };

  return (
    <div className="mx-3 mt-3 mb-2 p-3.5 rounded-xl border border-indigo-200/60 dark:border-indigo-900/40 bg-gradient-to-br from-indigo-50/70 via-white to-white dark:from-indigo-950/30 dark:via-zinc-900 dark:to-zinc-900 shadow-xs relative overflow-hidden transition-all">
      {/* Background flare */}
      <div className="absolute -right-6 -bottom-6 w-24 h-24 bg-indigo-500/10 dark:bg-indigo-400/5 rounded-full blur-xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-indigo-600 dark:bg-indigo-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Sparkles className="w-3 h-3" />
          </div>
          <span className="font-semibold text-xs text-zinc-900 dark:text-zinc-100">
            企业知识库快速上手
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-indigo-100/80 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-medium">
            {completedCount} / 3 完成
          </span>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          className="p-1 rounded-md text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-zinc-800 transition-colors"
          title="关闭指引"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3 Step Pills */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-xs">
        {/* Step 1 */}
        <button
          type="button"
          onClick={onCreateNotebook}
          className={cn(
            'flex items-center justify-between p-2 rounded-lg text-left transition-all border',
            step1Done
              ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300'
              : 'bg-white/80 dark:bg-zinc-800/60 border-zinc-200/70 dark:border-zinc-700/60 text-zinc-700 dark:text-zinc-300 hover:border-indigo-300 dark:hover:border-indigo-700'
          )}
        >
          <div className="flex items-center gap-1.5 truncate">
            {step1Done ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <FolderPlus className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            )}
            <span className="truncate font-medium text-[11px]">1. 创建笔记本</span>
          </div>
          {!step1Done && <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />}
        </button>

        {/* Step 2 */}
        <button
          type="button"
          onClick={onNewNote}
          className={cn(
            'flex items-center justify-between p-2 rounded-lg text-left transition-all border',
            step2Done
              ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300'
              : 'bg-white/80 dark:bg-zinc-800/60 border-zinc-200/70 dark:border-zinc-700/60 text-zinc-700 dark:text-zinc-300 hover:border-indigo-300 dark:hover:border-indigo-700'
          )}
        >
          <div className="flex items-center gap-1.5 truncate">
            {step2Done ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Edit3 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            )}
            <span className="truncate font-medium text-[11px]">2. 撰写第一篇</span>
          </div>
          {!step2Done && <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />}
        </button>

        {/* Step 3 */}
        <button
          type="button"
          onClick={handleSearchStep}
          className={cn(
            'flex items-center justify-between p-2 rounded-lg text-left transition-all border',
            step3Done
              ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300'
              : 'bg-white/80 dark:bg-zinc-800/60 border-zinc-200/70 dark:border-zinc-700/60 text-zinc-700 dark:text-zinc-300 hover:border-indigo-300 dark:hover:border-indigo-700'
          )}
        >
          <div className="flex items-center gap-1.5 truncate">
            {step3Done ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Search className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            )}
            <span className="truncate font-medium text-[11px]">3. 试试 {shortcutLabel('K')}</span>
          </div>
          {!step3Done && <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />}
        </button>
      </div>
    </div>
  );
};
