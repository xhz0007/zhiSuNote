import React from 'react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../common/Button';
import {
  Search,
  Plus,
  Sun,
  Moon,
  Menu,
  BookOpen,
  UploadCloud,
  LogOut,
  User as UserIcon,
} from 'lucide-react';

interface TopBarProps {
  onToggleSidebar: () => void;
  onNewNote: () => void;
  onOpenImport: () => void;
  onOpenSearch: () => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onToggleSidebar,
  onNewNote,
  onOpenImport,
  onOpenSearch,
  searchQuery,
  setSearchQuery,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [showUserDropdown, setShowUserDropdown] = React.useState(false);

  return (
    <header className="h-13 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-4 flex items-center justify-between gap-4 shrink-0 select-none z-20">
      {/* Left: Brand & Sidebar Toggle */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          title="展开/折叠导航栏"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 font-semibold text-sm tracking-tight text-zinc-900 dark:text-zinc-100">
          <div className="w-6 h-6 rounded-md bg-brand-600 flex items-center justify-center text-white shadow-xs">
            <BookOpen className="w-3.5 h-3.5" />
          </div>
          <span>Antigravity Notes</span>
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 border border-brand-200/50 dark:border-brand-900/50">
            Enterprise
          </span>
        </div>
      </div>

      {/* Middle: Global Search Input */}
      <div className="flex-1 max-w-md hidden sm:block">
        <div
          onClick={onOpenSearch}
          className="relative flex items-center h-8 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 text-xs text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700 cursor-pointer transition-colors"
        >
          <Search className="w-3.5 h-3.5 mr-2 shrink-0 text-zinc-400" />
          <input
            type="text"
            placeholder="全文检索笔记、正文或标签..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-200 dark:bg-zinc-800 rounded border border-zinc-300 dark:border-zinc-700">
            /
          </kbd>
        </div>
      </div>

      {/* Right: Actions, Theme, User */}
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onOpenImport}
          icon={<UploadCloud className="w-3.5 h-3.5" />}
          className="hidden md:inline-flex text-xs"
        >
          ENEX 导入
        </Button>

        <Button
          variant="primary"
          size="sm"
          onClick={onNewNote}
          icon={<Plus className="w-3.5 h-3.5" />}
          className="text-xs font-medium"
        >
          新建
          <kbd className="hidden sm:inline-block ml-1 opacity-70 text-[10px] font-mono">N</kbd>
        </Button>

        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={toggleTheme}
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          title={theme === 'dark' ? '切换为浅色主题' : '切换为深色主题'}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-zinc-600" />
          )}
        </button>

        {/* User Profile & Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowUserDropdown(!showUserDropdown)}
            className="flex items-center gap-2 p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <div className="w-6 h-6 rounded-full bg-brand-100 dark:bg-brand-900/60 text-brand-700 dark:text-brand-300 flex items-center justify-center font-semibold text-xs border border-brand-300 dark:border-brand-800">
              {user?.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
            </div>
          </button>

          {showUserDropdown && (
            <div
              className="absolute right-0 mt-2 w-56 bg-white dark:bg-zinc-900 rounded-lg shadow-modal border border-zinc-200 dark:border-zinc-800 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 z-50 animate-in fade-in zoom-in-95 duration-100"
              onMouseLeave={() => setShowUserDropdown(false)}
            >
              <div className="px-3 py-2 border-b border-zinc-100 dark:border-zinc-800">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {user?.displayName || '企业用户'}
                </p>
                <p className="text-[11px] text-zinc-400 truncate">{user?.email}</p>
              </div>

              <div className="py-1">
                <div className="px-3 py-1.5 flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>角色：{user?.role || '成员 (Editor)'}</span>
                </div>
              </div>

              <div className="border-t border-zinc-100 dark:border-zinc-800 pt-1">
                <button
                  type="button"
                  onClick={logout}
                  className="w-full text-left px-3 py-1.5 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>退出当前账号</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
