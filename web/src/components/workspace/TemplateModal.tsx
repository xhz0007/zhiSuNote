import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Notebook, Template } from '../../types';
import { useToast } from '../common/Toast';

interface TemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  notebooks: Notebook[];
  currentNotebookId?: string;
  onNoteCreated: (note: any) => void;
}

export const TemplateModal: React.FC<TemplateModalProps> = ({
  isOpen,
  onClose,
  notebooks,
  currentNotebookId,
  onNoteCreated,
}) => {
  const { success, error: toastError, info } = useToast();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>(currentNotebookId || '');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadTemplates();
      if (currentNotebookId) {
        setSelectedNotebookId(currentNotebookId);
      } else if (notebooks.length > 0) {
        setSelectedNotebookId(notebooks[0].id);
      }
    }
  }, [isOpen, currentNotebookId, notebooks]);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const data = await api.templates.list();
      setTemplates(data);
      if (data.length > 0 && !selectedTemplateId) {
        setSelectedTemplateId(data[0].id);
      }
    } catch (err: any) {
      toastError('加载模板失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);

  const handleUseTemplate = async () => {
    if (!selectedTemplateId) {
      info('请先选择一个模板');
      return;
    }
    if (!selectedNotebookId) {
      info('请选择要创建的目标笔记本');
      return;
    }

    setCreating(true);
    try {
      const newNote = await api.templates.instantiate(selectedTemplateId, {
        notebookId: selectedNotebookId,
        title: customTitle.trim() || undefined,
      });
      success(`已成功从「${selectedTemplate?.title}」创建笔记`);
      onNoteCreated(newNote);
      onClose();
    } catch (err: any) {
      toastError('创建笔记失败: ' + err.message);
    } finally {
      setCreating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-4xl h-[85vh] max-h-[700px] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span className="text-xl">📑</span> 知识库模板中心
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              基于企业最佳实践的结构化模板，快速构建会议、方案与周报
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Content Split: Left Templates List, Right Preview */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Column: Template Selection */}
          <div className="w-1/3 border-r border-slate-200 dark:border-slate-800 flex flex-col bg-slate-50/50 dark:bg-slate-950/30">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              内置与自定义模板 ({templates.length})
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-400">加载模板中...</div>
              ) : templates.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">暂无可用模板</div>
              ) : (
                templates.map((tmpl) => {
                  const isSelected = tmpl.id === selectedTemplateId;
                  return (
                    <button
                      key={tmpl.id}
                      onClick={() => setSelectedTemplateId(tmpl.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-all ${
                        isSelected
                          ? 'bg-blue-50/90 border-blue-500/50 text-blue-900 dark:bg-blue-950/40 dark:border-blue-500/50 dark:text-blue-100 shadow-sm'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-medium text-sm line-clamp-1">{tmpl.title}</span>
                        {tmpl.isSystem ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-medium">
                            官方内置
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-medium">
                            自定义
                          </span>
                        )}
                      </div>
                      {tmpl.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {tmpl.description}
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Preview & Options */}
          <div className="flex-1 flex flex-col bg-white dark:bg-slate-900 overflow-hidden">
            {selectedTemplate ? (
              <>
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-950/20">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        放入笔记本
                      </label>
                      <select
                        value={selectedNotebookId}
                        onChange={(e) => setSelectedNotebookId(e.target.value)}
                        className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      >
                        {notebooks.map((nb) => (
                          <option key={nb.id} value={nb.id}>
                            📁 {nb.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        自定义标题 (可选)
                      </label>
                      <input
                        type="text"
                        placeholder={selectedTemplate.title}
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Preview Content */}
                <div className="flex-1 p-6 overflow-y-auto font-mono text-xs text-slate-700 dark:text-slate-300 bg-slate-50/40 dark:bg-slate-950/50 whitespace-pre-wrap leading-relaxed select-text">
                  {selectedTemplate.content}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
                请在左侧选择模板以预览
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            按 <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">Esc</kbd> 关闭
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleUseTemplate}
              disabled={creating || !selectedTemplateId || !selectedNotebookId}
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              {creating ? (
                <>创建中...</>
              ) : (
                <>
                  <span>✨</span> 使用此模板新建
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
