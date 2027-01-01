import React, { useState, useRef, useEffect } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { ZhisuLogo } from '../common/ZhisuLogo';
import { Button } from '../common/Button';
import {
  Search,
  Plus,
  Sun,
  Moon,
  PanelLeft,
  UploadCloud,
  LogOut,
  Settings,
  Shield,
  Building2,
  ChevronDown,
  Check,
  Bell,
  AtSign,
  MessageSquare,
  Share2,
  Globe,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/utils';
import { shortcutLabel } from '../../lib/platform';

interface TopBarProps {
  onToggleSidebar: () => void;
  onNewNote: () => void;
  onOpenImport: () => void;
  onOpenClipper?: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onOpenAdminConsole?: () => void;
  searchQuery?: string;
  setSearchQuery?: (query: string) => void;
  workspaces?: any[];
  currentWorkspace?: any;
  onSelectWorkspace?: (ws: any) => void;
  onCreateWorkspace?: () => void;
  onSelectNote?: (noteId: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onToggleSidebar,
  onNewNote,
  onOpenImport,
  onOpenClipper,
  onOpenSearch,
  onOpenSettings,
  onOpenAdminConsole,
  workspaces = [],
  currentWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onSelectNote,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const { brandName, brandLogoUrl, isCustom } = useBranding();
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showWorkspaceDropdown, setShowWorkspaceDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const workspaceDropdownRef = useRef<HTMLDivElement>(null);
  const notifDropdownRef = useRef<HTMLDivElement>(null);

  const loadNotifications = async () => {
    try {
      const res = await api.notifications.list({ limit: 20 });
      setNotifications(res.items || []);
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 15000);
    return () => clearInterval(interval);
  }, []);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowUserDropdown(false);
      }
      if (workspaceDropdownRef.current && !workspaceDropdownRef.current.contains(e.target as Node)) {
        setShowWorkspaceDropdown(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    if (showUserDropdown || showWorkspaceDropdown || showNotifications) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showUserDropdown, showWorkspaceDropdown, showNotifications]);

  const handleMarkAllRead = async () => {
    try {
      await api.notifications.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleNotificationClick = async (notif: any) => {
    if (!notif.isRead) {
      try {
        await api.notifications.markRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        // ignore
      }
    }
    if (notif.entityType === 'note' && notif.entityId && onSelectNote) {
      onSelectNote(notif.entityId);
      setShowNotifications(false);
    }
  };

  const initials = (user?.displayName || user?.email || 'U')
    .substring(0, 2)
    .toUpperCase();

  return (
    <header className="h-12 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800/80 px-3.5 flex items-center justify-between gap-4 shrink-0 select-none z-20 no-print transition-colors">
      {/* Left: Sidebar Toggle, Brand Logo & Workspace Indicator */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
          title="展开/收起导航侧栏"
        >
          <PanelLeft className="w-4 h-4 stroke-[1.75]" />
        </button>

        <div className="flex items-center gap-2">
          {brandLogoUrl ? (
            <img
              src={brandLogoUrl}
              alt={brandName}
              className="h-6 max-w-[140px] object-contain shrink-0 rounded"
            />
          ) : (
            <ZhisuLogo variant="icon" size={24} />
          )}

          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-xs text-zinc-900 dark:text-zinc-100 tracking-tight">
              {brandName || '知序'}
            </span>
            <span className="text-[9px] font-mono tracking-wider font-semibold uppercase px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
              {isCustom ? '企业版' : 'Pro'}
            </span>
          </div>
        </div>

        {/* Workspace Pill Dropdown */}
        <div className="hidden lg:flex items-center gap-1 ml-1 text-zinc-400 dark:text-zinc-600 relative" ref={workspaceDropdownRef}>
          <span className="text-xs">/</span>
          <button
            type="button"
            onClick={() => setShowWorkspaceDropdown(!showWorkspaceDropdown)}
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] text-zinc-700 dark:text-zinc-300 bg-zinc-100/80 hover:bg-zinc-200/80 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 transition-colors"
            title="点击切换或新建知识工作区"
          >
            <Building2 className="w-3 h-3 text-indigo-500 shrink-0" />
            <span className="font-medium truncate max-w-[130px]">
              {currentWorkspace?.name || '企业工作区'}
            </span>
            <ChevronDown className="w-2.5 h-2.5 text-zinc-400" />
          </button>

          {showWorkspaceDropdown && (
            <div className="absolute left-3 top-full mt-2 w-56 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-dropdown p-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
              <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-zinc-100 dark:border-zinc-800/80 mb-1">
                切换知识工作区
              </div>
              <div className="max-h-48 overflow-y-auto space-y-0.5">
                {workspaces.map((ws: any) => {
                  const isSelected = (currentWorkspace?.id || workspaces[0]?.id) === ws.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => {
                        setShowWorkspaceDropdown(false);
                        onSelectWorkspace?.(ws);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-left"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Building2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span className="truncate font-medium">{ws.name}</span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {onCreateWorkspace && (
                <>
                  <div className="h-[1px] bg-zinc-100 dark:bg-zinc-800/80 my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowWorkspaceDropdown(false);
                      onCreateWorkspace();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors text-left font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>新建工作区...</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Middle: Prominent Clean Linear/Notion Style Search Bar */}
      <div className="flex-1 max-w-md hidden sm:block">
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between h-8 px-2.5 rounded-lg bg-zinc-100/70 hover:bg-zinc-100 dark:bg-zinc-800/50 dark:hover:bg-zinc-800 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-700/60 text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 transition-colors shrink-0" />
            <span className="truncate">全局搜索笔记、正文或标签...</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <kbd className="inline-flex items-center px-1.5 py-0.2 text-[10px] font-mono text-zinc-400 dark:text-zinc-500 bg-white dark:bg-zinc-900 rounded border border-zinc-200/80 dark:border-zinc-700/80 shadow-2xs">
              {shortcutLabel('K')}
            </kbd>
          </div>
        </button>
      </div>

      {/* Right: Actions, Theme Toggle, User Avatar */}
      <div className="flex items-center gap-1.5">
        {/* Mobile Search Icon Button (< 640px) */}
        <button
          type="button"
          onClick={onOpenSearch}
          className="sm:hidden p-2 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
          title="全局搜索"
        >
          <Search className="w-4 h-4" />
        </button>

        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenImport}
          icon={<UploadCloud className="w-3.5 h-3.5 text-zinc-500" />}
          className="hidden md:inline-flex text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          导入
        </Button>

        {onOpenClipper && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenClipper}
            icon={<Globe className="w-3.5 h-3.5 text-zinc-500" />}
            className="hidden md:inline-flex text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="从链接剪藏网页生成笔记"
          >
            剪藏
          </Button>
        )}

        {/* Sole Primary Accent Button: New Note */}
        <Button
          variant="primary"
          size="sm"
          onClick={onNewNote}
          icon={<Plus className="w-3.5 h-3.5" />}
          className="text-xs font-semibold shadow-xs"
        >
          新建
          <kbd className="hidden sm:inline-block ml-1 opacity-75 text-[10px] font-mono">N</kbd>
        </Button>

        {/* Notification Bell Dropdown */}
        <div className="relative" ref={notifDropdownRef}>
          <button
            type="button"
            onClick={() => {
              setShowNotifications(!showNotifications);
              if (!showNotifications) loadNotifications();
            }}
            className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors relative"
            title="通知中心"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-full mt-2 w-80 sm:w-88 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-modal p-0 z-50 text-xs animate-in fade-in zoom-in-95 duration-100 overflow-hidden">
              <div className="h-10 px-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-950/40">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  <Bell className="w-3.5 h-3.5 text-indigo-600" />
                  <span>通知中心</span>
                  {unreadCount > 0 && (
                    <span className="text-[10px] text-zinc-400 font-normal">
                      ({unreadCount} 条未读)
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                  >
                    全部已读
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-zinc-400 italic">
                    暂无新通知
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => handleNotificationClick(n)}
                      className={`p-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 cursor-pointer transition-colors flex items-start gap-2.5 ${
                        !n.isRead ? 'bg-indigo-50/30 dark:bg-indigo-950/20' : ''
                      }`}
                    >
                      <div className="mt-0.5 p-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0">
                        {n.type === 'mention' && <AtSign className="w-3 h-3 text-blue-500" />}
                        {n.type === 'comment' && <MessageSquare className="w-3 h-3 text-emerald-500" />}
                        {n.type === 'share' && <Share2 className="w-3 h-3 text-purple-500" />}
                        {n.type !== 'mention' && n.type !== 'comment' && n.type !== 'share' && (
                          <Bell className="w-3 h-3 text-indigo-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className={`truncate font-medium ${!n.isRead ? 'text-zinc-900 dark:text-zinc-100 font-semibold' : 'text-zinc-700 dark:text-zinc-300'}`}>
                            {n.title}
                          </span>
                          {!n.isRead && (
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0" />
                          )}
                        </div>
                        {n.content && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                            {n.content}
                          </p>
                        )}
                        <span className="text-[10px] text-zinc-400 font-mono block mt-1">
                          {formatDate(n.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors ml-0.5"
          title={theme === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400 rotate-0 transition-transform" />
          ) : (
            <Moon className="w-4 h-4 text-zinc-600 transition-transform" />
          )}
        </button>

        {/* User Avatar with Polished Dropdown Menu */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setShowUserDropdown(!showUserDropdown)}
            className="flex items-center gap-1 p-0.5 rounded-full hover:ring-2 hover:ring-indigo-500/20 transition-all focus:outline-none"
            title="用户账号菜单"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-semibold text-[11px] flex items-center justify-center shadow-xs">
              {initials}
            </div>
            <ChevronDown className="w-3 h-3 text-zinc-400 hidden sm:block" />
          </button>

          {showUserDropdown && (
            <div className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-dropdown p-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
              {/* User Header */}
              <div className="px-3 py-2 border-b border-zinc-100 dark:border-zinc-800/80 mb-1">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {user?.displayName || '企业用户'}
                </p>
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {user?.email || 'user@enterprise.com'}
                </p>
              </div>

              {/* Admin Console entry placed inside User Menu */}
              {onOpenAdminConsole && (
                <button
                  type="button"
                  onClick={() => {
                    setShowUserDropdown(false);
                    onOpenAdminConsole();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-left"
                >
                  <Shield className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span className="font-medium">企业管理控制台</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowUserDropdown(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-left"
              >
                <Settings className="w-3.5 h-3.5 text-zinc-400" />
                <span>偏好设置</span>
              </button>

              <div className="h-[1px] bg-zinc-100 dark:bg-zinc-800/80 my-1" />

              <button
                type="button"
                onClick={() => {
                  setShowUserDropdown(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>退出登录</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
