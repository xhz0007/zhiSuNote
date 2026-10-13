import React, { useState, useEffect, useRef } from 'react';
import { Note, Attachment } from '../../types';
import { api } from '../../lib/api';
import { Button } from '../common/Button';
import { marked } from 'marked';
import {
  FileText,
  Trash2,
  Download,
  Paperclip,
  Sparkles,
  Eye,
  Edit3,
  Columns,
  Upload,
  X,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Send,
  Loader2,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface NoteEditorPaneProps {
  note: Note | null;
  onUpdateNote: (updated: Partial<Note>) => void;
  onTrashNote: (id: string) => void;
  isLoading: boolean;
}

export const NoteEditorPane: React.FC<NoteEditorPaneProps> = ({
  note,
  onUpdateNote,
  onTrashNote,
  isLoading,
}) => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'synced'>('synced');
  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [showAttachments, setShowAttachments] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // AI Assistant states
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{ summary?: string; answer?: string; metadata?: any } | null>(null);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiProvider, setAiProvider] = useState<'local' | 'cloud'>('local');

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync state when active note changes
  useEffect(() => {
    if (note) {
      setTitle(note.title);
      setContent(note.content);
      setSaveStatus('synced');
      setAiResult(null);

      // Load attachments
      api.attachments
        .list(note.id)
        .then((atts) => setAttachments(atts))
        .catch((err) => console.error('Failed to load attachments:', err));
    }
  }, [note?.id]);

  // Debounced Auto-save (800ms)
  const triggerAutoSave = (newTitle: string, newContent: string) => {
    if (!note) return;
    setSaveStatus('saving');

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(async () => {
      try {
        await api.notes.update(note.id, { title: newTitle, content: newContent });
        setSaveStatus('saved');
        onUpdateNote({ title: newTitle, content: newContent });
      } catch (err) {
        console.error('Auto-save error:', err);
        setSaveStatus('synced');
      }
    }, 800);
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setTitle(val);
    triggerAutoSave(val, content);
  };

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setContent(val);
    triggerAutoSave(title, val);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0 || !note) return;
    const file = e.target.files[0];
    setIsUploading(true);
    try {
      const newAtt = await api.attachments.upload(note.id, file);
      setAttachments((prev) => [...prev, newAtt]);
      setShowAttachments(true);
    } catch (err: any) {
      alert(`上传附件失败: ${err.message}`);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (attId: string) => {
    if (!confirm('确认删除此附件？')) return;
    try {
      await api.attachments.delete(attId);
      setAttachments((prev) => prev.filter((a) => a.id !== attId));
    } catch (err: any) {
      alert(`删除附件失败: ${err.message}`);
    }
  };

  const handleAiSummarize = async () => {
    if (!note) return;
    setAiLoading(true);
    setShowAiPanel(true);
    try {
      const res = await api.ai.summarize(note.id, aiProvider);
      setAiResult({ summary: res.summary, metadata: res.metadata });
    } catch (err: any) {
      alert(`AI 总结失败: ${err.message}`);
    } finally {
      setAiLoading(false);
    }
  };

  const handleAiAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note || !aiQuestion.trim()) return;
    setAiLoading(true);
    try {
      const res = await api.ai.ask(note.id, aiQuestion, aiProvider);
      setAiResult({ answer: res.answer, metadata: res.metadata });
    } catch (err: any) {
      alert(`AI 问答失败: ${err.message}`);
    } finally {
      setAiLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-white dark:bg-zinc-900">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  if (!note) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 bg-zinc-50/50 dark:bg-zinc-950/40 text-center text-zinc-400">
        <div className="w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center mb-4 border border-zinc-200 dark:border-zinc-800">
          <FileText className="w-8 h-8 text-zinc-300 dark:text-zinc-600" />
        </div>
        <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">未选择任何笔记</h3>
        <p className="text-xs text-zinc-400 mt-1 max-w-sm leading-relaxed">
          从中间列表挑选一篇笔记以阅读或编辑，或点击顶栏「新建」开始记录新知识。
        </p>
      </div>
    );
  }

  const renderedHtml = marked.parse(content || '');

  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-900 overflow-hidden relative">
      {/* Editor Top Toolbar */}
      <div className="h-11 px-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xs z-10">
        {/* Left: Save state & View mode toggles */}
        <div className="flex items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 text-zinc-400 font-mono text-[11px]">
            {saveStatus === 'saving' && (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-brand-600" />
                <span className="text-brand-600">正在保存...</span>
              </>
            )}
            {saveStatus === 'saved' && (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400">已保存</span>
              </>
            )}
            {saveStatus === 'synced' && (
              <>
                <Clock className="w-3 h-3 text-zinc-400" />
                <span>已同步</span>
              </>
            )}
          </div>

          <div className="h-4 w-[1px] bg-zinc-200 dark:bg-zinc-800" />

          {/* View Mode Toggle */}
          <div className="flex items-center rounded-md bg-zinc-100 dark:bg-zinc-800 p-0.5 text-zinc-600 dark:text-zinc-400">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={cn(
                'px-2 py-0.5 rounded text-[11px] font-medium transition-colors flex items-center gap-1',
                viewMode === 'edit'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              <Edit3 className="w-3 h-3" /> 编辑
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={cn(
                'px-2 py-0.5 rounded text-[11px] font-medium transition-colors flex items-center gap-1',
                viewMode === 'preview'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              <Eye className="w-3 h-3" /> 预览
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn(
                'px-2 py-0.5 rounded text-[11px] font-medium transition-colors flex items-center gap-1 hidden md:flex',
                viewMode === 'split'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'hover:text-zinc-900 dark:hover:text-zinc-100'
              )}
            >
              <Columns className="w-3 h-3" /> 分栏
            </button>
          </div>
        </div>

        {/* Right: Actions (AI, Attachments, Export, Delete) */}
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleAiSummarize}
            icon={<Sparkles className="w-3.5 h-3.5 text-purple-500" />}
            className="text-xs"
          >
            AI 智能分析
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowAttachments(!showAttachments)}
            icon={<Paperclip className="w-3.5 h-3.5" />}
            className={cn('text-xs', attachments.length > 0 && 'text-brand-600 font-semibold')}
          >
            附件 ({attachments.length})
          </Button>

          {/* Export Dropdown / Buttons */}
          <a
            href={api.notes.exportUrl(note.id, 'markdown')}
            download
            className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            title="导出为 Markdown"
          >
            <Download className="w-3.5 h-3.5" />
          </a>

          <a
            href={api.notes.exportUrl(note.id, 'zip')}
            download
            className="px-2 py-1 text-[11px] font-medium rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            title="打包导出为 ZIP（含附件）"
          >
            ZIP
          </a>

          <button
            type="button"
            onClick={() => {
              if (confirm('确定将此笔记移入回收站？')) {
                onTrashNote(note.id);
              }
            }}
            className="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 text-zinc-400 hover:text-red-600 transition-colors"
            title="移入回收站"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Note Title Input */}
        <div className="px-8 pt-6 pb-2 shrink-0">
          <input
            type="text"
            placeholder="输入笔记标题..."
            value={title}
            onChange={handleTitleChange}
            className="w-full text-2xl font-bold bg-transparent border-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-300 dark:placeholder:text-zinc-600 focus:outline-none"
          />

          {/* Note Metadata / Tags Row */}
          <div className="flex items-center gap-2 mt-2 text-xs text-zinc-400 flex-wrap">
            <span>笔记本: <strong className="text-zinc-600 dark:text-zinc-300">{note.notebookName || '默认笔记本'}</strong></span>
            <span>•</span>
            <span>更新于 {new Date(note.updatedAt).toLocaleString('zh-CN')}</span>

            {note.tags && note.tags.length > 0 && (
              <>
                <span>•</span>
                <div className="flex items-center gap-1 flex-wrap">
                  {note.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="text-[10px] px-1.5 py-0.5 rounded font-medium"
                      style={{
                        backgroundColor: `${tag.color || '#3b82f6'}15`,
                        color: tag.color || '#3b82f6',
                      }}
                    >
                      #{tag.name}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Content Pane (Edit / Preview / Split) */}
        <div className="flex-1 overflow-hidden flex px-8 pb-6">
          {(viewMode === 'edit' || viewMode === 'split') && (
            <div className={cn('h-full flex flex-col', viewMode === 'split' ? 'w-1/2 pr-4 border-r border-zinc-200 dark:border-zinc-800' : 'w-full')}>
              <textarea
                placeholder="使用 Markdown 自由记录想法、整理代码或粘入资料..."
                value={content}
                onChange={handleContentChange}
                className="w-full h-full resize-none bg-transparent font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none py-4"
              />
            </div>
          )}

          {(viewMode === 'preview' || viewMode === 'split') && (
            <div
              className={cn(
                'h-full overflow-y-auto prose dark:prose-invert max-w-none text-xs leading-relaxed py-4',
                viewMode === 'split' ? 'w-1/2 pl-4' : 'w-full'
              )}
              dangerouslySetInnerHTML={{ __html: renderedHtml as string }}
            />
          )}
        </div>
      </div>

      {/* Attachments Drawer */}
      {showAttachments && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-4 shrink-0 animate-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Paperclip className="w-4 h-4 text-zinc-500" />
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                附件列表 ({attachments.length})
              </h4>
            </div>

            <div className="flex items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors">
                <Upload className="w-3 h-3" />
                <span>{isUploading ? '上传中...' : '上传新附件'}</span>
                <input type="file" onChange={handleFileUpload} className="hidden" disabled={isUploading} />
              </label>

              <button
                type="button"
                onClick={() => setShowAttachments(false)}
                className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
            {attachments.length === 0 ? (
              <p className="text-xs text-zinc-400 italic col-span-full">暂无上传附件</p>
            ) : (
              attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                >
                  <div className="flex items-center gap-2 truncate flex-1 mr-2">
                    <FileText className="w-4 h-4 text-brand-600 shrink-0" />
                    <span className="truncate font-medium">{att.filename}</span>
                    <span className="text-[10px] text-zinc-400 shrink-0 font-mono">
                      ({Math.round(att.byteSize / 1024)} KB)
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={api.attachments.downloadUrl(att.id)}
                      download
                      className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                      title="下载附件"
                    >
                      <Download className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteAttachment(att.id)}
                      className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-zinc-400 hover:text-red-600"
                      title="删除附件"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* AI Assistant Drawer */}
      {showAiPanel && (
        <div className="absolute right-0 top-11 bottom-0 w-80 sm:w-96 bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-modal z-20 flex flex-col animate-in slide-in-from-right duration-200">
          <div className="h-11 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Sparkles className="w-4 h-4 text-purple-500" />
              <span>企业 AI Gateway 助手</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAiPanel(false)}
              className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 flex-1 overflow-y-auto space-y-4 text-xs">
            {/* Model Provider Switch */}
            <div className="flex items-center justify-between p-2 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">模型提供商:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAiProvider('local')}
                  className={cn(
                    'px-2 py-0.5 rounded text-[11px] font-medium transition-colors',
                    aiProvider === 'local'
                      ? 'bg-purple-600 text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                  )}
                >
                  Local ($0)
                </button>
                <button
                  type="button"
                  onClick={() => setAiProvider('cloud')}
                  className={cn(
                    'px-2 py-0.5 rounded text-[11px] font-medium transition-colors',
                    aiProvider === 'cloud'
                      ? 'bg-purple-600 text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                  )}
                >
                  Cloud
                </button>
              </div>
            </div>

            {/* Privacy & Sanitization Notice */}
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px]">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-500 mt-0.5" />
              <div>
                <strong>隐私保护已激活：</strong>
                模型零直连数据库。敏感 API 密钥、密码及邮件将在传输前自动脱敏。
              </div>
            </div>

            {/* AI Result Display */}
            {aiLoading ? (
              <div className="p-6 text-center text-zinc-400 space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-purple-500 mx-auto" />
                <p>AI 正在分析正文并合成见解...</p>
              </div>
            ) : aiResult ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/60 leading-relaxed whitespace-pre-wrap">
                  {aiResult.summary || aiResult.answer}
                </div>

                {/* Audit & Cost Breakdown */}
                {aiResult.metadata && (
                  <div className="p-2.5 rounded bg-zinc-100 dark:bg-zinc-800/80 text-[10px] text-zinc-500 dark:text-zinc-400 space-y-1 font-mono">
                    <div>模型: {aiResult.metadata.model} ({aiResult.metadata.provider})</div>
                    <div>Token 消耗: {aiResult.metadata.tokens?.total || 0}</div>
                    <div>预估成本: ${Number(aiResult.metadata.costEstimateUsd || 0).toFixed(6)} USD</div>
                    {aiResult.metadata.sanitization?.redactionsApplied > 0 && (
                      <div className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        已拦截并脱敏 {aiResult.metadata.sanitization.redactionsApplied} 处敏感字段
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-zinc-400 italic text-center py-4">点击上方「AI 智能分析」或在下方输入问题以提问本篇笔记。</p>
            )}
          </div>

          {/* Q&A Input Bar */}
          <form onSubmit={handleAiAsk} className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex gap-2">
            <input
              type="text"
              placeholder="向本篇笔记提问..."
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              className="flex-1 h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-purple-500"
            />
            <button
              type="submit"
              disabled={aiLoading || !aiQuestion.trim()}
              className="h-8 px-2.5 rounded-md bg-purple-600 text-white disabled:opacity-50 hover:bg-purple-700 transition-colors flex items-center justify-center shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
