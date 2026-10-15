import React from 'react';
import {
  FileText,
  FolderPlus,
  Search,
  Trash2,
  Star,
  Users,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from './Button';

export type EmptyStateVariant =
  | 'notes'
  | 'notebooks'
  | 'search'
  | 'trash'
  | 'favorites'
  | 'shared'
  | 'forbidden';

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  title?: string;
  description?: string;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  variant = 'notes',
  title,
  description,
  actionText,
  onAction,
  className,
}) => {
  const getDefaultContent = () => {
    switch (variant) {
      case 'notebooks':
        return {
          icon: <FolderPlus className="w-7 h-7 text-indigo-500/80 dark:text-indigo-400/80 stroke-[1.5]" />,
          title: '暂无笔记本',
          description: '创建笔记本以体系化沉淀企业知识与架构规范',
          actionText: '新建笔记本',
        };
      case 'search':
        return {
          icon: <Search className="w-7 h-7 text-zinc-400 dark:text-zinc-500 stroke-[1.5]" />,
          title: '未找到匹配结果',
          description: '尝试换个关键词，或清除当前筛选标签和日期限制',
          actionText: '清除筛选条件',
        };
      case 'trash':
        return {
          icon: <Trash2 className="w-7 h-7 text-zinc-400 dark:text-zinc-500 stroke-[1.5]" />,
          title: '回收站为空',
          description: '所有已废弃的笔记与文档都在此安全暂存',
          actionText: undefined,
        };
      case 'favorites':
        return {
          icon: <Star className="w-7 h-7 text-amber-500/80 stroke-[1.5]" />,
          title: '暂无快捷收藏',
          description: '点击笔记右上角的星标，将常用高频知识加入快捷访问',
          actionText: undefined,
        };
      case 'shared':
        return {
          icon: <Users className="w-7 h-7 text-blue-500/80 stroke-[1.5]" />,
          title: '暂无与我共享的文档',
          description: '团队成员授权给你的知识与设计文档将在此统一展示',
          actionText: undefined,
        };
      case 'forbidden':
        return {
          icon: <ShieldAlert className="w-7 h-7 text-amber-500/90 dark:text-amber-400 stroke-[1.5]" />,
          title: '暂无访问权限',
          description: '您没有权限查看或编辑此笔记，请联系所有者授权协同访问。',
          actionText: '返回笔记列表',
        };
      case 'notes':
      default:
        return {
          icon: <FileText className="w-7 h-7 text-indigo-500/80 dark:text-indigo-400/80 stroke-[1.5]" />,
          title: '开启你的第一篇笔记',
          description: '记录灵感、架构设计、技术方案或会议纪要',
          actionText: '新建笔记',
        };
    }
  };

  const defaults = getDefaultContent();
  const displayTitle = title || defaults.title;
  const displayDesc = description || defaults.description;
  const displayAction = actionText !== undefined ? actionText : defaults.actionText;

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-8 text-center select-none max-w-sm mx-auto',
        className
      )}
    >
      {/* Decorative Icon Circle */}
      <div className="relative mb-4">
        <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200/60 dark:border-zinc-700/50 flex items-center justify-center shadow-xs">
          {defaults.icon}
        </div>
        <div className="absolute -inset-1 rounded-2xl bg-indigo-500/5 dark:bg-indigo-400/5 -z-10 blur-xs" />
      </div>

      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5 tracking-tight">
        {displayTitle}
      </h3>
      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed mb-5">
        {displayDesc}
      </p>

      {displayAction && onAction && (
        <Button
          variant="primary"
          size="sm"
          onClick={onAction}
          icon={<Plus className="w-3.5 h-3.5" />}
          className="text-xs font-medium"
        >
          {displayAction}
        </Button>
      )}
    </div>
  );
};
