import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Button } from '../common/Button';
import {
  Settings,
  X,
  Sun,
  Moon,
  ShieldCheck,
  Cpu,
  Key,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-100">
      <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden text-xs">
        {/* Header */}
        <div className="h-12 px-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            <Settings className="w-4 h-4 text-brand-600" />
            <span>企业知识库设置与偏好</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* User Profile */}
          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <h4 className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <span>当前登录用户</span>
            </h4>
            <div className="grid grid-cols-2 gap-2 text-zinc-600 dark:text-zinc-400">
              <div>名称：<strong className="text-zinc-800 dark:text-zinc-200">{user?.displayName}</strong></div>
              <div>邮箱：<strong className="text-zinc-800 dark:text-zinc-200">{user?.email}</strong></div>
              <div>角色：<span className="px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300 font-mono text-[10px]">{user?.role || 'editor'}</span></div>
              <div>认证方式：<span className="font-mono text-[10px]">{user?.authProvider || 'local'}</span></div>
            </div>
          </div>

          {/* Theme Settings */}
          <div className="space-y-2">
            <label className="block font-semibold text-zinc-900 dark:text-zinc-100">外观与主题</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={cn(
                  'p-3 rounded-lg border text-left flex items-center gap-3 transition-colors',
                  theme === 'light'
                    ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/20 text-brand-700 dark:text-brand-300'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                )}
              >
                <Sun className="w-5 h-5 text-amber-500" />
                <div>
                  <div className="font-semibold">浅色模式 (Light)</div>
                  <div className="text-[10px] text-zinc-400">高清晰度纸质排版质感</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={cn(
                  'p-3 rounded-lg border text-left flex items-center gap-3 transition-colors',
                  theme === 'dark'
                    ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/20 text-brand-700 dark:text-brand-300'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                )}
              >
                <Moon className="w-5 h-5 text-indigo-400" />
                <div>
                  <div className="font-semibold">深色模式 (Dark)</div>
                  <div className="text-[10px] text-zinc-400">降低夜间阅读视觉疲劳</div>
                </div>
              </button>
            </div>
          </div>

          {/* Microsoft Entra ID SSO Status */}
          <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Key className="w-4 h-4 text-blue-500" />
                <span>Microsoft Entra ID (Azure AD) SSO</span>
              </span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                已就绪
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              系统已配置 OIDC 单点登录。员工可直接通过企业 Microsoft 365 账号一键无感认证，并自动关联组织权限与专属笔记本。
            </p>
          </div>

          {/* Enterprise AI Gateway Configuration */}
          <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-purple-500" />
                <span>企业 AI Gateway 状态</span>
              </span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300">
                多模型双模切换
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              支持本地离线模型（Ollama / Llama 3.2，$0 成本）与云端模型（GPT-4o-mini / Gemini）按需切换。模型零直连数据库，全量请求均经 PII 脱敏过滤。
            </p>
          </div>

          {/* Legal and License */}
          <div className="pt-2 text-[11px] text-zinc-400 flex items-center justify-between border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>许可证：Apache-2.0 (组织内部使用零法律风险)</span>
            </div>
            <span className="font-mono text-[10px]">v0.1.0-release</span>
          </div>
        </div>

        {/* Footer */}
        <div className="h-12 px-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-end">
          <Button variant="primary" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      </div>
    </div>
  );
};
