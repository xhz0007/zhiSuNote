import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button } from '../common/Button';
import { Trash2, RotateCcw, AlertTriangle, X, Loader2 } from 'lucide-react';
import { formatDate } from '../../lib/utils';

interface TrashModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreSuccess: () => void;
}

export const TrashModal: React.FC<TrashModalProps> = ({ isOpen, onClose, onRestoreSuccess }) => {
  const [trashedNotes, setTrashedNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [isEmptying, setIsEmptying] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadTrash();
    }
  }, [isOpen]);

  const loadTrash = async () => {
    setLoading(true);
    try {
      const res = await api.notes.listTrash();
      setTrashedNotes(res.items || []);
    } catch (err) {
      console.error('Failed to load trash:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async (id: string) => {
    setActionId(id);
    try {
      await api.notes.restore(id);
      setTrashedNotes((prev) => prev.filter((n) => n.id !== id));
      onRestoreSuccess();
    } catch (err: any) {
      alert(`恢复失败: ${err.message}`);
    } finally {
      setActionId(null);
    }
  };

  const handlePermanentDelete = async (id: string) => {
    if (!confirm('警告：永久删除将彻底清除该笔记及其附件和历史版本，此操作不可撤销！确定继续？')) {
      return;
    }
    setActionId(id);
    try {
      await api.notes.permanentDelete(id);
      setTrashedNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err: any) {
      alert(`彻底删除失败: ${err.message}`);
    } finally {
      setActionId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (trashedNotes.length === 0) return;
    if (!confirm(`警告：确定彻底清空回收站中全部 ${trashedNotes.length} 篇笔记吗？\n所有关联附件和历史版本将被永久抹除，此操作无法撤销！`)) {
      return;
    }
    setIsEmptying(true);
    try {
      await api.notes.emptyTrash();
      setTrashedNotes([]);
      onRestoreSuccess();
    } catch (err: any) {
      alert(`清空回收站失败: ${err.message}`);
    } finally {
      setIsEmptying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-100">
      <div className="w-full max-w-xl bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden text-xs">
        <div className="h-12 px-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            <Trash2 className="w-4 h-4 text-red-500" />
            <span>回收站管理</span>
            <span className="text-zinc-400 font-normal">({trashedNotes.length})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-96 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
          {loading ? (
            <div className="py-8 text-center text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-brand-600 mb-2" />
              <span>正在获取回收站清单...</span>
            </div>
          ) : trashedNotes.length === 0 ? (
            <div className="py-12 text-center text-zinc-400 italic">回收站为空</div>
          ) : (
            trashedNotes.map((note) => (
              <div key={note.id} className="py-3 flex items-center justify-between gap-4">
                <div className="flex-1 truncate">
                  <h4 className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {note.title || '无标题笔记'}
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    软删除于 {formatDate(note.updatedAt || note.updated_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRestore(note.id)}
                    isLoading={actionId === note.id}
                    icon={<RotateCcw className="w-3 h-3 text-emerald-600" />}
                  >
                    恢复
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handlePermanentDelete(note.id)}
                    isLoading={actionId === note.id}
                    icon={<AlertTriangle className="w-3 h-3" />}
                  >
                    彻底清除
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="h-12 px-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between">
          <div>
            {trashedNotes.length > 0 && (
              <Button
                variant="danger"
                size="sm"
                onClick={handleEmptyTrash}
                isLoading={isEmptying}
                icon={<Trash2 className="w-3 h-3" />}
              >
                清空回收站
              </Button>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      </div>
    </div>
  );
};
