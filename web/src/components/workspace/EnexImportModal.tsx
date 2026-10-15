import React, { useState, useEffect } from 'react';
import { Notebook } from '../../types';
import { api } from '../../lib/api';
import { Button } from '../common/Button';
import { UploadCloud, CheckCircle2, AlertCircle, X, FileText, Download } from 'lucide-react';

interface EnexImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  notebooks: Notebook[];
  onImportSuccess: () => void;
}

export const EnexImportModal: React.FC<EnexImportModalProps> = ({
  isOpen,
  onClose,
  notebooks,
  onImportSuccess,
}) => {
  const [selectedNotebookId, setSelectedNotebookId] = useState(
    notebooks[0]?.id || ''
  );
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!isOpen) return null;

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-modal w-full max-w-sm p-6 flex flex-col items-center text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs">
            <UploadCloud className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              请在桌面端导入笔记本
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              ENEX 笔记本导入包含大文件解析、附件提取与笔记批量转换。为获得最佳上传速度与转换体验，请在桌面端浏览器（宽度 ≥ 768px）中操作。
            </p>
          </div>
          <Button
            variant="primary"
            onClick={onClose}
            className="w-full text-xs font-semibold py-2.5 min-h-[44px]"
          >
            知道了
          </Button>
        </div>
      </div>
    );
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setError(null);
    }
  };

  const handleStartImport = async () => {
    if (!file) {
      setError('请先选择一个 .enex 文件');
      return;
    }
    if (!selectedNotebookId) {
      setError('请选择目标笔记本');
      return;
    }

    setIsUploading(true);
    setError(null);
    setReport(null);

    try {
      const res = await api.import.enex(selectedNotebookId, file);
      setReport(res.report);
      onImportSuccess();
    } catch (err: any) {
      setError(err.message || '导入遇到错误');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownloadReport = async () => {
    if (!report) return;
    const targetNb = notebooks.find((nb) => nb.id === selectedNotebookId);
    try {
      await api.import.downloadReport(report, targetNb?.name);
    } catch (err: any) {
      alert(`下载对账报告失败: ${err.message}`);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-100">
      <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden text-xs">
        {/* Modal Header */}
        <div className="h-12 px-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            <UploadCloud className="w-4 h-4 text-brand-600" />
            <span>Evernote ENEX 迁移向导</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4">
          {!report ? (
            <>
              {error && (
                <div className="p-3 text-red-700 bg-red-50 dark:bg-red-950/40 dark:text-red-300 rounded-md border border-red-200 dark:border-red-900/50 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Notebook Selector */}
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  导入至目标笔记本
                </label>
                <select
                  value={selectedNotebookId}
                  onChange={(e) => setSelectedNotebookId(e.target.value)}
                  className="w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-brand-500"
                >
                  {notebooks.map((nb) => (
                    <option key={nb.id} value={nb.id}>
                      {nb.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* File Dropzone */}
              <div>
                <label className="block font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  选择 Evernote 导出的 .enex 文件 (上限 50MB)
                </label>
                <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg hover:border-brand-500 dark:hover:border-brand-500 cursor-pointer bg-zinc-50 dark:bg-zinc-950/50 transition-colors">
                  <FileText className="w-8 h-8 text-zinc-400 mb-2" />
                  {file ? (
                    <p className="font-semibold text-brand-600 dark:text-brand-400">
                      已选择: {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
                    </p>
                  ) : (
                    <>
                      <p className="font-medium text-zinc-700 dark:text-zinc-300">
                        点击选择或将 .enex 拖拽至此处
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        自动解析标题、富文本正文、时间戳、标签与图片附件
                      </p>
                    </>
                  )}
                  <input
                    type="file"
                    accept=".enex"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>
            </>
          ) : (
            /* Reconciliation Report */
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>ENEX 迁移对账报告</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 text-center">
                  <div className="text-zinc-400 text-[10px]">解析笔记总数</div>
                  <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                    {report.totalNotes}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-center">
                  <div className="text-emerald-600 dark:text-emerald-400 text-[10px]">成功导入</div>
                  <div className="text-base font-bold text-emerald-700 dark:text-emerald-300">
                    {report.importedNotes}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-center">
                  <div className="text-blue-600 dark:text-blue-400 text-[10px]">提取附件</div>
                  <div className="text-base font-bold text-blue-700 dark:text-blue-300">
                    {report.attachmentsImported}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 text-center">
                  <div className="text-zinc-400 text-[10px]">失败数</div>
                  <div className="text-base font-bold text-zinc-700 dark:text-zinc-300">
                    {report.failedNotes}
                  </div>
                </div>
              </div>

              {report.failures && report.failures.length > 0 && (
                <div className="p-3 bg-red-50 dark:bg-red-950/40 rounded-lg border border-red-200 text-red-600 text-[11px] space-y-1">
                  <strong>失败详情：</strong>
                  {report.failures.map((f: any, idx: number) => (
                    <div key={idx}>• {f.title}: {f.reason}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="h-12 px-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-end gap-2">
          {!report ? (
            <>
              <Button variant="secondary" size="sm" onClick={onClose} disabled={isUploading}>
                取消
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleStartImport}
                isLoading={isUploading}
                disabled={!file}
              >
                开始解析并导入
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDownloadReport}
                className="flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下载对账报告 (.md)</span>
              </Button>
              <Button variant="primary" size="sm" onClick={onClose}>
                完成并查看笔记
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
