import React, { useState, useEffect } from 'react';
import { Notebook, Note } from '../../types';
import { api } from '../../lib/api';
import { useToast } from '../common/Toast';
import {
  Globe,
  X,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';

interface WebClipperModalProps {
  isOpen: boolean;
  onClose: () => void;
  notebooks: Notebook[];
  defaultNotebookId?: string;
  onSuccess: (note: Note) => void;
}

export const WebClipperModal: React.FC<WebClipperModalProps> = ({
  isOpen,
  onClose,
  notebooks,
  defaultNotebookId,
  onSuccess,
}) => {
  const { success, error: toastError } = useToast();

  const [url, setUrl] = useState('');
  const [selectedNotebookId, setSelectedNotebookId] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [manualContent, setManualContent] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUrl('');
      setCustomTitle('');
      setManualContent('');
      setErrorMsg(null);
      setShowAdvanced(false);
      if (defaultNotebookId && notebooks.some((nb) => nb.id === defaultNotebookId)) {
        setSelectedNotebookId(defaultNotebookId);
      } else if (notebooks.length > 0) {
        setSelectedNotebookId(notebooks[0].id);
      }
    }
  }, [isOpen, defaultNotebookId, notebooks]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      setErrorMsg('请输入需要剪藏的网页链接');
      return;
    }

    if (!selectedNotebookId) {
      setErrorMsg('请选择存放剪藏笔记的目标笔记本');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);

      const res = await api.clipper.import({
        url: cleanUrl,
        notebookId: selectedNotebookId,
        title: customTitle.trim() || undefined,
        contentText: manualContent.trim() ? manualContent.trim() : undefined,
      });

      success(`成功剪藏网页「${res.title || '剪藏笔记'}」`);
      onSuccess(res.note);
      onClose();
    } catch (err: any) {
      const message = err.message || '剪藏网页失败，请检查网络或链接是否公开可访问';
      setErrorMsg(message);
      toastError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl w-full max-w-lg p-5 space-y-4 animate-in zoom-in-95 duration-100">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 flex items-center justify-center border border-brand-200 dark:border-brand-800">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                从链接剪藏网页 (Web Clipper)
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                服务端自动解析正文排版并转为 Markdown 笔记
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{errorMsg}</div>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* URL Input */}
          <div>
            <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
              网页链接 (URL) <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type="url"
                required
                autoFocus
                placeholder="https://example.com/article/tech-analysis"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full pl-3 pr-8 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 font-mono text-xs outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
              {url && (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                  title="在新标签页测试打开"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 mt-1">
              支持绝大部分公开新闻、技术博客、知识库与公众号文章
            </p>
          </div>

          {/* Notebook Selector */}
          <div>
            <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
              存入笔记本 <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <select
                value={selectedNotebookId}
                onChange={(e) => setSelectedNotebookId(e.target.value)}
                className="w-full pl-3 pr-8 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
              >
                {notebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Custom Title Override */}
          <div>
            <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
              笔记标题（可选，留空则自动提取网页标题）
            </label>
            <input
              type="text"
              placeholder="例如：2026 年最新架构解读"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
            />
          </div>

          {/* Advanced / Manual Content Override */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 flex items-center gap-1 font-medium"
            >
              {showAdvanced ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              <span>高级选项：手动提供网页正文 / 文本备用</span>
            </button>

            {showAdvanced && (
              <div className="mt-2 space-y-1.5 animate-in fade-in duration-100">
                <textarea
                  rows={4}
                  placeholder="若该网页需要企业登录鉴权或防爬策略较严，可直接在此处粘贴文章正文或 HTML..."
                  value={manualContent}
                  onChange={(e) => setManualContent(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs resize-none"
                />
                <p className="text-[10px] text-zinc-400">
                  填入内容时将优先直接采纳提交内容，无需服务端外网请求
                </p>
              </div>
            )}
          </div>

          {/* Notice info */}
          <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-700/60 text-zinc-500 dark:text-zinc-400 text-[11px] leading-relaxed">
            剪藏生成的笔记将自动关联原文来源并在编辑器顶部附带快捷回溯跳转链接。
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-xs font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-medium text-xs shadow-xs flex items-center gap-1.5 transition-colors"
            >
              {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{loading ? '正在抓取正文并剪藏...' : '开始剪藏'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
