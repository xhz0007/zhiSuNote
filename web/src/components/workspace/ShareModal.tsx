import React, { useState, useEffect } from 'react';
import { Note } from '../../types';
import { api } from '../../lib/api';
import { Button } from '../common/Button';
import { useToast } from '../common/Toast';
import {
  Shield,
  Users,
  X,
  UserPlus,
  Trash2,
  Loader2,
  Lock,
  Globe,
  Info,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  onPermissionsChange?: () => void;
}

interface NotePermissionItem {
  id: string;
  noteId: string;
  userId: string;
  email: string;
  displayName: string;
  role: 'viewer' | 'editor';
  createdAt: string;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  note,
  onPermissionsChange,
}) => {
  const { success, error: toastError } = useToast();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [owner, setOwner] = useState<{ id: string; email: string; displayName: string } | null>(null);
  const [permissions, setPermissions] = useState<NotePermissionItem[]>([]);
  const [isOwner, setIsOwner] = useState(true);
  const [canManage, setCanManage] = useState(true);

  // Add form
  const [emailInput, setEmailInput] = useState('');
  const [roleSelect, setRoleSelect] = useState<'viewer' | 'editor'>('viewer');
  const [userSuggestions, setUserSuggestions] = useState<any[]>([]);

  useEffect(() => {
    if (isOpen && note) {
      loadPermissions();
    }
  }, [isOpen, note.id]);

  const loadPermissions = async () => {
    setLoading(true);
    try {
      const res = await api.notes.listPermissions(note.id);
      setOwner(res.owner);
      setPermissions(res.permissions || []);
      setIsOwner(res.isOwner);
      setCanManage(res.canManage !== undefined ? res.canManage : res.isOwner);
    } catch (err: any) {
      toastError(err.message || '获取访问权限列表失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSearchUsers = async (val: string) => {
    setEmailInput(val);
    if (!val.trim()) {
      setUserSuggestions([]);
      return;
    }
    try {
      const users = await api.auth.searchUsers(val.trim());
      // Filter out existing owner and existing permissions
      const existingIds = new Set([
        owner?.id,
        ...permissions.map((p) => p.userId),
      ]);
      const filtered = (users || []).filter((u: any) => !existingIds.has(u.id));
      setUserSuggestions(filtered);
    } catch (err) {
      console.error('Failed to search users:', err);
    }
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;

    setSubmitting(true);
    try {
      await api.notes.grantPermission(note.id, {
        email: emailInput.trim(),
        role: roleSelect,
      });
      const roleName = roleSelect === 'editor' ? '可编辑' : '可查看';
      success(`成功添加成员 "${emailInput.trim()}" 并授予「${roleName}」角色`);
      setEmailInput('');
      setUserSuggestions([]);
      await loadPermissions();
      if (onPermissionsChange) onPermissionsChange();
    } catch (err: any) {
      if (err.message?.includes('403') || err.message?.includes('permission')) {
        toastError('您没有权限修改该笔记的访问角色 (403 Forbidden)');
      } else {
        toastError(err.message || '授予权限失败');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (userId: string, email: string) => {
    if (owner && userId === owner.id) {
      toastError('笔记所有者不可被移除（最后所有者保护）');
      return;
    }

    if (!confirm(`确定移除成员 "${email}" 对此笔记的访问权限吗？`)) return;

    try {
      await api.notes.revokePermission(note.id, userId);
      success(`已移除 "${email}" 的访问权限`);
      setPermissions((prev) => prev.filter((p) => p.userId !== userId));
      if (onPermissionsChange) onPermissionsChange();
    } catch (err: any) {
      if (err.message?.includes('403') || err.message?.includes('permission')) {
        toastError('您没有权限移除该成员 (403 Forbidden)');
      } else {
        toastError(err.message || '移除权限失败');
      }
    }
  };

  const handleChangeRole = async (userId: string, newRole: 'viewer' | 'editor', email: string) => {
    if (owner && userId === owner.id) {
      toastError('笔记所有者角色不可被修改');
      return;
    }

    try {
      await api.notes.grantPermission(note.id, {
        targetUserId: userId,
        role: newRole,
      });
      setPermissions((prev) =>
        prev.map((p) => (p.userId === userId ? { ...p, role: newRole } : p))
      );
      const roleText = newRole === 'editor' ? '可编辑' : '可查看';
      success(`已将 "${email}" 的权限更新为「${roleText}」`);
      if (onPermissionsChange) onPermissionsChange();
    } catch (err: any) {
      if (err.message?.includes('403') || err.message?.includes('permission')) {
        toastError('您没有权限修改该成员的角色 (403 Forbidden)');
      } else {
        toastError(err.message || '更新权限失败');
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-100 select-none">
      <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-xl shadow-modal border border-zinc-200 dark:border-zinc-800 overflow-hidden text-xs flex flex-col">
        {/* Header */}
        <div className="h-12 px-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            <Shield className="w-4 h-4 text-brand-600 dark:text-brand-400" />
            <span>访问权限</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Note Status Badge Banner */}
        <div className="px-5 py-3 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="truncate pr-2">
            <span className="text-[11px] text-zinc-400 block">当前笔记</span>
            <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
              {note.title || '（无标题笔记）'}
            </span>
          </div>

          <div className="shrink-0">
            {isOwner ? (
              permissions.length === 0 ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                  <Lock className="w-3 h-3" />
                  仅我
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800">
                  <Users className="w-3 h-3" />
                  已共享 · {permissions.length}人
                </span>
              )
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                <Globe className="w-3 h-3" />
                来自共享
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[420px] overflow-y-auto">
          {/* Add member form (for owners/managers) */}
          {canManage ? (
            <div className="space-y-2 relative">
              <label className="block font-semibold text-zinc-800 dark:text-zinc-200 text-xs">
                添加协同成员：
              </label>

              <form onSubmit={handleGrant} className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="输入企业邮箱或成员姓名搜索..."
                    value={emailInput}
                    onChange={(e) => handleSearchUsers(e.target.value)}
                    className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 transition-colors"
                  />

                  {/* Autocomplete suggestions */}
                  {userSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-9 bg-white dark:bg-zinc-900 rounded-lg shadow-modal border border-zinc-200 dark:border-zinc-800 py-1 z-30 max-h-40 overflow-y-auto">
                      {userSuggestions.map((u) => (
                        <div
                          key={u.id}
                          onClick={() => {
                            setEmailInput(u.email);
                            setUserSuggestions([]);
                          }}
                          className="px-3 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer flex items-center justify-between"
                        >
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">
                            {u.displayName || u.email}
                          </span>
                          <span className="text-[10px] text-zinc-400 font-mono">{u.email}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <select
                  value={roleSelect}
                  onChange={(e) => setRoleSelect(e.target.value as 'viewer' | 'editor')}
                  className="h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-brand-500"
                >
                  <option value="viewer">可查看</option>
                  <option value="editor">可编辑</option>
                </select>

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={submitting || !emailInput.trim()}
                  icon={<UserPlus className="w-3.5 h-3.5" />}
                  className="shrink-0 text-xs"
                >
                  {submitting ? '添加中...' : '添加'}
                </Button>
              </form>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0 text-zinc-400" />
              <span>您正在以受邀协同身份查看访问权限名单。仅所有者可添加成员或调整角色。</span>
            </div>
          )}

          {/* Member List */}
          <div className="space-y-2">
            <h4 className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px] uppercase tracking-wider">
              成员列表 ({permissions.length + (owner ? 1 : 0)})
            </h4>

            {loading ? (
              <div className="p-8 text-center text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-brand-600" />
                <span>加载访问权限名单...</span>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900">
                {/* Owner row (Protected, cannot be removed) */}
                {owner && (
                  <div className="p-3 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-950/30">
                    <div className="flex items-center gap-2.5 truncate">
                      <div className="w-7 h-7 rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300 flex items-center justify-center font-bold text-xs">
                        {owner.displayName?.charAt(0).toUpperCase() || 'O'}
                      </div>
                      <div className="truncate">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1.5">
                          <span>{owner.displayName || '创建者'}</span>
                          <span className="text-[10px] font-normal text-zinc-400 font-mono">
                            ({owner.email})
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-400">笔记创建者</span>
                      </div>
                    </div>

                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300 border border-brand-200/60 dark:border-brand-800/60">
                      所有者
                    </span>
                  </div>
                )}

                {/* Shared users */}
                {permissions.map((perm) => (
                  <div
                    key={perm.id}
                    className="p-3 flex items-center justify-between hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <div className="w-7 h-7 rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 flex items-center justify-center font-semibold text-xs">
                        {perm.displayName?.charAt(0).toUpperCase() || 'U'}
                      </div>
                      <div className="truncate">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1.5">
                          <span>{perm.displayName || perm.email}</span>
                          <span className="text-[10px] font-normal text-zinc-400 font-mono">
                            ({perm.email})
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-400">
                          {perm.role === 'editor' ? '可编辑成员' : '可查看成员'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canManage ? (
                        <>
                          <select
                            value={perm.role}
                            onChange={(e) =>
                              handleChangeRole(
                                perm.userId,
                                e.target.value as 'viewer' | 'editor',
                                perm.email
                              )
                            }
                            className="h-7 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-[11px] text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-brand-500"
                          >
                            <option value="viewer">可查看</option>
                            <option value="editor">可编辑</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => handleRevoke(perm.userId, perm.email)}
                            className="p-1 rounded text-zinc-400 hover:text-red-600 transition-colors"
                            title="移除此成员的访问权限"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-medium border',
                            perm.role === 'editor'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60'
                              : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                          )}
                        >
                          {perm.role === 'editor' ? '可编辑' : '可查看'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="h-12 px-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-end">
          <Button variant="primary" size="sm" onClick={onClose}>
            完成
          </Button>
        </div>
      </div>
    </div>
  );
};
