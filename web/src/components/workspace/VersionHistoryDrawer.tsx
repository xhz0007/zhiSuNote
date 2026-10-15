import React, { useState, useEffect } from 'react';
import { NoteVersion, Note } from '../../types';
import { api } from '../../lib/api';
import { Button } from '../common/Button';
import { useToast } from '../common/Toast';
import { formatDate, cn } from '../../lib/utils';
import {
  History,
  X,
  RotateCcw,
  Loader2,
  Clock,
  User as UserIcon,
  Columns,
  FileText,
  AlertCircle,
} from 'lucide-react';

interface VersionHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  canEdit?: boolean;
  onRestoreSuccess: (updatedNote: Note) => void;
}

export const VersionHistoryDrawer: React.FC<VersionHistoryDrawerProps> = ({
  isOpen,
  onClose,
  note,
  canEdit = true,
  onRestoreSuccess,
}) => {
  const { success, error: toastError } = useToast();
  const [versions, setVersions] = useState<NoteVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [selectedVersionDetail, setSelectedVersionDetail] = useState<NoteVersion | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [viewTab, setViewTab] = useState<'content' | 'diff'>('content');

  // Load versions list
  useEffect(() => {
    if (isOpen && note) {
      loadVersions();
    }
  }, [isOpen, note.id]);

  const loadVersions = async () => {
    setLoadingList(true);
    try {
      const data = await api.notes.listVersions(note.id);
      setVersions(data || []);
      if (data && data.length > 0) {
        setSelectedVersionId(data[0].id);
      } else {
        setSelectedVersionId(null);
        setSelectedVersionDetail(null);
      }
    } catch (err: any) {
      toastError(err.message || '加载版本历史失败');
    } finally {
      setLoadingList(false);
    }
  };

  // Load selected version detail
  useEffect(() => {
    if (!selectedVersionId || !note) {
      setSelectedVersionDetail(null);
      return;
    }

    setLoadingDetail(true);
    api.notes
      .getVersion(note.id, selectedVersionId)
      .then((detail) => setSelectedVersionDetail(detail))
      .catch((err) => {
        toastError(err.message || '获取版本详情失败');
        setSelectedVersionDetail(null);
      })
      .finally(() => setLoadingDetail(false));
  }, [selectedVersionId, note.id]);

  const handleRestore = async () => {
    if (!selectedVersionDetail) return;
    const confirmRestore = confirm(
      `确认将笔记恢复至版本 v${selectedVersionDetail.version_number}？\n\n系统将自动生成新版本并保存，不会覆盖历史审计记录。`
    );
    if (!confirmRestore) return;

    setRestoring(true);
    try {
      const res = await api.notes.restoreVersion(note.id, selectedVersionDetail.id);
      success(`已成功恢复至版本 v${selectedVersionDetail.version_number}（新版本：v${res.newVersion}）`);
      if (res.note) {
        onRestoreSuccess(res.note);
      }
      onClose();
    } catch (err: any) {
      toastError(err.message || '恢复版本失败');
    } finally {
      setRestoring(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="absolute right-0 top-11 bottom-0 w-full max-w-2xl bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-modal z-30 flex flex-col animate-in slide-in-from-right duration-200 text-xs select-none">
      {/* Drawer Header */}
      <div className="h-12 px-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-50/50 dark:bg-zinc-900/50">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-brand-600" />
          <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            笔记版本历史与审计
          </h3>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
            共 {versions.length} 个快照
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Drawer Body: Two Column Split */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sub-pane: Version Timeline */}
        <div className="w-60 border-r border-zinc-200 dark:border-zinc-800 flex flex-col h-full bg-zinc-50/40 dark:bg-zinc-950/40">
          <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
            修改记录时间轴
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingList ? (
              <div className="p-8 text-center text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-brand-600" />
                <span>加载历史版本...</span>
              </div>
            ) : versions.length === 0 ? (
              <div className="p-6 text-center text-zinc-400 italic">暂无历史版本记录</div>
            ) : (
              versions.map((ver) => {
                const isSelected = ver.id === selectedVersionId;
                return (
                  <div
                    key={ver.id}
                    onClick={() => setSelectedVersionId(ver.id)}
                    className={cn(
                      'p-2.5 rounded-lg cursor-pointer transition-colors text-left border',
                      isSelected
                        ? 'bg-brand-50/70 dark:bg-brand-950/40 border-brand-300 dark:border-brand-800 text-brand-900 dark:text-brand-100 shadow-xs'
                        : 'border-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    )}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5">
                        <span className="font-mono text-xs text-brand-600 dark:text-brand-400">
                          v{ver.version_number}
                        </span>
                        {ver.version_number === versions[0]?.version_number && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            最新
                          </span>
                        )}
                      </span>
                    </div>

                    <p className="text-[11px] font-medium truncate mt-1 text-zinc-800 dark:text-zinc-200">
                      {ver.title || '（无标题）'}
                    </p>

                    <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-400">
                      <span className="flex items-center gap-1 font-mono truncate max-w-[120px]">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        {formatDate(ver.created_at)}
                      </span>
                      <span className="flex items-center gap-0.5 truncate max-w-[80px]">
                        <UserIcon className="w-2.5 h-2.5 shrink-0" />
                        {ver.creator_name || '作者'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Sub-pane: Version Preview & Comparison */}
        <div className="flex-1 flex flex-col h-full bg-white dark:bg-zinc-900 overflow-hidden">
          {loadingDetail ? (
            <div className="flex-1 flex items-center justify-center text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-brand-600 mr-2" />
              <span>正在获取版本正文快照...</span>
            </div>
          ) : selectedVersionDetail ? (
            <>
              {/* Version Detail Toolbar */}
              <div className="h-11 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-50/30 dark:bg-zinc-900/30">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-brand-600 dark:text-brand-400">
                    快照 v{selectedVersionDetail.version_number}
                  </span>
                  <span className="text-zinc-400">•</span>
                  <span className="text-zinc-500 font-mono text-[11px]">
                    {formatDate(selectedVersionDetail.created_at)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* View Mode Toggle: Single vs Diff */}
                  <div className="flex items-center rounded-md bg-zinc-100 dark:bg-zinc-800 p-0.5 text-zinc-600 dark:text-zinc-400 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setViewTab('content')}
                      className={cn(
                        'px-2 py-0.5 rounded font-medium transition-colors flex items-center gap-1',
                        viewTab === 'content'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'hover:text-zinc-900 dark:hover:text-zinc-100'
                      )}
                    >
                      <FileText className="w-3 h-3" /> 快照内容
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewTab('diff')}
                      className={cn(
                        'px-2 py-0.5 rounded font-medium transition-colors flex items-center gap-1',
                        viewTab === 'diff'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'hover:text-zinc-900 dark:hover:text-zinc-100'
                      )}
                    >
                      <Columns className="w-3 h-3" /> 并排对比
                    </button>
                  </div>

                    {canEdit && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleRestore}
                        disabled={restoring}
                        icon={<RotateCcw className="w-3.5 h-3.5" />}
                        className="text-xs"
                      >
                        {restoring ? '恢复中...' : '恢复此版本'}
                      </Button>
                    )}
                </div>
              </div>

              {/* Version Content View */}
              <div className="flex-1 overflow-y-auto p-5 select-text font-mono text-xs">
                {viewTab === 'content' ? (
                  <div className="space-y-4">
                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
                      <div className="text-[10px] text-zinc-400 font-semibold uppercase mb-1">
                        历史标题
                      </div>
                      <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {selectedVersionDetail.title}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[10px] text-zinc-400 font-semibold uppercase">
                        历史正文内容 (Markdown)
                      </div>
                      <pre className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 whitespace-pre-wrap leading-relaxed text-zinc-800 dark:text-zinc-200 font-mono">
                        {selectedVersionDetail.content || '（空白正文）'}
                      </pre>
                    </div>
                  </div>
                ) : (
                  /* Side-by-Side Comparison (Current vs Historical) */
                  <div className="h-full flex flex-col space-y-3">
                    <div className="grid grid-cols-2 gap-3 text-[11px] font-semibold text-zinc-500">
                      <div className="p-2 rounded bg-amber-50/60 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/40">
                        历史版本 (v{selectedVersionDetail.version_number})
                      </div>
                      <div className="p-2 rounded bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                        当前在线版本
                      </div>
                    </div>

                    <div className="flex-1 grid grid-cols-2 gap-3 overflow-hidden">
                      {/* Left: Historical */}
                      <div className="h-full overflow-y-auto p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">
                        <div className="font-bold text-sm mb-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
                          {selectedVersionDetail.title}
                        </div>
                        {selectedVersionDetail.content}
                      </div>

                      {/* Right: Current */}
                      <div className="h-full overflow-y-auto p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">
                        <div className="font-bold text-sm mb-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
                          {note.title}
                        </div>
                        {note.content}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zinc-400">
              <AlertCircle className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mb-2" />
              <span>请在左侧时间轴中点击选中一个历史版本以对比或恢复</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
