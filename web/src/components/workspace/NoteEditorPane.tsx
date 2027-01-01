import React, { useState, useEffect, useRef } from 'react';
import { Note, Attachment, Tag, Notebook } from '../../types';
import { api } from '../../lib/api';
import { Button } from '../common/Button';
import { useToast } from '../common/Toast';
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
  Plus,
  History,
  Users,
  Lock,
  Pin,
  Star,
  FolderInput,
  ArrowLeft,
  Bold,
  Italic,
  Strikethrough,
  Code,
  FileCode,
  Quote,
  List,
  ListOrdered,
  CheckSquare,
  Minus,
  Link2,
  Table,
  ListTree,
  Copy,
  Printer,
  Check,
  MoreHorizontal,
  MessageSquare,
  Shield,
  Globe,
} from 'lucide-react';
import { cn, formatDate } from '../../lib/utils';
import { copyText } from '../../lib/clipboard';
import { sanitizeRenderedHtml } from '../../lib/markdown';
import { shortcutLabel } from '../../lib/platform';
import { useAuth } from '../../context/AuthContext';
import { VersionHistoryDrawer } from './VersionHistoryDrawer';
import { ShareModal } from './ShareModal';
import { MoveNoteModal } from './MoveNoteModal';
import { EmptyState } from '../common/EmptyState';

interface NoteEditorPaneProps {
  note: Note | null;
  onUpdateNote: (updated: Partial<Note>) => void;
  onTrashNote: (id: string) => void;
  onSelectNote?: (id: string) => void;
  allTags: Tag[];
  notebooks?: Notebook[];
  onRefreshTags: () => void;
  onRefreshNote?: () => void;
  isLoading: boolean;
  onBack?: () => void;
  errorStatus?: number | null;
  onClearError?: () => void;
}

export const NoteEditorPane: React.FC<NoteEditorPaneProps> = ({
  note,
  onUpdateNote,
  onTrashNote,
  onSelectNote,
  allTags,
  notebooks = [],
  onRefreshTags,
  onRefreshNote,
  isLoading,
  onBack,
  errorStatus,
  onClearError,
}) => {
  const { user: currentUser } = useAuth();
  const { success, error: toastError, info } = useToast();

  const isOwner = note
    ? (note.isOwner !== undefined ? note.isOwner : (currentUser ? note.ownerId === currentUser.id : true))
    : true;
  const currentUserRole = note?.currentUserRole || (isOwner ? 'owner' : (note?.canEdit ? 'editor' : 'viewer'));
  const isViewer = Boolean(note && (currentUserRole === 'viewer' || note.canEdit === false));
  const canEdit = !isViewer;

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'synced'>('synced');
  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [showAttachments, setShowAttachments] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Tag popover
  const [showTagMenu, setShowTagMenu] = useState(false);
  const [newTagName, setNewTagName] = useState('');

  // AI Assistant states
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{ summary?: string; answer?: string; metadata?: any } | null>(null);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiProvider, setAiProvider] = useState<'local' | 'cloud'>('local');
  const [showVersionDrawer, setShowVersionDrawer] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [sharedUserCount, setSharedUserCount] = useState<number>(0);
  const [showOutline, setShowOutline] = useState(false);
  const [showBacklinks, setShowBacklinks] = useState(false);
  const [backlinksList, setBacklinksList] = useState<any[]>([]);
  const [loadingBacklinks, setLoadingBacklinks] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [commentsList, setCommentsList] = useState<any[]>([]);
  const [commentContent, setCommentContent] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    if (showMoreMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMoreMenu]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const loadPermissionsCount = () => {
    if (!note) return;
    api.notes
      .listPermissions(note.id)
      .then((p) => setSharedUserCount(p.permissions?.length || 0))
      .catch(() => setSharedUserCount(0));
  };

  const loadBacklinks = () => {
    if (!note) return;
    setLoadingBacklinks(true);
    api.notes
      .backlinks(note.id)
      .then((res) => setBacklinksList(res || []))
      .catch((err) => console.error('Failed to load backlinks:', err))
      .finally(() => setLoadingBacklinks(false));
  };

  const loadComments = () => {
    if (!note) return;
    api.notes
      .listComments(note.id)
      .then((res) => setCommentsList(res || []))
      .catch((err) => console.error('Failed to load comments:', err));
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note || !commentContent.trim() || commentSubmitting) return;
    setCommentSubmitting(true);
    try {
      const newComment = await api.notes.addComment(note.id, commentContent.trim());
      setCommentsList((prev) => [...prev, newComment]);
      setCommentContent('');
      success('评论已发布');
    } catch (err: any) {
      toastError(`发布评论失败: ${err.message}`);
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!note || !confirm('确定删除此条评论？')) return;
    try {
      await api.notes.deleteComment(note.id, commentId);
      setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      success('评论已删除');
    } catch (err: any) {
      toastError(`删除评论失败: ${err.message}`);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!note || isViewer) return;
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) continue;

        try {
          info('正在上传粘贴的剪贴板图片...');
          const uploaded = await api.attachments.upload(note.id, file);
          setAttachments((prev) => [uploaded, ...prev]);

          const target = e.currentTarget;
          const start = target.selectionStart || 0;
          const end = target.selectionEnd || 0;
          const imageMd = `\n![${uploaded.filename}](/api/attachments/${uploaded.id})\n`;
          const updatedContent = content.substring(0, start) + imageMd + content.substring(end);
          setContent(updatedContent);
          await api.notes.update(note.id, { title, content: updatedContent });
          setSaveStatus('saved');
          onUpdateNote({ title, content: updatedContent });
          success('剪贴板图片已上传并插入正文');
        } catch (err: any) {
          toastError(err.message || '图片上传失败');
        }
        break;
      }
    }
  };

  useEffect(() => {
    if (note) {
      setTitle(note.title);
      setContent(note.content);
      setSaveStatus('synced');
      setAiResult(null);
      loadPermissionsCount();
      loadBacklinks();
      loadComments();

      // If viewer, default to preview viewMode
      const viewer = note.currentUserRole === 'viewer' || note.canEdit === false;
      if (viewer) {
        setViewMode('preview');
      }

      // Load attachments
      api.attachments
        .list(note.id)
        .then((atts) => setAttachments(atts))
        .catch((err) => console.error('Failed to load attachments:', err));
    }
  }, [note?.id]);

  // Debounced Auto-save (800ms)
  const triggerAutoSave = (newTitle: string, newContent: string) => {
    if (!note || isViewer) return;
    setSaveStatus('saving');

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(async () => {
      try {
        await api.notes.update(note.id, { title: newTitle, content: newContent });
        setSaveStatus('saved');
        onUpdateNote({ title: newTitle, content: newContent });
      } catch (err: any) {
        console.error('Auto-save error:', err);
        setSaveStatus('synced');
        toastError(err.message || '自动保存失败');
      }
    }, 800);
  };

  const saveImmediately = async () => {
    if (!note) return;
    if (isViewer) {
      info('当前笔记为只读模式，无法保存修改');
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    setSaveStatus('saving');
    try {
      await api.notes.update(note.id, { title, content });
      setSaveStatus('saved');
      onUpdateNote({ title, content });
      success(`已保存 (${shortcutLabel('S')})`);
    } catch (err: any) {
      setSaveStatus('synced');
      toastError(err.message || '保存失败');
    }
  };

  const applyFormat = (type: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentText = textarea.value;
    const selectedText = currentText.substring(start, end);

    let replacement = '';
    let cursorOffset = 0;

    switch (type) {
      case 'bold':
        replacement = `**${selectedText || '加粗文本'}**`;
        cursorOffset = selectedText ? replacement.length : 2;
        break;
      case 'italic':
        replacement = `*${selectedText || '斜体文本'}*`;
        cursorOffset = selectedText ? replacement.length : 1;
        break;
      case 'strikethrough':
        replacement = `~~${selectedText || '删除线文本'}~~`;
        cursorOffset = selectedText ? replacement.length : 2;
        break;
      case 'h1':
        replacement = `\n# ${selectedText || '一级标题'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'h2':
        replacement = `\n## ${selectedText || '二级标题'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'h3':
        replacement = `\n### ${selectedText || '三级标题'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'code':
        replacement = `\`${selectedText || '代码'}\``;
        cursorOffset = selectedText ? replacement.length : 1;
        break;
      case 'codeblock':
        replacement = `\n\`\`\`ts\n${selectedText || '// 代码块'}\n\`\`\`\n`;
        cursorOffset = replacement.length;
        break;
      case 'quote':
        replacement = `\n> ${selectedText || '引用文本'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'ul':
        replacement = `\n- ${selectedText || '列表项'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'ol':
        replacement = `\n1. ${selectedText || '有序列表项'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'task':
        replacement = `\n- [ ] ${selectedText || '待办事项'}\n`;
        cursorOffset = replacement.length;
        break;
      case 'link':
        replacement = `[${selectedText || '链接文字'}](https://)`;
        cursorOffset = replacement.length - 1;
        break;
      case 'table':
        replacement = `\n| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n| 单元格 1 | 单元格 2 | 单元格 3 |\n`;
        cursorOffset = replacement.length;
        break;
      case 'hr':
        replacement = `\n\n---\n\n`;
        cursorOffset = replacement.length;
        break;
      default:
        return;
    }

    const newText = currentText.substring(0, start) + replacement + currentText.substring(end);
    setContent(newText);
    triggerAutoSave(title, newText);

    setTimeout(() => {
      textarea.focus();
      const newCursorPos = start + cursorOffset;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    }, 10);
  };

  const readingStats = React.useMemo(() => {
    const text = content || '';
    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const englishWords = (text.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[a-zA-Z0-9_-]+/g) || []).length;
    const totalWords = chineseChars + englishWords;
    const charCount = text.length;
    const readMinutes = Math.max(1, Math.ceil(totalWords / 300));
    return {
      words: totalWords,
      chars: charCount,
      readMinutes,
    };
  }, [content]);

  const tocItems = React.useMemo(() => {
    if (!content) return [];
    const lines = content.split('\n');
    const items: { id: string; level: number; text: string; line: number }[] = [];
    lines.forEach((line, index) => {
      const match = line.match(/^(#{1,3})\s+(.+)$/);
      if (match) {
        items.push({
          id: `heading-${index}`,
          level: match[1].length,
          text: match[2].trim(),
          line: index,
        });
      }
    });
    return items;
  }, [content]);

  const handleJumpToHeading = (item: { text: string; line: number }) => {
    if (viewMode === 'preview' || viewMode === 'split') {
      const container = previewContainerRef.current;
      if (container) {
        const headings = Array.from(container.querySelectorAll('h1, h2, h3'));
        const target = headings.find((h) => h.textContent?.includes(item.text));
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
    }
    if (textareaRef.current) {
      const lines = content.split('\n');
      let charPos = 0;
      for (let i = 0; i < item.line; i++) {
        charPos += lines[i].length + 1;
      }
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(charPos, charPos + lines[item.line].length);
    }
  };

  const handleCopyLink = async () => {
    if (!note) return;
    const noteUrl = `${window.location.origin}${window.location.pathname}?noteId=${note.id}`;
    const ok = await copyText(noteUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      success('笔记直达链接已复制到剪贴板');
    } else {
      toastError('复制链接失败');
    }
  };

  const handleCopyMarkdown = async () => {
    if (!note) return;
    const fullText = `# ${title}\n\n${content}`;
    const ok = await copyText(fullText);
    if (ok) {
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2000);
      success('完整 Markdown 内容已复制');
    } else {
      toastError('复制失败');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveImmediately();
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [note?.id, title, content]);

  const handleTogglePin = async () => {
    if (!note) return;
    try {
      const nextPinned = !note.isPinned;
      await api.notes.togglePin(note.id, nextPinned);
      onUpdateNote({ isPinned: nextPinned });
      success(nextPinned ? '已置顶笔记' : '已取消置顶');
    } catch (err: any) {
      toastError(err.message || '操作失败');
    }
  };

  const handleToggleFavorite = async () => {
    if (!note) return;
    try {
      const nextFav = !note.isFavorite;
      await api.notes.toggleFavorite(note.id, nextFav);
      onUpdateNote({ isFavorite: nextFav });
      success(nextFav ? '已加入快捷访问' : '已移出快捷访问');
    } catch (err: any) {
      toastError(err.message || '操作失败');
    }
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isViewer) return;
    const val = e.target.value;
    setTitle(val);
    triggerAutoSave(val, content);
  };

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (isViewer) return;
    const val = e.target.value;
    setContent(val);
    triggerAutoSave(title, val);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0 || !note || isViewer) return;
    const file = e.target.files[0];
    setIsUploading(true);
    try {
      const res = await api.attachments.upload(note.id, file);
      const newAtt = res.attachment || res;
      setAttachments((prev) => [...prev, newAtt]);
      setShowAttachments(true);
      success(`附件 "${file.name}" 上传成功`);
    } catch (err: any) {
      toastError(`上传失败: ${err.message}`);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (attId: string) => {
    if (isViewer) {
      toastError('只读模式下无法删除附件');
      return;
    }
    if (!confirm('确认删除此附件？')) return;
    try {
      await api.attachments.delete(attId);
      setAttachments((prev) => prev.filter((a) => a.id !== attId));
      success('附件已删除');
    } catch (err: any) {
      toastError(`删除附件失败: ${err.message}`);
    }
  };

  // Add / Remove Tags
  const handleAddTag = async (tagId: string) => {
    if (!note) return;
    try {
      await api.tags.addTagToNote(note.id, tagId);
      const tagObj = allTags.find((t) => t.id === tagId);
      if (tagObj) {
        const currentTags = note.tags || [];
        if (!currentTags.some((t) => t.id === tagId)) {
          onUpdateNote({ tags: [...currentTags, tagObj] });
        }
      }
      setShowTagMenu(false);
      success('标签已添加');
    } catch (err: any) {
      toastError(err.message || '添加标签失败');
    }
  };

  const handleCreateAndAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note || !newTagName.trim()) return;
    try {
      const created = await api.tags.create({ name: newTagName.trim() });
      await api.tags.addTagToNote(note.id, created.id);
      onRefreshTags();
      const currentTags = note.tags || [];
      onUpdateNote({ tags: [...currentTags, created] });
      setNewTagName('');
      setShowTagMenu(false);
      success(`标签 #${created.name} 已创建并关联`);
    } catch (err: any) {
      toastError(err.message || '创建标签失败');
    }
  };

  const handleRemoveTag = async (tagId: string) => {
    if (!note) return;
    try {
      await api.tags.removeTagFromNote(note.id, tagId);
      const currentTags = note.tags || [];
      onUpdateNote({ tags: currentTags.filter((t) => t.id !== tagId) });
      info('标签已移除');
    } catch (err: any) {
      toastError(err.message || '移除标签失败');
    }
  };

  // AI Actions
  const handleAiSummarize = async () => {
    if (!note) return;
    setAiLoading(true);
    setShowAiPanel(true);
    try {
      const res = await api.ai.summarize(note.id, aiProvider);
      setAiResult({ summary: res.summary, metadata: res.metadata });
      success('AI 摘要分析已生成');
    } catch (err: any) {
      toastError(`AI 总结失败: ${err.message}`);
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
      toastError(`AI 问答失败: ${err.message}`);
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

  if (errorStatus === 403) {
    return (
      <div className="h-full flex items-center justify-center p-8 bg-zinc-50/30 dark:bg-zinc-950/20">
        <EmptyState
          variant="forbidden"
          title="暂无访问权限"
          description="您没有权限查看此笔记，请联系所有者授权协同访问。"
          actionText="返回笔记列表"
          onAction={() => {
            if (onBack) onBack();
            if (onClearError) onClearError();
          }}
        />
      </div>
    );
  }

  if (!note) {
    return (
      <div className="h-full flex items-center justify-center p-8 bg-zinc-50/30 dark:bg-zinc-950/20">
        <EmptyState
          variant="notes"
          title="未选择任何笔记"
          description="从中间列表挑选一篇笔记以阅读或编辑，或按键盘 N 快速撰写新篇章。"
          actionText={undefined}
        />
      </div>
    );
  }

  const processInternalLinks = (rawText: string) => {
    if (!rawText) return '';
    return rawText.replace(/\[\[(.*?)\]\]/g, (_m, rawTarget) => {
      const target = rawTarget.trim();
      return `<a href="#note:${encodeURIComponent(target)}" class="internal-note-link inline-flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-400 bg-brand-50/80 dark:bg-brand-950/60 px-1.5 py-0.5 rounded border border-brand-200/50 dark:border-brand-900/50 hover:underline cursor-pointer" data-target="${encodeURIComponent(target)}">📄 ${target}</a>`;
    });
  };

  const handlePreviewClick = async (e: React.MouseEvent) => {
    // 1. Task checkbox toggle
    const targetEl = e.target as HTMLElement;
    if (targetEl.tagName === 'INPUT' && (targetEl as HTMLInputElement).type === 'checkbox') {
      const container = e.currentTarget;
      const allCheckboxes = Array.from(container.querySelectorAll('input[type="checkbox"]'));
      const idx = allCheckboxes.indexOf(targetEl as HTMLInputElement);
      if (idx !== -1 && note) {
        let taskCount = 0;
        const newContent = content.replace(/(- \[(?: |x|X)\])/g, (match) => {
          if (taskCount === idx) {
            taskCount++;
            return match.includes('x') || match.includes('X') ? '- [ ]' : '- [x]';
          }
          taskCount++;
          return match;
        });
        setContent(newContent);
        api.notes.update(note.id, { content: newContent }).then(() => {
          onUpdateNote({ content: newContent });
        }).catch(console.error);
        return;
      }
    }

    // 2. Internal link navigation
    const linkEl = (e.target as HTMLElement).closest('a[href^="#note:"], .internal-note-link') as HTMLAnchorElement | null;
    if (!linkEl) return;

    e.preventDefault();
    const rawTarget = linkEl.getAttribute('data-target') || linkEl.getAttribute('href')?.replace('#note:', '');
    if (!rawTarget) return;

    const queryOrId = decodeURIComponent(rawTarget);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(queryOrId);

    try {
      if (isUuid) {
        const found = await api.notes.get(queryOrId);
        if (found && onSelectNote) {
          onSelectNote(found.id);
          success(`已跳转至关联笔记 "${found.title}"`);
        }
      } else {
        const res = await api.notes.list({ q: queryOrId, limit: 5 });
        const match = res.items?.find((item: any) => item.title.toLowerCase() === queryOrId.toLowerCase()) || res.items?.[0];
        if (match && onSelectNote) {
          onSelectNote(match.id);
          success(`已跳转至内链笔记 "${match.title}"`);
        } else {
          info(`未找到标题为 "${queryOrId}" 的关联笔记或当前用户暂无访问权限`);
        }
      }
    } catch (err: any) {
      if (err.message?.includes('403') || err.message?.includes('permission')) {
        toastError('无权查看该内链笔记 (403 Forbidden)');
      } else {
        toastError(`内链跳转失败: ${err.message}`);
      }
    }
  };

  // Sanitize rendered HTML (XSS protection) and attach the auth token to
  // same-origin attachment URLs so images render inside the preview.
  const renderedHtml = sanitizeRenderedHtml(marked.parse(processInternalLinks(content || '')) as string);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-900 overflow-hidden relative">
      {/* Editor Top Toolbar */}
      <div className="h-11 px-3 sm:px-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xs z-10 no-print">
        {/* Left: Save state & View mode toggles */}
        <div className="flex items-center gap-2 sm:gap-3 text-xs min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 min-h-[36px] flex items-center gap-1 mr-1 shrink-0"
              title="返回笔记列表"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-xs font-medium">列表</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            {isViewer ? (
              <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-medium">
                <Eye className="w-3 h-3 text-amber-500" />
                <span>只读模式</span>
              </div>
            ) : (
              <>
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
                    <span className="text-zinc-400">已同步</span>
                  </>
                )}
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

        {/* Right: Primary Tools (AI, Access Permissions, Attachments, Overflow Menu) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* AI Assist */}
          <Button
            variant="ghost"
            size="sm"
            onClick={handleAiSummarize}
            icon={<Sparkles className="w-3.5 h-3.5 text-indigo-500" />}
            className="text-xs text-indigo-600 dark:text-indigo-400 bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/70 px-2 sm:px-3"
            title="企业 AI 智能分析"
          >
            <span className="hidden sm:inline">AI 智能分析</span>
          </Button>

          {/* Access Permissions */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowShareModal(true)}
            icon={<Users className="w-3.5 h-3.5 text-zinc-500" />}
            className="text-xs px-2 sm:px-3"
            title="查看与管理访问权限"
          >
            <span className="hidden sm:inline">访问权限</span>
            {sharedUserCount > 0 ? ` (${sharedUserCount})` : ''}
          </Button>

          {/* Attachments */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowAttachments(!showAttachments)}
            icon={<Paperclip className="w-3.5 h-3.5" />}
            className={cn(
              'text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-2 sm:px-3',
              attachments.length > 0 && 'text-indigo-600 font-semibold dark:text-indigo-400'
            )}
            title="查看附件列表"
          >
            <span className="hidden sm:inline">附件</span>
            {attachments.length > 0 ? ` (${attachments.length})` : ''}
          </Button>

          {/* Backlinks */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !showBacklinks;
              setShowBacklinks(next);
              if (next) loadBacklinks();
            }}
            icon={<Link2 className="w-3.5 h-3.5" />}
            className={cn(
              'text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-2 sm:px-3',
              backlinksList.length > 0 && 'text-indigo-600 font-semibold dark:text-indigo-400'
            )}
            title="查看双向反向链接"
          >
            <span className="hidden sm:inline">反链</span>
            {backlinksList.length > 0 ? ` (${backlinksList.length})` : ''}
          </Button>

          {/* Comments */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !showComments;
              setShowComments(next);
              if (next) loadComments();
            }}
            icon={<MessageSquare className="w-3.5 h-3.5" />}
            className={cn(
              'text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 px-2 sm:px-3',
              commentsList.length > 0 && 'text-indigo-600 font-semibold dark:text-indigo-400'
            )}
            title="查看评论与讨论"
          >
            <span className="hidden sm:inline">评论</span>
            {commentsList.length > 0 ? ` (${commentsList.length})` : ''}
          </Button>

          {/* Overflow Menu (···) */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setShowMoreMenu(!showMoreMenu)}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
              title="更多操作"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <div
                className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-dropdown p-1.5 z-40 text-xs animate-in fade-in zoom-in-95 duration-100"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    handleTogglePin();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <div className="flex items-center gap-2">
                    <Pin className={cn('w-3.5 h-3.5 rotate-45', note.isPinned && 'text-indigo-600 fill-current')} />
                    <span>{note.isPinned ? '取消置顶' : '置顶笔记'}</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleToggleFavorite();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <div className="flex items-center gap-2">
                    <Star className={cn('w-3.5 h-3.5', note.isFavorite && 'text-amber-500 fill-current')} />
                    <span>{note.isFavorite ? '移出快捷收藏' : '加入快捷收藏'}</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowVersionDrawer(true);
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <History className="w-3.5 h-3.5 text-zinc-400" />
                  <span>历史版本时间线</span>
                </button>

                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoveModal(true);
                      setShowMoreMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                  >
                    <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                    <span>移动至其他笔记本</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowOutline(!showOutline);
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <ListTree className="w-3.5 h-3.5 text-zinc-400" />
                  <span>文档大纲目录</span>
                </button>

                <div className="h-[1px] bg-zinc-100 dark:bg-zinc-800/80 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    handleCopyLink();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <div className="flex items-center gap-2">
                    <Link2 className="w-3.5 h-3.5 text-zinc-400" />
                    <span>复制内链卡片</span>
                  </div>
                  {copiedLink && <Check className="w-3 h-3 text-emerald-500" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleCopyMarkdown();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <div className="flex items-center gap-2">
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                    <span>复制 Markdown 源码</span>
                  </div>
                  {copiedMarkdown && <Check className="w-3 h-3 text-emerald-500" />}
                </button>

                <a
                  href={api.notes.exportUrl(note.id, 'markdown')}
                  download
                  onClick={() => setShowMoreMenu(false)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <Download className="w-3.5 h-3.5 text-zinc-400" />
                  <span>导出为 Markdown (.md)</span>
                </a>

                <a
                  href={api.notes.exportUrl(note.id, 'zip')}
                  download
                  onClick={() => setShowMoreMenu(false)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <Download className="w-3.5 h-3.5 text-zinc-400" />
                  <span>打包导出为 ZIP（含附件）</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    handlePrint();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-left"
                >
                  <Printer className="w-3.5 h-3.5 text-zinc-400" />
                  <span>打印 / 另存为 PDF</span>
                </button>

                {!isViewer && (
                  <>
                    <div className="h-[1px] bg-zinc-100 dark:bg-zinc-800/80 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        if (confirm('确定将此笔记移入回收站？')) {
                          onTrashNote(note.id);
                        }
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-left"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>移入回收站</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Editor Body */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Note Title & Tags Bar */}
        <div className="px-4 sm:px-8 pt-4 sm:pt-6 pb-2 shrink-0">
          {/* Permission & Security Badge Row */}
          <div className="flex items-center gap-2 mb-2.5">
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className={cn(
                "inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition-colors border",
                isOwner
                  ? (sharedUserCount > 0
                    ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 border-brand-200/60 dark:border-brand-800/60 hover:bg-brand-100 dark:hover:bg-brand-900/60"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-400 border-zinc-200/60 dark:border-zinc-700 hover:bg-zinc-200/70")
                  : (currentUserRole === 'editor'
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200/60 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/60")
              )}
              title="点击查看访问权限与协同成员"
            >
              {isOwner ? (
                sharedUserCount > 0 ? (
                  <>
                    <Users className="w-3.5 h-3.5" />
                    <span>已共享 · {sharedUserCount}人</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>仅我</span>
                  </>
                )
              ) : currentUserRole === 'editor' ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>来自共享 · 可编辑</span>
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>来自共享 · 可查看</span>
                </>
              )}
            </button>

            {isViewer && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full font-medium bg-amber-100/90 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800/70">
                <Eye className="w-3 h-3" />
                只读
              </span>
            )}
          </div>

          <input
            type="text"
            placeholder={isViewer ? "未命名笔记" : "输入笔记标题..."}
            value={title}
            onChange={handleTitleChange}
            readOnly={isViewer}
            className={cn(
              "w-full text-xl sm:text-2xl font-bold bg-transparent border-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-300 dark:placeholder:text-zinc-600 focus:outline-none",
              isViewer && "cursor-default select-text"
            )}
          />

          {/* Note Metadata / Tags Row */}
          <div className="flex items-center gap-2 mt-2.5 text-xs text-zinc-400 flex-wrap relative">
            <div className="flex items-center gap-1">
              <span>笔记本:</span>
              {!isViewer ? (
                <button
                  type="button"
                  onClick={() => setShowMoveModal(true)}
                  className="hover:underline inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-medium"
                  title="移动到其他笔记本"
                >
                  <FolderInput className="w-3 h-3 text-zinc-400" />
                  <span>{note.notebookName || '默认笔记本'}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-medium">
                  <FolderInput className="w-3 h-3 text-zinc-400" />
                  <span>{note.notebookName || '默认笔记本'}</span>
                </span>
              )}
            </div>

            {note.sourceUrl && (
              <>
                <span>•</span>
                <a
                  href={note.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-brand-600 dark:text-brand-400 hover:underline max-w-[180px] sm:max-w-[280px] truncate"
                  title={`网页剪藏来源: ${note.sourceUrl}`}
                >
                  <Globe className="w-3 h-3 shrink-0" />
                  <span className="truncate">来源: {note.sourceUrl}</span>
                </a>
              </>
            )}

            <span>•</span>

            {/* Tag Pills with Delete x */}
            {note.tags && note.tags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {note.tags.map((tag) => (
                  <span
                    key={tag.id}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-medium"
                    style={{
                      backgroundColor: `${tag.color || '#3b82f6'}18`,
                      color: tag.color || '#3b82f6',
                    }}
                  >
                    #{tag.name}
                    {!isViewer && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag.id)}
                        className="hover:opacity-75"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}

            {/* Add Tag Button & Dropdown */}
            {!isViewer && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowTagMenu(!showTagMenu)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>标签</span>
                </button>

                {showTagMenu && (
                  <div className="absolute left-0 mt-2 w-52 bg-white dark:bg-zinc-900 rounded-lg shadow-modal border border-zinc-200 dark:border-zinc-800 p-2 z-30 animate-in fade-in zoom-in-95 duration-100 text-xs">
                    <div className="font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5 px-1">
                      选择或创建标签
                    </div>

                    {/* Available tags */}
                    <div className="max-h-32 overflow-y-auto space-y-0.5 mb-2">
                      {allTags
                        .filter((t) => !note.tags?.some((nt) => nt.id === t.id))
                        .map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleAddTag(t.id)}
                            className="w-full text-left px-2 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 truncate text-zinc-700 dark:text-zinc-300"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: t.color || '#3b82f6' }}
                            />
                            <span className="truncate">{t.name}</span>
                          </button>
                        ))}
                    </div>

                    {/* Quick Create Tag Form */}
                    <form onSubmit={handleCreateAndAddTag} className="flex gap-1 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                      <input
                        type="text"
                        placeholder="新建标签名..."
                        value={newTagName}
                        onChange={(e) => setNewTagName(e.target.value)}
                        className="w-full h-7 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 text-xs focus:outline-none focus:border-brand-500"
                      />
                      <button
                        type="submit"
                        disabled={!newTagName.trim()}
                        className="h-7 px-2 rounded bg-brand-600 text-white disabled:opacity-50 text-xs"
                      >
                        +
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Content Pane (Edit / Preview / Split) */}
        <div className="flex-1 overflow-hidden flex px-4 sm:px-8 pb-4">
          {(viewMode === 'edit' || viewMode === 'split') && (
            <div className={cn('h-full flex flex-col', viewMode === 'split' ? 'w-1/2 pr-4 border-r border-zinc-200 dark:border-zinc-800' : 'w-full')}>
              {/* Quick Markdown Formatting Toolbar or Read-only banner */}
              {isViewer ? (
                <div className="py-1.5 px-3 mb-1.5 rounded-md bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/50 dark:border-amber-900/30 text-amber-800 dark:text-amber-300 text-xs flex items-center justify-between no-print shrink-0">
                  <div className="flex items-center gap-1.5 font-medium">
                    <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>当前具有「可查看」权限，编辑器处于只读模式</span>
                  </div>
                  <span className="text-[11px] text-amber-600/80 dark:text-amber-400/80">如需编辑请联系笔记所有者</span>
                </div>
              ) : (
                <div className="py-1 px-1 mb-1 border-b border-zinc-100 dark:border-zinc-800/80 flex items-center gap-0.5 text-zinc-500 dark:text-zinc-400 overflow-x-auto no-scrollbar max-w-full shrink-0 no-print">
                  <button
                    type="button"
                    onClick={() => applyFormat('bold')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="加粗 (**文本**)"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('italic')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="斜体 (*文本*)"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('strikethrough')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="删除线 (~~文本~~)"
                  >
                    <Strikethrough className="w-3.5 h-3.5" />
                  </button>

                  <div className="h-3.5 w-[1px] bg-zinc-200 dark:bg-zinc-800 mx-1" />

                  <button
                    type="button"
                    onClick={() => applyFormat('h1')}
                    className="px-1.5 py-0.5 rounded text-[11px] font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="一级标题 (#)"
                  >
                    H1
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('h2')}
                    className="px-1.5 py-0.5 rounded text-[11px] font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="二级标题 (##)"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('h3')}
                    className="px-1.5 py-0.5 rounded text-[11px] font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="三级标题 (###)"
                  >
                    H3
                  </button>

                  <div className="h-3.5 w-[1px] bg-zinc-200 dark:bg-zinc-800 mx-1" />

                  <button
                    type="button"
                    onClick={() => applyFormat('code')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="行内代码 (`代码`)"
                  >
                    <Code className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('codeblock')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="代码块 (```)"
                  >
                    <FileCode className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('quote')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="引用块 (>)"
                  >
                    <Quote className="w-3.5 h-3.5" />
                  </button>

                  <div className="h-3.5 w-[1px] bg-zinc-200 dark:bg-zinc-800 mx-1" />

                  <button
                    type="button"
                    onClick={() => applyFormat('ul')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="无序列表 (-)"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('ol')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="有序列表 (1.)"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('task')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="待办任务清单 (- [ ])"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('link')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="超链接 ([文字](url))"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('table')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="Markdown 表格"
                  >
                    <Table className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('hr')}
                    className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                    title="水平分割线 (---)"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <textarea
                ref={textareaRef}
                placeholder={isViewer ? "暂无笔记内容" : "使用 Markdown 自由记录想法、整理代码或粘入资料..."}
                value={content}
                onChange={handleContentChange}
                onPaste={handlePaste}
                readOnly={isViewer}
                className={cn(
                  "w-full flex-1 resize-none bg-transparent font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none py-2",
                  isViewer && "cursor-default select-text opacity-90"
                )}
              />
            </div>
          )}

          {(viewMode === 'preview' || viewMode === 'split') && (
            <div
              ref={previewContainerRef}
              className={cn(
                'h-full overflow-y-auto prose dark:prose-invert max-w-none text-xs leading-relaxed py-4 print-area',
                viewMode === 'split' ? 'w-1/2 pl-4' : 'w-full'
              )}
              onClick={handlePreviewClick}
              dangerouslySetInnerHTML={{ __html: renderedHtml as string }}
            />
          )}
        </div>

        {/* Editor Footer / Status Bar */}
        <div className="h-7 px-8 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400 bg-zinc-50/50 dark:bg-zinc-950/40 select-none shrink-0 no-print">
          <div className="flex items-center gap-3">
            <span>{readingStats.words} 词</span>
            <span>•</span>
            <span>{readingStats.chars} 字符</span>
            <span>•</span>
            <span>约 {readingStats.readMinutes} 分钟阅读</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowOutline(!showOutline)}
              className={cn(
                'px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors',
                showOutline
                  ? 'bg-brand-50 text-brand-600 dark:bg-brand-950/50 dark:text-brand-400 font-medium'
                  : 'hover:text-zinc-700 dark:hover:text-zinc-200'
              )}
              title="切换文档大纲 (TOC)"
            >
              <ListTree className="w-3 h-3" />
              <span>大纲 {tocItems.length > 0 ? `(${tocItems.length})` : ''}</span>
            </button>
            <span>•</span>
            <span>UTF-8</span>
            <span>•</span>
            <span>Markdown</span>
          </div>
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
              {!isViewer && (
                <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors">
                  <Upload className="w-3 h-3" />
                  <span>{isUploading ? '上传中...' : '上传新附件'}</span>
                  <input type="file" onChange={handleFileUpload} className="hidden" disabled={isUploading} />
                </label>
              )}

              <button
                type="button"
                onClick={() => setShowAttachments(false)}
                className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
            {attachments.length === 0 ? (
              <p className="text-xs text-zinc-400 italic col-span-full">暂无上传附件</p>
            ) : (
              attachments.map((att: any) => {
                const isImg = (att.mimeType || att.mime_type)?.startsWith('image/');
                const sizeKb = Math.round(Number(att.byteSize || att.byte_size || 0) / 1024);
                const downloadUrl = api.attachments.downloadUrl(att.id);

                return (
                  <div
                    key={att.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                  >
                    <div className="flex items-center gap-2.5 truncate flex-1 mr-2">
                      {isImg ? (
                        <img
                          src={downloadUrl}
                          alt={att.filename}
                          onClick={() => setPreviewImage(downloadUrl)}
                          className="w-7 h-7 object-cover rounded cursor-pointer border border-zinc-200 dark:border-zinc-700"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-brand-600 shrink-0" />
                      )}
                      <div className="truncate">
                        <span className="truncate font-medium block">{att.filename}</span>
                        <span className="text-[10px] text-zinc-400 font-mono">
                          {sizeKb} KB
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={downloadUrl}
                        download
                        className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                        title="下载附件"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                      {!isViewer && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAttachment(att.id)}
                          className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-zinc-400 hover:text-red-600"
                          title="删除附件"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Lightbox / Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative max-w-4xl max-h-screen">
            <img
              src={previewImage}
              alt="Preview"
              className="max-h-[85vh] max-w-full rounded-lg shadow-2xl object-contain"
            />
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute -top-3 -right-3 p-1.5 rounded-full bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 shadow-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* AI Assistant Drawer */}
      {showAiPanel && (
        <div className="absolute right-0 top-11 bottom-0 w-full sm:w-96 max-w-full bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-modal z-20 flex flex-col animate-in slide-in-from-right duration-200">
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

      {/* Dynamic Table of Contents (Outline) Drawer */}
      {showOutline && (
        <div className="absolute right-0 top-11 bottom-0 w-72 bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-modal z-20 flex flex-col animate-in slide-in-from-right duration-150 no-print">
          <div className="h-11 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <ListTree className="w-4 h-4 text-brand-600" />
              <span>文档大纲 ({tocItems.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowOutline(false)}
              className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 flex-1 overflow-y-auto space-y-1 text-xs">
            {tocItems.length === 0 ? (
              <div className="py-12 text-center text-zinc-400 italic">
                文档中未找到标题<br />
                <span className="text-[11px] not-italic text-zinc-400/80">
                  使用 #, ##, ### 创建各级标题后即可自动生成大纲
                </span>
              </div>
            ) : (
              tocItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleJumpToHeading(item)}
                  className={cn(
                    'w-full text-left py-1.5 px-2 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 truncate transition-colors block text-xs',
                    item.level === 1 && 'font-semibold text-zinc-900 dark:text-zinc-100',
                    item.level === 2 && 'pl-4 text-zinc-700 dark:text-zinc-300 font-medium',
                    item.level === 3 && 'pl-7 text-zinc-500 dark:text-zinc-400'
                  )}
                  title={item.text}
                >
                  <span className="text-zinc-400 font-mono mr-1.5">
                    {'#'.repeat(item.level)}
                  </span>
                  {item.text}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Backlinks & Referencing Notes Drawer */}
      {showBacklinks && (
        <div className="absolute right-0 top-11 bottom-0 w-full sm:w-96 max-w-full bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-modal z-20 flex flex-col animate-in slide-in-from-right duration-150 no-print">
          <div className="h-11 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Link2 className="w-4 h-4 text-indigo-600" />
              <span>反向链接与引用 ({backlinksList.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowBacklinks(false)}
              className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 flex-1 overflow-y-auto space-y-2 text-xs">
            {loadingBacklinks ? (
              <div className="py-12 text-center text-zinc-400 space-y-2">
                <Loader2 className="w-5 h-5 animate-spin mx-auto text-indigo-600" />
                <p>正在检索双向引用网络...</p>
              </div>
            ) : backlinksList.length === 0 ? (
              <div className="py-12 text-center text-zinc-400 space-y-2">
                <p className="italic font-medium">暂无其他笔记引用此篇笔记</p>
                <p className="text-[11px] text-zinc-400/80 px-4 leading-relaxed">
                  在其他笔记中使用 [[{note.title}]] 或直接粘贴本文链接，即可自动建立双向链接网络。
                </p>
              </div>
            ) : (
              backlinksList.map((bl) => (
                <div
                  key={bl.id}
                  onClick={() => {
                    if (onSelectNote) {
                      onSelectNote(bl.id);
                      success(`已跳转至关联笔记 "${bl.title}"`);
                    }
                  }}
                  className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-indigo-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 cursor-pointer transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate flex-1">
                      {bl.title}
                    </span>
                    <span className="text-[10px] text-zinc-400 shrink-0 ml-2 font-mono">
                      {bl.notebookName}
                    </span>
                  </div>
                  {bl.preview && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                      {bl.preview}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Comments & Collaboration Drawer */}
      {showComments && (
        <div className="absolute right-0 top-11 bottom-0 w-full sm:w-96 max-w-full bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-modal z-20 flex flex-col animate-in slide-in-from-right duration-150 no-print">
          <div className="h-11 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <span>笔记讨论与批注 ({commentsList.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowComments(false)}
              className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Comments list */}
          <div className="p-3 flex-1 overflow-y-auto space-y-3 text-xs">
            {commentsList.length === 0 ? (
              <div className="py-12 text-center text-zinc-400 space-y-2">
                <p className="italic font-medium">暂无评论</p>
                <p className="text-[11px] text-zinc-400/80 px-4 leading-relaxed">
                  在下方写下您的想法或反馈，输入 @成员 即可即时发送通知协作。
                </p>
              </div>
            ) : (
              commentsList.map((comm) => {
                const isAuthor = currentUser?.id === comm.userId;
                const isNoteOwner = currentUser?.id === note.ownerId;
                const canDelete = isAuthor || isNoteOwner;
                const initial = (comm.userName || comm.userEmail || 'U').substring(0, 1).toUpperCase();

                // Format content highlighting @mentions
                const formattedContent = comm.content.split(/(@[a-zA-Z0-9_\u4e00-\u9fa5.-]+)/g).map((chunk: string, idx: number) => {
                  if (chunk.startsWith('@')) {
                    return (
                      <span key={idx} className="font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1 py-0.2 rounded">
                        {chunk}
                      </span>
                    );
                  }
                  return chunk;
                });

                return (
                  <div
                    key={comm.id}
                    className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/30 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-semibold text-[10px] flex items-center justify-center">
                          {initial}
                        </div>
                        <div>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100 block leading-tight">
                            {comm.userName || comm.userEmail}
                          </span>
                          <span className="text-[10px] text-zinc-400 font-mono">
                            {formatDate(comm.createdAt)}
                          </span>
                        </div>
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(comm.id)}
                          className="p-1 rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          title="删除评论"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                      {formattedContent}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* New Comment Input */}
          <form onSubmit={handleAddComment} className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2">
            <textarea
              rows={2}
              value={commentContent}
              onChange={(e) => setCommentContent(e.target.value)}
              placeholder="写下讨论建议... 支持 @成员 实时通知"
              className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500 resize-none leading-relaxed"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-zinc-400">支持 @成员 提醒通知</span>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!commentContent.trim() || commentSubmitting}
                isLoading={commentSubmitting}
                icon={<Send className="w-3 h-3" />}
                className="text-xs"
              >
                发表
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Version History & Audit Drawer */}
      <VersionHistoryDrawer
        isOpen={showVersionDrawer}
        onClose={() => setShowVersionDrawer(false)}
        note={note}
        canEdit={canEdit}
        onRestoreSuccess={(updatedNote) => {
          onUpdateNote(updatedNote);
          setTitle(updatedNote.title);
          setContent(updatedNote.content);
        }}
      />

      {/* Note Sharing & Collaboration Modal */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        note={note}
        onPermissionsChange={loadPermissionsCount}
      />

      {/* Move Note Modal */}
      {showMoveModal && (
        <MoveNoteModal
          isOpen={showMoveModal}
          onClose={() => setShowMoveModal(false)}
          noteIds={[note.id]}
          notebooks={notebooks}
          currentNotebookId={note.notebookId}
          onMoved={() => {
            if (onRefreshNote) onRefreshNote();
          }}
        />
      )}
    </div>
  );
};
