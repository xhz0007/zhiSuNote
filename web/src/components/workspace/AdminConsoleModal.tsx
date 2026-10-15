import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../common/Toast';
import { useAuth } from '../../context/AuthContext';
import {
  Shield,
  Users,
  Building,
  Activity,
  HardDrive,
  CheckCircle2,
  XCircle,
  RefreshCw,
  X,
  Download,
  FileText,
  Paperclip,
  RotateCcw,
  Sliders,
  History,
  Lock,
  Unlock,
  UserPlus,
  Trash2,
  Mail,
  Palette,
  UploadCloud,
  Image as ImageIcon,
  HelpCircle,
  Plus,
  Check,
  Monitor,
  Sparkles,
  Cpu,
  Server,
  Key,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Button } from '../common/Button';
import { RoleItem, PermissionGroup, PermissionDefinition, OrgAiConfig, TestAiConnectionResult } from '../../types';
import { cn, formatDate } from '../../lib/utils';

import { useBranding } from '../../context/BrandingContext';
import { ZhisuLogo } from '../common/ZhisuLogo';

interface AdminConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType = 'members' | 'roles' | 'ai' | 'audit' | 'downloads' | 'system' | 'storage' | 'workspaces' | 'branding';

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { success, error: toastError, info } = useToast();

  const [activeTab, setActiveTab] = useState<TabType>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('zhisu_admin_active_tab') as TabType;
      if (
        saved &&
        ['members', 'roles', 'ai', 'audit', 'downloads', 'system', 'storage', 'workspaces', 'branding'].includes(saved)
      ) {
        return saved;
      }
    }
    return 'members';
  });

  const handleSelectTab = (tab: TabType) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      localStorage.setItem('zhisu_admin_active_tab', tab);
    }
  };

  const [loading, setLoading] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Tab Data States
  const [members, setMembers] = useState<any[]>([]);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [storageData, setStorageData] = useState<any>(null);

  // Download Governance States
  const [downloadResources, setDownloadResources] = useState<any[]>([]);
  const [downloadLogs, setDownloadLogs] = useState<any[]>([]);
  const [downloadSubTab, setDownloadSubTab] = useState<'policies' | 'logs'>('policies');
  const [downloadLogsQuery, setDownloadLogsQuery] = useState('');
  const [downloadLogsStatus, setDownloadLogsStatus] = useState('all');
  const [downloadLogsStartDate, setDownloadLogsStartDate] = useState('');
  const [downloadLogsEndDate, setDownloadLogsEndDate] = useState('');

  // System Audit Logs States
  const [systemLogs, setSystemLogs] = useState<any[]>([]);
  const [systemLogsQuery, setSystemLogsQuery] = useState('');
  const [systemLogsAction, setSystemLogsAction] = useState('all');
  const [systemLogsStartDate, setSystemLogsStartDate] = useState('');
  const [systemLogsEndDate, setSystemLogsEndDate] = useState('');

  // Governance & Retention States
  const [retentionDays, setRetentionDays] = useState(30);
  const [savingRetention, setSavingRetention] = useState(false);
  const [purgingTrash, setPurgingTrash] = useState(false);
  const [purgeResult, setPurgeResult] = useState<{ purgedCount: number; retentionDays: number } | null>(null);

  // Roles and Permissions States
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [permissionCatalog, setPermissionCatalog] = useState<{
    groups: PermissionGroup[];
    catalog: PermissionDefinition[];
  } | null>(null);
  const [editingRolePermissions, setEditingRolePermissions] = useState<string[]>([]);
  const [savingPermissions, setSavingPermissions] = useState(false);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || null;
  const isPermissionsDirty = (() => {
    if (!selectedRole) return false;
    const curPerms = (selectedRole.permissions || []).slice().sort().join(',');
    const newPerms = editingRolePermissions.slice().sort().join(',');
    return curPerms !== newPerms;
  })();

  // Create Role Modal States
  const [showCreateRoleModal, setShowCreateRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [newRoleCopyFromId, setNewRoleCopyFromId] = useState('');
  const [creatingRole, setCreatingRole] = useState(false);
  const [deletingRole, setDeletingRole] = useState(false);

  // Member Invitation States
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [inviteDisplayName, setInviteDisplayName] = useState('');
  const [inviting, setInviting] = useState(false);

  // Model & AI Provider Configuration States
  const [aiConfig, setAiConfig] = useState<OrgAiConfig | null>(null);
  const [savingAiConfig, setSavingAiConfig] = useState(false);
  const [testingAiConnection, setTestingAiConnection] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<TestAiConnectionResult | null>(null);

  // Form fields
  const [aiProviderType, setAiProviderType] = useState<'local' | 'openai_compatible' | 'azure_openai'>('local');
  const [aiBaseUrl, setAiBaseUrl] = useState('http://localhost:11434/v1');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('llama3.2');
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiTimeoutMs, setAiTimeoutMs] = useState(15000);
  const [showApiKeyPlain, setShowApiKeyPlain] = useState(false);

  // Branding States
  const {
    brandName: activeBrandName,
    brandLogoUrl: activeBrandLogoUrl,
    isCustom: activeIsCustom,
    refreshBranding,
    updateLocalBranding,
  } = useBranding();
  const [inputBrandName, setInputBrandName] = useState(activeBrandName || '知序');
  const [selectedLogoFile, setSelectedLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(activeBrandLogoUrl);
  const [savingBrandName, setSavingBrandName] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [resettingLogo, setResettingLogo] = useState(false);

  useEffect(() => {
    if (activeTab === 'branding') {
      setInputBrandName(activeBrandName || '知序');
      setLogoPreviewUrl(activeBrandLogoUrl);
    }
  }, [activeTab, activeBrandName, activeBrandLogoUrl]);

  const handleSaveBrandName = async (nameOverride?: string | null) => {
    try {
      setSavingBrandName(true);
      const name = nameOverride !== undefined ? nameOverride : inputBrandName;
      const res = await api.branding.update({ brandName: name });
      updateLocalBranding({ brandName: res.brandName, isCustom: res.isCustom });
      setInputBrandName(res.brandName);
      await refreshBranding();
      success('品牌显示名称已更新并即时生效');
    } catch (err: any) {
      toastError(`更新品牌名称失败: ${err.message}`);
    } finally {
      setSavingBrandName(false);
    }
  };

  const handleResetBrandNameToDefault = () => {
    handleSaveBrandName(null);
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toastError('Logo 文件大小不能超过 2MB');
      return;
    }

    setSelectedLogoFile(file);
    const objectUrl = URL.createObjectURL(file);
    setLogoPreviewUrl(objectUrl);
  };

  const handleUploadLogo = async () => {
    if (!selectedLogoFile) {
      toastError('请先选择要上传的 Logo 图片文件');
      return;
    }
    try {
      setUploadingLogo(true);
      const res = await api.branding.uploadLogo(selectedLogoFile);
      updateLocalBranding({ brandLogoUrl: res.brandLogoUrl, isCustom: true });
      setSelectedLogoFile(null);
      setLogoPreviewUrl(res.brandLogoUrl);
      await refreshBranding();
      success('企业 Logo 已成功上传并即时生效');
    } catch (err: any) {
      toastError(`上传 Logo 失败: ${err.message}`);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleResetLogo = async () => {
    if (!window.confirm('确定要恢复系统默认的知序册页 Logo 吗？')) return;
    try {
      setResettingLogo(true);
      const res = await api.branding.deleteLogo();
      updateLocalBranding({ brandLogoUrl: null, isCustom: res.isCustom });
      setSelectedLogoFile(null);
      setLogoPreviewUrl(null);
      await refreshBranding();
      success('已恢复为默认知序 Logo');
    } catch (err: any) {
      toastError(`重置 Logo 失败: ${err.message}`);
    } finally {
      setResettingLogo(false);
    }
  };

  const handleSaveAiConfig = async () => {
    try {
      setSavingAiConfig(true);
      const res = await api.aiConfig.update({
        providerType: aiProviderType,
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        enabled: aiEnabled,
        timeoutMs: Number(aiTimeoutMs) || 15000,
        apiKey: aiApiKey.trim() || undefined,
      });
      setAiConfig(res);
      setAiApiKey(res.apiKeyMasked || '');
      success('AI 模型提供商配置已保存并即时生效');
    } catch (err: any) {
      toastError(`保存模型配置失败: ${err.message}`);
    } finally {
      setSavingAiConfig(false);
    }
  };

  const handleTestAiConnection = async () => {
    try {
      setTestingAiConnection(true);
      setAiTestResult(null);
      const res = await api.aiConfig.test({
        providerType: aiProviderType,
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        timeoutMs: Number(aiTimeoutMs) || 10000,
        apiKey: aiApiKey.trim() || undefined,
      });
      setAiTestResult(res);
      if (res.success) {
        success(res.message || '模型连接测试成功');
      } else {
        toastError(res.error || '模型连接测试失败');
      }
    } catch (err: any) {
      setAiTestResult({ success: false, error: err.message });
      toastError(`测试连接异常: ${err.message}`);
    } finally {
      setTestingAiConnection(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadTabData(activeTab);
    }
  }, [isOpen, activeTab]);

  const loadTabData = async (tab: TabType) => {
    setLoading(true);
    try {
      if (tab === 'members' || tab === 'roles') {
        const [membersData, rolesData, catalogData] = await Promise.all([
          api.admin.listMembers(),
          api.roles.list().catch(() => []),
          api.roles.getPermissions().catch(() => null),
        ]);
        setMembers(membersData || []);
        const loadedRoles: RoleItem[] = rolesData || [];
        setRoles(loadedRoles);
        if (catalogData) {
          setPermissionCatalog(catalogData);
        }
        if (loadedRoles.length > 0) {
          if (!selectedRoleId || !loadedRoles.some((r) => r.id === selectedRoleId)) {
            setSelectedRoleId(loadedRoles[0].id);
            setEditingRolePermissions(loadedRoles[0].permissions || []);
          } else {
            const current = loadedRoles.find((r) => r.id === selectedRoleId);
            if (current) {
              setEditingRolePermissions(current.permissions || []);
            }
          }
          if (!inviteRoleId) {
            const memberRole = loadedRoles.find((r) => r.name === '标准成员') || loadedRoles[0];
            setInviteRoleId(memberRole.id);
          }
        }
      } else if (tab === 'workspaces') {

        const data = await api.admin.listWorkspaces();
        setWorkspaces(data || []);
      } else if (tab === 'downloads') {
        const [resList, logsList] = await Promise.all([
          api.admin.listDownloadResources(),
          api.admin.listDownloadLogs({
            limit: 100,
            q: downloadLogsQuery || undefined,
            status: downloadLogsStatus !== 'all' ? downloadLogsStatus : undefined,
            startDate: downloadLogsStartDate || undefined,
            endDate: downloadLogsEndDate || undefined,
          }),
        ]);
        setDownloadResources(resList || []);
        setDownloadLogs(logsList.items || []);
      } else if (tab === 'system') {
        const data = await api.admin.listSystemLogs({
          limit: 100,
          q: systemLogsQuery || undefined,
          action: systemLogsAction !== 'all' ? systemLogsAction : undefined,
          startDate: systemLogsStartDate || undefined,
          endDate: systemLogsEndDate || undefined,
        });
        setSystemLogs(data.items || []);
      } else if (tab === 'audit') {
        const data = await api.admin.listAuditLogs(50, 0);
        setAuditLogs(data.items || []);
      } else if (tab === 'storage') {
        const [usage, gov] = await Promise.all([
          api.admin.getStorageUsage(),
          api.admin.getGovernanceSettings().catch(() => ({ trashRetentionDays: 30 })),
        ]);
        setStorageData(usage);
        if (gov?.trashRetentionDays) {
          setRetentionDays(gov.trashRetentionDays);
        }
      } else if (tab === 'branding') {
        const data = await api.branding.get();
        if (data) {
          setInputBrandName(data.brandName || '知序');
          setLogoPreviewUrl(data.brandLogoUrl);
          updateLocalBranding(data);
        }
      } else if (tab === 'ai') {
        const data = await api.aiConfig.get();
        if (data) {
          setAiConfig(data);
          setAiProviderType(data.providerType);
          setAiBaseUrl(data.baseUrl);
          setAiModel(data.model);
          setAiEnabled(data.enabled);
          setAiTimeoutMs(data.timeoutMs || 15000);
          setAiApiKey(data.apiKeyMasked || '');
          setAiTestResult(null);
        }
      }
    } catch (err: any) {
      if (err.message?.includes('403') || err.message?.includes('denied')) {
        toastError('访问被拒绝：需要组织管理员权限 (403 Forbidden)');
      } else {
        toastError('加载失败: ' + err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMemberStatus = async (member: any) => {
    if (member.id === user?.id) {
      info('不可停用您自己的管理员账号');
      return;
    }
    const nextStatus = member.status === 'active' ? 'disabled' : 'active';
    const confirmMsg =
      nextStatus === 'disabled'
        ? `确认禁用成员「${member.displayName || member.email}」？禁用后该用户将被立即踢出并禁止登录！`
        : `确认恢复启用成员「${member.displayName || member.email}」？`;

    if (!confirm(confirmMsg)) return;

    try {
      await api.admin.updateMemberStatus(member.id, nextStatus);
      success(nextStatus === 'disabled' ? '账号已成功禁用' : '账号已恢复启用');
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, status: nextStatus } : m))
      );
    } catch (err: any) {
      toastError(err.message || '修改状态失败');
    }
  };

  const handleSelectRole = (role: RoleItem) => {
    setSelectedRoleId(role.id);
    setEditingRolePermissions(role.permissions || []);
  };

  const handleTogglePermission = (permKey: string) => {
    setEditingRolePermissions((prev) =>
      prev.includes(permKey) ? prev.filter((k) => k !== permKey) : [...prev, permKey]
    );
  };

  const handleSaveRolePermissions = async () => {
    if (!selectedRoleId) return;
    setSavingPermissions(true);
    try {
      const updated = await api.roles.updatePermissions(selectedRoleId, editingRolePermissions);
      setRoles((prev) => prev.map((r) => (r.id === selectedRoleId ? updated : r)));
      success(`已成功更新角色「${updated.name}」的细粒度权限配置`);
    } catch (err: any) {
      toastError(err.message || '更新角色权限失败');
    } finally {
      setSavingPermissions(false);
    }
  };

  const handleCreateRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) {
      toastError('请输入角色名称');
      return;
    }
    setCreatingRole(true);
    try {
      const created = await api.roles.create({
        name: newRoleName.trim(),
        description: newRoleDescription.trim() || undefined,
        copyFromRoleId: newRoleCopyFromId || undefined,
      });
      success(`成功创建角色「${created.name}」！`);
      setRoles((prev) => [...prev, created]);
      setSelectedRoleId(created.id);
      setEditingRolePermissions(created.permissions || []);
      setShowCreateRoleModal(false);
      setNewRoleName('');
      setNewRoleDescription('');
      setNewRoleCopyFromId('');
    } catch (err: any) {
      toastError(err.message || '创建角色失败');
    } finally {
      setCreatingRole(false);
    }
  };

  const handleDeleteRole = async (role: RoleItem) => {
    if (role.isSystem) {
      toastError('系统预置角色不可删除');
      return;
    }
    if (role.memberCount > 0) {
      toastError(`该角色下仍有 ${role.memberCount} 名成员，请先在成员列表中改派后再删除`);
      return;
    }
    if (!confirm(`确认删除自定义角色「${role.name}」？此操作不可逆。`)) return;
    setDeletingRole(true);
    try {
      await api.roles.delete(role.id);
      success(`已成功删除角色「${role.name}」`);
      const nextRoles = roles.filter((r) => r.id !== role.id);
      setRoles(nextRoles);
      if (selectedRoleId === role.id && nextRoles.length > 0) {
        setSelectedRoleId(nextRoles[0].id);
        setEditingRolePermissions(nextRoles[0].permissions || []);
      }
    } catch (err: any) {
      toastError(err.message || '删除角色失败');
    } finally {
      setDeletingRole(false);
    }
  };

  const handleSelectMemberRole = async (member: any, newRoleId: string) => {
    if (!newRoleId || newRoleId === member.roleId) return;
    const targetRole = roles.find((r) => r.id === newRoleId);
    try {
      const updated = await api.admin.updateMemberRole(member.id, { roleId: newRoleId });
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? {
                ...m,
                roleId: newRoleId,
                roleName: targetRole?.name || updated.roleName,
                roleIsSystem: targetRole?.isSystem,
                orgRole: updated.role,
              }
            : m
        )
      );
      // Reload roles to refresh member counts
      const updatedRoles = await api.roles.list();
      setRoles(updatedRoles);
      success(`已将「${member.displayName}」的角色调整为「${targetRole?.name || updated.roleName}」`);
    } catch (err: any) {
      toastError(err.message || '调整成员角色失败');
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await api.admin.inviteMember({
        email: inviteEmail.trim(),
        roleId: inviteRoleId || undefined,
        displayName: inviteDisplayName.trim() || undefined,
      });
      success(`成功邀请成员「${res.email}」！初始登录密码：${res.defaultPassword}`);
      setShowInviteModal(false);
      setInviteEmail('');
      setInviteDisplayName('');
      loadTabData('members');
    } catch (err: any) {
      toastError(err.message || '邀请成员失败');
    } finally {
      setInviting(false);
    }
  };


  const handleRemoveMember = async (member: any) => {
    if (member.id === user?.id) {
      info('不可移除您自己的账号');
      return;
    }
    if (!confirm(`确认将成员「${member.displayName || member.email}」移出当前组织？`)) return;
    try {
      await api.admin.removeMember(member.id);
      success(`已将「${member.displayName || member.email}」移出组织`);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
    } catch (err: any) {
      toastError(err.message || '移除成员失败');
    }
  };

  // Download Policy Actions
  const handleToggleDownloadPermission = async (resItem: any) => {
    const nextAllow = !resItem.allowDownload;
    try {
      await api.admin.updateDownloadPolicy(resItem.resourceType, resItem.id, {
        allowDownload: nextAllow,
      });
      setDownloadResources((prev) =>
        prev.map((r) => (r.id === resItem.id ? { ...r, allowDownload: nextAllow } : r))
      );
      success(nextAllow ? `已允许「${resItem.resourceName}」下载` : `已关闭「${resItem.resourceName}」下载权限`);
    } catch (err: any) {
      toastError(err.message || '更新下载权限失败');
    }
  };

  const handleSetMaxDownloads = async (resItem: any) => {
    const currentVal = resItem.maxDownloads === null ? '' : String(resItem.maxDownloads);
    const input = prompt(
      `设置「${resItem.resourceName}」的最大允许下载次数\n(输入正整数，输入 0 或留空表示无限制):`,
      currentVal
    );
    if (input === null) return;
    const trimmed = input.trim();
    const parsed = trimmed === '' || trimmed === '0' ? null : parseInt(trimmed, 10);
    if (parsed !== null && (isNaN(parsed) || parsed < 0)) {
      toastError('请输入合法的下载次数数字');
      return;
    }

    try {
      await api.admin.updateDownloadPolicy(resItem.resourceType, resItem.id, {
        maxDownloads: parsed,
      });
      setDownloadResources((prev) =>
        prev.map((r) => (r.id === resItem.id ? { ...r, maxDownloads: parsed } : r))
      );
      success(parsed === null ? '已解除下载次数限制' : `已将下载上限设定为 ${parsed} 次`);
    } catch (err: any) {
      toastError(err.message || '更新下载次数限制失败');
    }
  };

  const handleResetDownloadCount = async (resItem: any) => {
    if (!confirm(`确认将「${resItem.resourceName}」当前已记录的 ${resItem.downloadCount} 次下载计数重置为 0？`)) {
      return;
    }

    try {
      await api.admin.updateDownloadPolicy(resItem.resourceType, resItem.id, {
        resetCount: true,
      });
      setDownloadResources((prev) =>
        prev.map((r) => (r.id === resItem.id ? { ...r, downloadCount: 0 } : r))
      );
      success('已下载计数已重置为 0');
    } catch (err: any) {
      toastError(err.message || '重置计数失败');
    }
  };

  const handleSaveRetention = async () => {
    if (retentionDays < 1 || retentionDays > 3650) {
      toastError('保留天数必须介于 1 到 3650 天之间');
      return;
    }
    setSavingRetention(true);
    try {
      const res = await api.admin.updateGovernanceSettings({ trashRetentionDays: retentionDays });
      success(`已成功更新回收站保留策略为 ${res.trashRetentionDays} 天`);
    } catch (err: any) {
      toastError(err.message || '更新保留策略失败');
    } finally {
      setSavingRetention(false);
    }
  };

  const handlePurgeTrash = async () => {
    if (!confirm(`确定立即按当前保留策略（${retentionDays} 天）清理过期回收站笔记及孤立附件？此操作不可逆！`)) {
      return;
    }
    setPurgingTrash(true);
    try {
      const res = await api.admin.purgeExpiredTrash(retentionDays);
      setPurgeResult(res);
      success(`过期回收站清理完成：成功物理永久擦除 ${res.purgedCount} 篇过期笔记及关联孤立附件`);
      const usage = await api.admin.getStorageUsage();
      setStorageData(usage);
    } catch (err: any) {
      toastError(err.message || '清理过期回收站失败');
    } finally {
      setPurgingTrash(false);
    }
  };

  const handleFilterDownloadLogs = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const logsList = await api.admin.listDownloadLogs({
        limit: 100,
        q: downloadLogsQuery || undefined,
        status: downloadLogsStatus !== 'all' ? downloadLogsStatus : undefined,
        startDate: downloadLogsStartDate || undefined,
        endDate: downloadLogsEndDate || undefined,
      });
      setDownloadLogs(logsList.items || []);
    } catch (err: any) {
      toastError('筛选下载日志失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetDownloadLogsFilter = async () => {
    setDownloadLogsQuery('');
    setDownloadLogsStatus('all');
    setDownloadLogsStartDate('');
    setDownloadLogsEndDate('');
    setLoading(true);
    try {
      const logsList = await api.admin.listDownloadLogs({ limit: 100 });
      setDownloadLogs(logsList.items || []);
    } catch (err: any) {
      toastError('重置日志筛选失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleFilterSystemLogs = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const data = await api.admin.listSystemLogs({
        limit: 100,
        q: systemLogsQuery || undefined,
        action: systemLogsAction !== 'all' ? systemLogsAction : undefined,
        startDate: systemLogsStartDate || undefined,
        endDate: systemLogsEndDate || undefined,
      });
      setSystemLogs(data.items || []);
    } catch (err: any) {
      toastError('筛选系统日志失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetSystemLogsFilter = async () => {
    setSystemLogsQuery('');
    setSystemLogsAction('all');
    setSystemLogsStartDate('');
    setSystemLogsEndDate('');
    setLoading(true);
    try {
      const data = await api.admin.listSystemLogs({ limit: 100 });
      setSystemLogs(data.items || []);
    } catch (err: any) {
      toastError('重置系统日志失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const getTabBreadcrumb = (tab: TabType): { group: string; name: string } => {
    switch (tab) {
      case 'members':
        return { group: '组织', name: '成员治理' };
      case 'roles':
        return { group: '组织', name: '角色与细粒度权限' };
      case 'ai':
        return { group: '智能', name: '模型与 AI 提供商' };
      case 'audit':
        return { group: '智能', name: 'AI 合规审计' };
      case 'downloads':
        return { group: '安全与治理', name: '下载管控' };
      case 'system':
        return { group: '安全与治理', name: '系统操作审计' };
      case 'storage':
        return { group: '安全与治理', name: '存储配额监控' };
      case 'workspaces':
        return { group: '工作区与品牌', name: '工作区拓扑' };
      case 'branding':
        return { group: '工作区与品牌', name: '品牌与白标设置' };
      default:
        return { group: '管理', name: '控制台' };
    }
  };

  if (!isOpen) return null;

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-modal w-full max-w-sm p-6 flex flex-col items-center text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs">
            <Monitor className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              请在桌面端访问管理控制台
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              企业组织管理控制台包含组织成员治理、自定义角色权限矩阵、安全审计日志与下载管控等高密度运维操作。为确保操作准确性与安全审计完整性，请使用桌面端浏览器（宽度 ≥ 768px）登录并访问。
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs animate-in fade-in duration-100">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl w-[92vw] max-w-5xl xl:max-w-6xl h-[85vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-100 dark:bg-brand-950/80 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                  企业组织管理控制台
                </h2>
                <span className="text-zinc-300 dark:text-zinc-700">/</span>
                <span className="text-xs font-semibold text-brand-600 dark:text-brand-400">
                  {getTabBreadcrumb(activeTab).group} · {getTabBreadcrumb(activeTab).name}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 hidden sm:block">
                组织成员治理、自定义角色权限、AI 模型中继、下载管控与安全审计日志
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => loadTabData(activeTab)}
              disabled={loading}
              className="p-1.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
              title="刷新当前数据"
            >
              <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin text-brand-600')} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
              title="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body: Left Sidebar + Right Content Area */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Sidebar Menu */}
          <aside className="w-52 shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-3 flex flex-col justify-between overflow-y-auto">
            <nav className="space-y-4">
              {/* Group 1: 组织 */}
              <div>
                <div className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider px-2.5 py-1">
                  组织
                </div>
                <div className="mt-1 space-y-0.5">
                  <button
                    onClick={() => handleSelectTab('members')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'members'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>成员</span>
                    {members.length > 0 && (
                      <span className="ml-auto text-[10px] text-zinc-400 dark:text-zinc-500">
                        {members.length}
                      </span>
                    )}
                  </button>

                  <button
                    onClick={() => handleSelectTab('roles')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'roles'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span>角色与权限</span>
                    {roles.length > 0 && (
                      <span className="ml-auto text-[10px] text-zinc-400 dark:text-zinc-500">
                        {roles.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Group 2: 智能 */}
              <div>
                <div className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider px-2.5 py-1">
                  智能
                </div>
                <div className="mt-1 space-y-0.5">
                  <button
                    onClick={() => handleSelectTab('ai')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'ai'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>模型与 AI</span>
                    {aiEnabled && (
                      <span className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    )}
                  </button>

                  <button
                    onClick={() => handleSelectTab('audit')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'audit'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>AI 合规审计</span>
                  </button>
                </div>
              </div>

              {/* Group 3: 安全与治理 */}
              <div>
                <div className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider px-2.5 py-1">
                  安全与治理
                </div>
                <div className="mt-1 space-y-0.5">
                  <button
                    onClick={() => handleSelectTab('downloads')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'downloads'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>下载管控</span>
                  </button>

                  <button
                    onClick={() => handleSelectTab('system')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'system'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>系统操作审计</span>
                  </button>

                  <button
                    onClick={() => handleSelectTab('storage')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'storage'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <HardDrive className="w-3.5 h-3.5 shrink-0" />
                    <span>存储配额</span>
                  </button>
                </div>
              </div>

              {/* Group 4: 工作区与品牌 */}
              <div>
                <div className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider px-2.5 py-1">
                  工作区与品牌
                </div>
                <div className="mt-1 space-y-0.5">
                  <button
                    onClick={() => handleSelectTab('workspaces')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'workspaces'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Building className="w-3.5 h-3.5 shrink-0" />
                    <span>工作区</span>
                  </button>

                  <button
                    onClick={() => handleSelectTab('branding')}
                    className={cn(
                      'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left',
                      activeTab === 'branding'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-semibold shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    )}
                  >
                    <Palette className="w-3.5 h-3.5 shrink-0" />
                    <span>品牌与白标</span>
                  </button>
                </div>
              </div>
            </nav>

            <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800 text-[10px] text-zinc-400 dark:text-zinc-500 text-center">
              知序企业治理体系
            </div>
          </aside>

          {/* Right Content Area */}
          <main className="flex-1 overflow-y-auto p-6 bg-white dark:bg-zinc-900">
            {loading && (
              <div className="py-16 text-center text-xs text-zinc-400 flex flex-col items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-brand-600" />
                <span>正在获取最新管理数据...</span>
              </div>
            )}

            {/* Tab: Roles Governance */}
            {!loading && activeTab === 'roles' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                      角色与细粒度权限治理
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      共 {roles.length} 个角色。配置组织级治理角色与权限矩阵，系统预置角色保护不可删除。
                    </p>
                  </div>
                  <button
                    onClick={() => setShowCreateRoleModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium shadow-xs transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>新建角色</span>
                  </button>
                </div>

                {/* Scope Distinction Notice Banner */}
                <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200/80 dark:bg-blue-950/30 dark:border-blue-800/50 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                  <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong>权限治理提示：</strong>组织角色控制后台治理能力（如成员管理、角色配置、系统白标、审计合规等）；笔记内协作（所有者 / 可编辑 / 可查看）由各笔记独立控制，二者完全解耦隔离。
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-5 min-h-[460px]">
                  {/* Left Column: Roles List (4 cols) */}
                  <div className="col-span-12 lg:col-span-4 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900 overflow-hidden flex flex-col shadow-xs">
                    <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-800/40 flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      <span>组织角色目录</span>
                      <span className="text-[11px] text-zinc-400 font-normal">{roles.length} 个角色</span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/60 overflow-y-auto flex-1 max-h-[520px]">
                      {roles.map((r) => {
                        const isSelected = r.id === selectedRoleId;
                        return (
                          <div
                            key={r.id}
                            onClick={() => handleSelectRole(r)}
                            className={cn(
                              'p-3 cursor-pointer transition-all text-xs flex flex-col gap-1',
                              isSelected
                                ? 'bg-brand-50/80 dark:bg-brand-950/40 border-l-4 border-brand-600 dark:border-brand-400'
                                : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                {r.name}
                              </span>
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded text-[10px] font-medium',
                                  r.isSystem
                                    ? 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                                    : 'bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300'
                                )}
                              >
                                {r.isSystem ? '系统预置' : '自定义'}
                              </span>
                            </div>
                            {r.description && (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                                {r.description}
                              </p>
                            )}
                            <div className="flex items-center justify-between mt-1 text-[11px] text-zinc-400 font-mono">
                              <span>{r.memberCount} 位成员绑定</span>
                              <span>{(r.permissions || []).length} 项细粒度权限</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Column: Permissions Matrix Editor (8 cols) */}
                  <div className="col-span-12 lg:col-span-8 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900 p-5 flex flex-col space-y-4 shadow-xs">
                    {selectedRole ? (
                      <>
                        <div className="flex items-start justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                                {selectedRole.name}
                              </h4>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded text-[10px] font-medium',
                                  selectedRole.isSystem
                                    ? 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                                    : 'bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300'
                                )}
                              >
                                {selectedRole.isSystem ? '系统预置角色（不可删除）' : '企业自定义角色'}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                              {selectedRole.description || '暂无详细描述'}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {!selectedRole.isSystem && (
                              <button
                                onClick={() => handleDeleteRole(selectedRole)}
                                disabled={deletingRole || selectedRole.memberCount > 0}
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 text-xs font-medium transition-colors flex items-center gap-1"
                                title={
                                  selectedRole.memberCount > 0
                                    ? `该角色下仍有 ${selectedRole.memberCount} 名成员绑定，请先改派成员角色后再删除`
                                    : '删除此自定义角色'
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>删除角色</span>
                              </button>
                            )}
                            <button
                              onClick={handleSaveRolePermissions}
                              disabled={savingPermissions || !isPermissionsDirty}
                              className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white text-xs font-medium shadow-xs transition-colors flex items-center gap-1.5"
                            >
                              {savingPermissions ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>{isPermissionsDirty ? '保存权限配置*' : '权限已保存'}</span>
                            </button>
                          </div>
                        </div>

                        {/* Safety Boundary Tip */}
                        <div className="text-[11px] text-zinc-400 bg-zinc-50 dark:bg-zinc-800/30 p-2 rounded-lg border border-zinc-100 dark:border-zinc-800">
                          安全机制：至少保留一个角色拥有「角色与权限治理 (roles.manage)」且至少有一名活跃成员绑定，避免管理闭锁。
                        </div>

                        {/* Grouped Permission Items */}
                        <div className="space-y-4 overflow-y-auto max-h-[460px] pr-1">
                          {(permissionCatalog?.groups || []).map((group) => (
                            <div
                              key={group.id}
                              className="border border-zinc-100 dark:border-zinc-800 rounded-lg p-3 bg-zinc-50/40 dark:bg-zinc-950/30 space-y-2.5"
                            >
                              <div>
                                <h5 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                                  <Shield className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                                  {group.name}
                                </h5>
                                <p className="text-[11px] text-zinc-400 mt-0.5">{group.description}</p>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {group.permissions.map((perm) => {
                                  const isChecked = editingRolePermissions.includes(perm.key);
                                  return (
                                    <label
                                      key={perm.key}
                                      className={cn(
                                        'flex items-start gap-2.5 p-2 rounded-lg border transition-colors cursor-pointer text-xs',
                                        isChecked
                                          ? 'border-brand-200 bg-brand-50/50 dark:border-brand-900/60 dark:bg-brand-950/30'
                                          : 'border-zinc-200/70 bg-white dark:border-zinc-800 dark:bg-zinc-900 hover:bg-zinc-50/60'
                                      )}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleTogglePermission(perm.key)}
                                        className="mt-0.5 rounded border-zinc-300 text-brand-600 focus:ring-brand-500 w-3.5 h-3.5 cursor-pointer"
                                      />
                                      <div className="flex-1">
                                        <div className="flex items-center justify-between">
                                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                            {perm.name}
                                          </span>
                                          <span className="text-[10px] font-mono text-zinc-400">
                                            {perm.key}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                                          {perm.description}
                                        </p>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="py-20 text-center text-xs text-zinc-400">
                        请在左侧选择要查看或配置权限的角色
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Organization Members */}
            {!loading && activeTab === 'members' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <Users className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                      组织成员治理
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      当前组织成员总数：<strong>{members.length}</strong> 位。管理成员角色绑定与登录账号状态。
                    </p>
                  </div>
                  <button
                    onClick={() => setShowInviteModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium shadow-xs transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>邀请新成员</span>
                  </button>
                </div>

                {/* Scope Distinction Notice Banner */}
                <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200/80 dark:bg-blue-950/30 dark:border-blue-800/50 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                  <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong>权限治理提示：</strong>组织角色控制后台治理能力（如成员管理、角色配置、系统白标、审计合规等）；笔记内协作（所有者 / 可编辑 / 可查看）由各笔记独立控制，二者完全解耦隔离。
                  </div>
                </div>

                <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 shadow-xs">
                  <table className="w-full text-left text-xs">
                      <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-800">
                        <tr>
                          <th className="px-4 py-3">成员名称与邮箱</th>
                          <th className="px-4 py-3">当前组织角色</th>
                          <th className="px-4 py-3">绑定角色</th>
                          <th className="px-4 py-3">账号状态</th>
                          <th className="px-4 py-3">加入时间</th>
                          <th className="px-4 py-3 text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-zinc-700 dark:text-zinc-300">
                        {members.map((m) => {
                          const isMe = m.id === user?.id;
                          const isActive = m.status === 'active';
                          const isOwner = m.orgRole === 'owner';
                          return (
                            <tr key={m.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                              <td className="px-4 py-3">
                                <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                  {m.displayName}
                                  {isMe && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300 font-normal">
                                      我
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-zinc-400">{m.email}</div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={cn(
                                      'px-2 py-0.5 rounded text-[10px] font-semibold tracking-wider',
                                      isOwner
                                        ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/80 dark:text-purple-300'
                                        : m.roleIsSystem
                                        ? 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                                        : 'bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300'
                                    )}
                                  >
                                    {isOwner
                                      ? '所有者 (Owner)'
                                      : `${m.roleName || '标准成员'} (${m.roleIsSystem ? '系统' : '自定义'})`}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                {isOwner ? (
                                  <span className="text-[11px] text-zinc-400">不可更改</span>
                                ) : isMe ? (
                                  <span className="text-[11px] text-zinc-400">自身账号</span>
                                ) : (
                                  <select
                                    value={m.roleId || ''}
                                    onChange={(e) => handleSelectMemberRole(m, e.target.value)}
                                    className="px-2 py-1 text-[11px] rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-brand-500"
                                  >
                                    {roles.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.name} ({r.isSystem ? '系统' : '自定义'})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium',
                                    isActive
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                  )}
                                >
                                  {isActive ? (
                                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <XCircle className="w-3 h-3 text-red-500" />
                                  )}
                                  <span>{isActive ? '正常活跃' : '已封禁禁用'}</span>
                                </span>
                              </td>
                              <td className="px-4 py-3 text-zinc-400 font-mono text-[11px]">
                                {formatDate(m.joinedAt)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  {!isMe && (
                                    <>
                                      <button
                                        onClick={() => handleToggleMemberStatus(m)}
                                        className={cn(
                                          'px-2.5 py-1 rounded text-[11px] font-medium',
                                          isActive
                                            ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400 hover:bg-red-100'
                                            : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 hover:bg-emerald-100'
                                        )}
                                      >
                                        {isActive ? '禁用账号' : '恢复启用'}
                                      </button>
                                      {!isOwner && (
                                        <button
                                          onClick={() => handleRemoveMember(m)}
                                          className="p-1 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                                          title="移出组织"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
              </div>
            )}

          {/* Tab AI: Models & LLM Provider Configuration */}
          {!loading && activeTab === 'ai' && (
            <div className="space-y-5 max-w-3xl">
              {/* Header Description */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800 gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                    企业大模型提供商配置
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    配置当前组织统一生效的 LLM 模型服务。支持本地私有化部署、标准 OpenAI 兼容服务及微软 Azure OpenAI。
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={cn(
                      'text-[11px] px-2.5 py-1 rounded-full font-medium flex items-center gap-1.5',
                      aiEnabled
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                    )}
                  >
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full',
                        aiEnabled ? 'bg-emerald-500' : 'bg-zinc-400'
                      )}
                    />
                    {aiEnabled ? '企业自定义模型生效中' : '未开启（使用服务器兜底）'}
                  </span>
                </div>
              </div>

              {/* Privacy & Safety Short Helper Callout */}
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-300">
                <Shield className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>安全与隐私声明：</strong>本地私有部署（Ollama/vLLM）零数据出网；云端 API Key 采用 AES-256-GCM 硬件级密文存储且网络响应严格脱敏，模型调用受合规审计保障。
                </div>
              </div>

              {/* Main Configuration Card - Single Column */}
              <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs space-y-4">
                {/* 1. Provider Type Segmented Control */}
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                    大模型提供商协议 (Provider Protocol)
                  </label>
                  <div className="inline-flex p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg border border-zinc-200/80 dark:border-zinc-700/60 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setAiProviderType('local');
                        if (aiBaseUrl.includes('api.openai.com')) {
                          setAiBaseUrl('http://localhost:11434/v1');
                        }
                      }}
                      className={cn(
                        'flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all flex-1 sm:flex-initial',
                        aiProviderType === 'local'
                          ? 'bg-white dark:bg-zinc-900 text-brand-600 dark:text-brand-400 shadow-xs font-semibold'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      )}
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      <span>本地私有化 (Local)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAiProviderType('openai_compatible');
                        if (aiBaseUrl.includes('localhost:11434')) {
                          setAiBaseUrl('https://api.openai.com/v1');
                        }
                      }}
                      className={cn(
                        'flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all flex-1 sm:flex-initial',
                        aiProviderType === 'openai_compatible'
                          ? 'bg-white dark:bg-zinc-900 text-brand-600 dark:text-brand-400 shadow-xs font-semibold'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      )}
                    >
                      <Server className="w-3.5 h-3.5" />
                      <span>OpenAI 兼容协议</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAiProviderType('azure_openai');
                      }}
                      className={cn(
                        'flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all flex-1 sm:flex-initial',
                        aiProviderType === 'azure_openai'
                          ? 'bg-white dark:bg-zinc-900 text-brand-600 dark:text-brand-400 shadow-xs font-semibold'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      )}
                    >
                      <Building className="w-3.5 h-3.5" />
                      <span>微软 Azure OpenAI</span>
                    </button>
                  </div>
                </div>

                {/* 2. Base URL */}
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    API 基础地址 (Base URL) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={
                      aiProviderType === 'local'
                        ? 'http://localhost:11434/v1'
                        : aiProviderType === 'azure_openai'
                        ? 'https://your-resource.openai.azure.com'
                        : 'https://api.openai.com/v1'
                    }
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-mono outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                  <p className="text-[11px] text-zinc-400 mt-1">
                    必须以 <code>http://</code> 或 <code>https://</code> 开头
                  </p>
                </div>

                {/* 3. Model Identifier */}
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    模型标识 (Model Identifier) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={aiProviderType === 'local' ? 'llama3.2' : 'gpt-4o-mini'}
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-mono outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                  <p className="text-[11px] text-zinc-400 mt-1">
                    输入部署在提供商处的模型名称或部署名 (Deployment Name)
                  </p>
                </div>

                {/* 4. API Key Field */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-zinc-400" />
                      API Key (访问凭证)
                    </label>
                    {aiConfig?.hasApiKey && (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                        ✓ 已受控加密存储 (AES-256-GCM)
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showApiKeyPlain ? 'text' : 'password'}
                      placeholder={
                        aiConfig?.hasApiKey
                          ? aiConfig.apiKeyMasked || '••••••••••••••••••••••••'
                          : '本地私有化通常无需 Key；云端提供商请输入 API Key (如 sk-...)'
                      }
                      value={aiApiKey}
                      onChange={(e) => setAiApiKey(e.target.value)}
                      className="w-full pl-3 pr-10 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-mono outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKeyPlain(!showApiKeyPlain)}
                      className="absolute right-2.5 top-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                      title={showApiKeyPlain ? '隐藏明文' : '显示明文'}
                    >
                      {showApiKeyPlain ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    如需保持已配置密钥不变，请留空或保持脱敏符号；输入新字符串将覆盖更新。
                  </p>
                </div>

                {/* 5. Timeout & Enabled Switch */}
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    单次推理超时阈值 (毫秒)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={120000}
                    step={1000}
                    value={aiTimeoutMs}
                    onChange={(e) => setAiTimeoutMs(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-mono outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                  <p className="text-[11px] text-zinc-400 mt-1">
                    建议设置在 10000 ~ 30000ms 之间，避免长耗时阻塞界面交互
                  </p>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-700/60 bg-zinc-50 dark:bg-zinc-800/40">
                  <div>
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
                      启用组织级模型配置
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      开启后当前组织所有笔记摘要、问答等均走此配置；关闭时回退为服务器环境变量兜底
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={aiEnabled}
                      onChange={(e) => setAiEnabled(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-zinc-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-600"></div>
                  </label>
                </div>

                {/* Test Result Feedback Box */}
                {aiTestResult && (
                  <div
                    className={cn(
                      'p-3.5 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 transition-all',
                      aiTestResult.success
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                    )}
                  >
                    {aiTestResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {aiTestResult.success ? '模型通信探测成功' : '模型通信探测失败'}
                      </div>
                      <div>{aiTestResult.success ? aiTestResult.message : aiTestResult.error}</div>
                    </div>
                  </div>
                )}

                {/* Bottom Actions */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-400">
                    {aiConfig?.updatedAt ? (
                      <span>最近更新于: {formatDate(aiConfig.updatedAt)}</span>
                    ) : (
                      <span>尚未保存过自定义组织模型</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={handleTestAiConnection}
                      disabled={testingAiConnection || !aiBaseUrl.trim() || !aiModel.trim()}
                      className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-medium transition-colors disabled:opacity-40 flex items-center gap-1.5"
                    >
                      {testingAiConnection ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                      )}
                      <span>{testingAiConnection ? '正在探测连通性...' : '测试模型连接'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveAiConfig}
                      disabled={savingAiConfig || !aiBaseUrl.trim() || !aiModel.trim()}
                      className="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium text-xs shadow-xs disabled:opacity-40 transition-colors flex items-center gap-1.5"
                    >
                      {savingAiConfig && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                      <span>{savingAiConfig ? '正在保存...' : '保存配置'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}


          {/* Tab 2: Workspaces */}
          {!loading && activeTab === 'workspaces' && (
            <div className="space-y-4">
              <div className="text-xs text-zinc-500">
                组织下共有 <strong>{workspaces.length}</strong> 个知识工作区拓扑
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                        <Building className="w-4 h-4 text-brand-600" />
                        <span>{ws.name}</span>
                      </h4>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                        {ws.isPrivate ? '私有空间' : '协作空间'}
                      </span>
                    </div>

                    <p className="text-xs text-zinc-500 line-clamp-2">
                      {ws.description || '暂无描述说明'}
                    </p>

                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400 font-mono">
                      <div>所有者：{ws.ownerName}</div>
                      <div className="flex gap-3">
                        <span>{ws.notebookCount} 笔记本</span>
                        <span>{ws.noteCount} 笔记</span>
                        <span>{ws.memberCount} 成员</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tab 3: Downloads Control & Logs */}
          {!loading && activeTab === 'downloads' && (
            <div className="space-y-4">
              {/* Subtab Bar */}
              <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setDownloadSubTab('policies')}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5',
                      downloadSubTab === 'policies'
                        ? 'bg-brand-600 text-white shadow-xs'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900'
                    )}
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    下载权限与限额控制 ({downloadResources.length})
                  </button>

                  <button
                    onClick={() => setDownloadSubTab('logs')}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5',
                      downloadSubTab === 'logs'
                        ? 'bg-brand-600 text-white shadow-xs'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900'
                    )}
                  >
                    <Download className="w-3.5 h-3.5" />
                    下载审计记录 ({downloadLogs.length})
                  </button>
                </div>

                <div className="text-[11px] text-zinc-400">
                  {downloadSubTab === 'policies'
                    ? '管理员可控制每篇笔记与附件的下载权限开关、最大下载次数并重置计数'
                    : '记录全组织用户每一次下载/导出动作与安全拦截结果'}
                </div>
              </div>

              {/* Subtab: Download Policies & Limits */}
              {downloadSubTab === 'policies' && (
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 shadow-xs">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-800">
                      <tr>
                        <th className="px-4 py-3">资源类型与名称</th>
                        <th className="px-4 py-3">关联笔记 / 创建者</th>
                        <th className="px-4 py-3">下载权限状态</th>
                        <th className="px-4 py-3">已下载 / 上限设置</th>
                        <th className="px-4 py-3 text-right">管控操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-zinc-700 dark:text-zinc-300">
                      {downloadResources.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-zinc-400 italic">
                            暂无可管控的笔记或附件资源
                          </td>
                        </tr>
                      ) : (
                        downloadResources.map((resItem) => {
                          const isNote = resItem.resourceType === 'note';
                          const isAllowed = resItem.allowDownload;
                          const hasLimit = resItem.maxDownloads !== null;
                          const isExceeded = hasLimit && resItem.downloadCount >= resItem.maxDownloads;

                          return (
                            <tr key={`${resItem.resourceType}-${resItem.id}`} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  {isNote ? (
                                    <FileText className="w-4 h-4 text-brand-600 shrink-0" />
                                  ) : (
                                    <Paperclip className="w-4 h-4 text-amber-500 shrink-0" />
                                  )}
                                  <div className="truncate max-w-xs">
                                    <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                      {resItem.resourceName}
                                    </div>
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-400 font-mono">
                                      {isNote ? '笔记导出 (MD/ZIP)' : '文件附件'}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3">
                                <div className="text-zinc-900 dark:text-zinc-100 truncate max-w-[180px]">
                                  {resItem.noteTitle}
                                </div>
                                <div className="text-[11px] text-zinc-400">
                                  {resItem.ownerName || resItem.ownerEmail}
                                </div>
                              </td>

                              <td className="px-4 py-3">
                                <button
                                  onClick={() => handleToggleDownloadPermission(resItem)}
                                  className={cn(
                                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors',
                                    isAllowed
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:opacity-80'
                                      : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200 dark:border-red-800 hover:opacity-80'
                                  )}
                                  title="点击切换是否允许普通成员下载"
                                >
                                  {isAllowed ? <Unlock className="w-3 h-3 text-emerald-600" /> : <Lock className="w-3 h-3 text-red-600" />}
                                  <span>{isAllowed ? '允许下载' : '已禁用下载'}</span>
                                </button>
                              </td>

                              <td className="px-4 py-3 font-mono">
                                <div className="flex items-center gap-2">
                                  <span className={cn('font-semibold', isExceeded && 'text-red-600')}>
                                    {resItem.downloadCount} 次
                                  </span>
                                  <span className="text-zinc-400">/</span>
                                  <span className="text-zinc-500">
                                    {hasLimit ? `${resItem.maxDownloads} 次上限` : '无限制'}
                                  </span>
                                  {isExceeded && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 font-sans">
                                      已达上限
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => handleSetMaxDownloads(resItem)}
                                    className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px]"
                                    title="设置允许最大下载次数"
                                  >
                                    设置限额
                                  </button>

                                  <button
                                    onClick={() => handleResetDownloadCount(resItem)}
                                    disabled={resItem.downloadCount === 0}
                                    className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-40 text-[11px] flex items-center gap-1"
                                    title="重置下载次数为0"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>清零</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Subtab: Download Logs */}
              {downloadSubTab === 'logs' && (
                <div className="space-y-3">
                  <form
                    onSubmit={handleFilterDownloadLogs}
                    className="flex flex-wrap items-center gap-2.5 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs"
                  >
                    <input
                      type="text"
                      placeholder="搜索用户、邮箱或资源名称..."
                      value={downloadLogsQuery}
                      onChange={(e) => setDownloadLogsQuery(e.target.value)}
                      className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-1 focus:ring-brand-500 w-48"
                    />

                    <select
                      value={downloadLogsStatus}
                      onChange={(e) => setDownloadLogsStatus(e.target.value)}
                      className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-1 focus:ring-brand-500"
                    >
                      <option value="all">全部结果状态</option>
                      <option value="success">下载成功</option>
                      <option value="permission_denied">权限已禁用</option>
                      <option value="quota_exceeded">已达限额拦截</option>
                    </select>

                    <div className="flex items-center gap-1.5 text-zinc-500">
                      <span>从:</span>
                      <input
                        type="date"
                        value={downloadLogsStartDate}
                        onChange={(e) => setDownloadLogsStartDate(e.target.value)}
                        className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 outline-none"
                      />
                      <span>至:</span>
                      <input
                        type="date"
                        value={downloadLogsEndDate}
                        onChange={(e) => setDownloadLogsEndDate(e.target.value)}
                        className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-md bg-brand-600 hover:bg-brand-700 text-white font-medium shadow-xs"
                    >
                      查询
                    </button>

                    <button
                      type="button"
                      onClick={handleResetDownloadLogsFilter}
                      className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                    >
                      重置
                    </button>
                  </form>

                  <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 shadow-xs">
                    <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-800">
                      <tr>
                        <th className="px-4 py-3">时间</th>
                        <th className="px-4 py-3">下载用户</th>
                        <th className="px-4 py-3">资源名称</th>
                        <th className="px-4 py-3">类型</th>
                        <th className="px-4 py-3">客户端 IP</th>
                        <th className="px-4 py-3">状态结果</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-zinc-700 dark:text-zinc-300">
                      {downloadLogs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-zinc-400 italic">
                            暂无下载审计日志
                          </td>
                        </tr>
                      ) : (
                        downloadLogs.map((log) => {
                          const isSuccess = log.status === 'success';
                          const isDenied = log.status === 'permission_denied';
                          return (
                            <tr key={log.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                              <td className="px-4 py-2.5 text-zinc-400 font-mono text-[11px]">
                                {formatDate(log.createdAt)}
                              </td>
                              <td className="px-4 py-2.5 font-medium">
                                <div>{log.userName || '未知用户'}</div>
                                <div className="text-[11px] text-zinc-400">{log.userEmail}</div>
                              </td>
                              <td className="px-4 py-2.5 truncate max-w-xs font-medium text-zinc-900 dark:text-zinc-100">
                                {log.resourceName}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[11px]">
                                <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                                  {log.resourceType}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 font-mono text-zinc-400 text-[11px]">
                                {log.ipAddress || '127.0.0.1'}
                              </td>
                              <td className="px-4 py-2.5">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold',
                                    isSuccess
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                      : isDenied
                                      ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
                                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                                  )}
                                >
                                  {isSuccess ? '下载成功' : isDenied ? '权限已禁用' : '已达限额拦截'}
                                </span>
                                {log.reason && (
                                  <div className="text-[10px] text-zinc-400 mt-0.5">{log.reason}</div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: System Audit Logs */}
        {!loading && activeTab === 'system' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>系统核心操作流水记录：<strong>{systemLogs.length}</strong> 条</span>
              <span className="text-[11px] text-zinc-400">
                留存登录验证、账号启用/禁用、权限升级、策略修改与安全拦截
              </span>
            </div>

            <form
              onSubmit={handleFilterSystemLogs}
              className="flex flex-wrap items-center gap-2.5 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs"
            >
              <input
                type="text"
                placeholder="搜索主体邮箱、姓名或动作..."
                value={systemLogsQuery}
                onChange={(e) => setSystemLogsQuery(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-1 focus:ring-brand-500 w-48"
              />

              <select
                value={systemLogsAction}
                onChange={(e) => setSystemLogsAction(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-1 focus:ring-brand-500"
              >
                <option value="all">全部操作类型 (All Actions)</option>
                <option value="USER_INVITED">USER_INVITED (邀请成员)</option>
                <option value="USER_REMOVED">USER_REMOVED (移除成员)</option>
                <option value="USER_STATUS_CHANGE">USER_STATUS_CHANGE (状态变更)</option>
                <option value="USER_ROLE_CHANGE">USER_ROLE_CHANGE (角色变更)</option>
                <option value="DOWNLOAD_POLICY_UPDATE">DOWNLOAD_POLICY_UPDATE (下载管控)</option>
                <option value="GOVERNANCE_SETTINGS_UPDATE">GOVERNANCE_SETTINGS_UPDATE (治理策略)</option>
                <option value="TRASH_RETENTION_PURGE">TRASH_RETENTION_PURGE (回收站清理)</option>
              </select>

              <div className="flex items-center gap-1.5 text-zinc-500">
                <span>从:</span>
                <input
                  type="date"
                  value={systemLogsStartDate}
                  onChange={(e) => setSystemLogsStartDate(e.target.value)}
                  className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 outline-none"
                />
                <span>至:</span>
                <input
                  type="date"
                  value={systemLogsEndDate}
                  onChange={(e) => setSystemLogsEndDate(e.target.value)}
                  className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 outline-none"
                />
              </div>

              <button
                type="submit"
                className="px-3 py-1.5 rounded-md bg-brand-600 hover:bg-brand-700 text-white font-medium shadow-xs"
              >
                筛选
              </button>

              <button
                type="button"
                onClick={handleResetSystemLogsFilter}
                className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
              >
                重置
              </button>
            </form>

            <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-800">
                    <tr>
                      <th className="px-4 py-3">事件时间</th>
                      <th className="px-4 py-3">操作主体</th>
                      <th className="px-4 py-3">操作类型 (Action)</th>
                      <th className="px-4 py-3">目标对象与详情</th>
                      <th className="px-4 py-3">客户端 IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-zinc-700 dark:text-zinc-300 font-mono">
                    {systemLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-zinc-400 font-sans italic">
                          暂无系统操作审计记录
                        </td>
                      </tr>
                    ) : (
                      systemLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                          <td className="px-4 py-2.5 text-zinc-400 text-[11px]">
                            {formatDate(log.createdAt)}
                          </td>
                          <td className="px-4 py-2.5 font-sans">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {log.userName || log.userEmail || '系统'}
                            </div>
                            <div className="text-[11px] text-zinc-400 font-mono">{log.userEmail}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-brand-600 dark:text-brand-400">
                              {log.action}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-sans max-w-sm">
                            <div className="text-[11px] text-zinc-700 dark:text-zinc-300">
                              {log.targetType && <span className="font-semibold mr-1">[{log.targetType}]</span>}
                              {log.details ? JSON.stringify(log.details) : '无额外参数'}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-zinc-400 text-[11px]">
                            {log.ipAddress || '127.0.0.1'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 5: AI Audit Logs */}
          {!loading && activeTab === 'audit' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>AI Gateway 审计日志：<strong>{auditLogs.length}</strong> 条调用流水</span>
                <span className="text-[11px] text-zinc-400">
                  企业级提示词脱敏与 Token 成本实时测算
                </span>
              </div>

              <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-800">
                    <tr>
                      <th className="px-4 py-3">时间</th>
                      <th className="px-4 py-3">操作人</th>
                      <th className="px-4 py-3">动作</th>
                      <th className="px-4 py-3">模型</th>
                      <th className="px-4 py-3">Tokens</th>
                      <th className="px-4 py-3">耗时</th>
                      <th className="px-4 py-3">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-zinc-700 dark:text-zinc-300">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-zinc-400 italic">
                          暂无 AI 调用记录
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                          <td className="px-4 py-2.5 text-zinc-400 font-mono text-[11px]">
                            {formatDate(log.createdAt)}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{log.userName}</div>
                            <div className="text-[10px] text-zinc-400 font-mono">{log.email}</div>
                          </td>
                          <td className="px-4 py-2.5 font-medium text-purple-600 dark:text-purple-400">
                            {log.action}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                            {log.provider} / {log.model}
                          </td>
                          <td className="px-4 py-2.5 font-mono">
                            <span className="font-semibold">{log.totalTokens}</span>{' '}
                            <span className="text-[10px] text-zinc-400">
                              ({log.promptTokens}+{log.completionTokens})
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-zinc-500">{log.latencyMs}ms</td>
                          <td className="px-4 py-2.5">
                            <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 font-medium border border-emerald-200 dark:border-emerald-800">
                              Passed (合规)
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 6: Storage */}
          {!loading && activeTab === 'storage' && storageData && (
            <div className="space-y-6">
              {/* Storage Quota Card */}
              <div className="p-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <span>💾</span> 企业存储总配额监控
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      已占用 {storageData.totalMegabytes} MB / 总额度 10,240 MB (10 GB)
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-black text-brand-600 dark:text-brand-400 font-mono">
                      {storageData.usagePercentage}%
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-3 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden mb-4">
                  <div
                    className="h-full bg-brand-600 dark:bg-brand-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(storageData.usagePercentage, 1)}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 text-center">
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-100 dark:border-zinc-800">
                    <div className="text-lg font-bold font-mono text-zinc-800 dark:text-zinc-100">
                      {storageData.totalNotes}
                    </div>
                    <div className="text-[11px] text-zinc-400">有效笔记数</div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-100 dark:border-zinc-800">
                    <div className="text-lg font-bold font-mono text-amber-600 dark:text-amber-400">
                      {storageData.trashedNotes ?? 0}
                    </div>
                    <div className="text-[11px] text-zinc-400">回收站笔记</div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-100 dark:border-zinc-800">
                    <div className="text-lg font-bold font-mono text-indigo-600 dark:text-indigo-400">
                      {storageData.totalVersions ?? 0}
                    </div>
                    <div className="text-[11px] text-zinc-400">历史版本数</div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-100 dark:border-zinc-800">
                    <div className="text-lg font-bold font-mono text-purple-600 dark:text-purple-400">
                      {storageData.totalComments ?? 0}
                    </div>
                    <div className="text-[11px] text-zinc-400">协同讨论数</div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-100 dark:border-zinc-800">
                    <div className="text-lg font-bold font-mono text-zinc-800 dark:text-zinc-100">
                      {storageData.totalAttachments}
                    </div>
                    <div className="text-[11px] text-zinc-400">附件总份数</div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-100 dark:border-zinc-800">
                    <div className="text-lg font-bold font-mono text-brand-600 dark:text-brand-400">
                      {storageData.totalMegabytes} MB
                    </div>
                    <div className="text-[11px] text-zinc-400">落盘总容量</div>
                  </div>
                </div>
              </div>

              {/* Trash Retention & Governance Card */}
              <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <Trash2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>回收站生命周期保留与物理清理治理</span>
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      设置企业内已移入回收站笔记的最大保留生命周期。超过保留期的笔记将被永久清除，且无引用的物理附件文件将被自动擦除以释放企业存储。
                    </p>
                  </div>
                </div>

                {purgeResult && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      回收站清理完成：成功物理永久擦除 <strong>{purgeResult.purgedCount}</strong> 篇过期笔记及关联孤立附件（依据保留策略: {purgeResult.retentionDays} 天）。
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">自动保留天数：</span>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(parseInt(e.target.value, 10) || 1)}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-center font-mono outline-none focus:ring-1 focus:ring-brand-500"
                    />
                    <span className="text-zinc-500">天</span>
                    <button
                      onClick={handleSaveRetention}
                      disabled={savingRetention}
                      className="ml-2 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
                    >
                      {savingRetention ? '正在保存...' : '保存策略'}
                    </button>
                  </div>

                  <button
                    onClick={handlePurgeTrash}
                    disabled={purgingTrash}
                    className="px-3.5 py-1.5 rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-800/80 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{purgingTrash ? '正在清理过期笔记...' : '立即清理过期回收站'}</span>
                  </button>
                </div>
              </div>

              {/* File Types Breakdown */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 shadow-xs">
                <div className="px-4 py-3 bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800 font-semibold text-xs text-zinc-700 dark:text-zinc-300">
                  附件类型分布明细
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="text-zinc-400 border-b border-zinc-100 dark:border-zinc-800">
                    <tr>
                      <th className="px-4 py-2.5">文件 MIME 类型</th>
                      <th className="px-4 py-2.5">文件数量</th>
                      <th className="px-4 py-2.5 text-right">总占用容量</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 font-mono text-zinc-600 dark:text-zinc-400">
                    {storageData.types?.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-6 text-center text-zinc-400 font-sans">
                          暂无附件文件
                        </td>
                      </tr>
                    ) : (
                      storageData.types?.map((t: any) => (
                        <tr key={t.mimeType}>
                          <td className="px-4 py-2 font-medium text-zinc-800 dark:text-zinc-200">
                            {t.mimeType}
                          </td>
                          <td className="px-4 py-2">{t.count} 份</td>
                          <td className="px-4 py-2 text-right">
                            {Math.round((Number(t.bytes) / 1024) * 100) / 100} KB
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'branding' && (
            <div className="space-y-6">
              {/* Header description */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800 gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    企业品牌与白标设置 (White-Label)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    自定义当前组织的企业产品名称与专属品牌 Logo。未配置时系统将自动回退展示出厂默认品牌「知序」。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] px-2.5 py-1 rounded-full font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                    {activeIsCustom ? '已启用企业自定义' : '使用出厂默认知序'}
                  </span>
                </div>
              </div>

              {/* Live Preview Cards (Dual Mode: Light & Dark) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    全站顶栏效果实时预览
                  </h4>
                  <span className="text-[11px] text-zinc-400">
                    浅色与深色模式即时联动渲染
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Light Theme Preview Card */}
                  <div className="p-4 rounded-xl border border-zinc-200 bg-white shadow-xs space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500 mb-1">
                      <span>浅色模式效果 (Light Theme)</span>
                      <span className="font-mono text-[10px] text-zinc-400">Canvas: #FFFFFF</span>
                    </div>

                    <div className="h-12 px-3.5 bg-zinc-50 border border-zinc-200/80 rounded-lg flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {logoPreviewUrl ? (
                          <img
                            src={logoPreviewUrl}
                            alt="Preview"
                            className="h-6 max-w-[120px] object-contain rounded"
                          />
                        ) : (
                          <ZhisuLogo variant="icon" size={24} />
                        )}
                        <span className="font-bold text-xs text-zinc-900 tracking-tight">
                          {inputBrandName.trim() || '知序'}
                        </span>
                        <span className="text-[9px] font-mono tracking-wider font-semibold uppercase px-1.5 py-0.2 rounded-full bg-zinc-200/80 text-zinc-600">
                          {inputBrandName.trim() && inputBrandName.trim() !== '知序' ? '企业版' : 'Pro'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="h-6 w-24 bg-zinc-200/60 rounded text-[10px] text-zinc-400 flex items-center px-2">
                          搜索...
                        </div>
                        <div className="w-5 h-5 rounded-full bg-zinc-300" />
                      </div>
                    </div>
                  </div>

                  {/* Dark Theme Preview Card */}
                  <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-950 shadow-xs space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400 mb-1">
                      <span>深色模式效果 (Dark Theme)</span>
                      <span className="font-mono text-[10px] text-zinc-500">Canvas: #09090B</span>
                    </div>

                    <div className="h-12 px-3.5 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {logoPreviewUrl ? (
                          <img
                            src={logoPreviewUrl}
                            alt="Preview"
                            className="h-6 max-w-[120px] object-contain rounded"
                          />
                        ) : (
                          <ZhisuLogo variant="icon" size={24} />
                        )}
                        <span className="font-bold text-xs text-zinc-100 tracking-tight">
                          {inputBrandName.trim() || '知序'}
                        </span>
                        <span className="text-[9px] font-mono tracking-wider font-semibold uppercase px-1.5 py-0.2 rounded-full bg-zinc-800 text-zinc-400">
                          {inputBrandName.trim() && inputBrandName.trim() !== '知序' ? '企业版' : 'Pro'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="h-6 w-24 bg-zinc-800 rounded text-[10px] text-zinc-500 flex items-center px-2">
                          搜索...
                        </div>
                        <div className="w-5 h-5 rounded-full bg-zinc-700" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Settings Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* 1. Brand Name Configuration */}
                <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-brand-600" />
                      企业产品显示名称 (Brand Name)
                    </label>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      支持最多 100 字符。保存后将即时更新顶栏、浏览器标题栏、命令面板与侧栏。
                    </p>
                  </div>

                  <div className="space-y-3">
                    <input
                      type="text"
                      value={inputBrandName}
                      onChange={(e) => setInputBrandName(e.target.value)}
                      placeholder="例如：星海知识中心（清空可恢复默认「知序」）"
                      maxLength={100}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-brand-500 transition-all"
                    />

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => handleSaveBrandName()}
                        disabled={savingBrandName}
                        className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium text-xs shadow-xs disabled:opacity-50 transition-colors flex items-center gap-1.5"
                      >
                        {savingBrandName && <RefreshCw className="w-3 h-3 animate-spin" />}
                        <span>保存企业名称</span>
                      </button>

                      <button
                        onClick={handleResetBrandNameToDefault}
                        disabled={savingBrandName}
                        className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-xs transition-colors flex items-center gap-1"
                        title="清空并恢复为默认知序"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>恢复默认「知序」</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 2. Brand Logo Upload */}
                <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-brand-600" />
                      企业专属 Logo 图标
                    </label>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      支持 PNG、JPG、SVG、WebP 格式（小于 2MB）。未上传时展示默认双册页矢量图。
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="border border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg p-3 bg-zinc-50/50 dark:bg-zinc-800/40 text-center hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors relative cursor-pointer">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/svg+xml,image/webp"
                        onChange={handleLogoFileChange}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className="flex flex-col items-center justify-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                        <UploadCloud className="w-5 h-5 text-brand-600" />
                        <span className="text-xs font-medium">
                          {selectedLogoFile ? selectedLogoFile.name : '点击或拖拽上传企业 Logo'}
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          {selectedLogoFile
                            ? `大小：${Math.round(selectedLogoFile.size / 1024)} KB`
                            : 'PNG / JPG / SVG / WebP，上限 2MB'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={handleUploadLogo}
                        disabled={!selectedLogoFile || uploadingLogo}
                        className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium text-xs shadow-xs disabled:opacity-40 transition-colors flex items-center gap-1.5"
                      >
                        {uploadingLogo && <RefreshCw className="w-3 h-3 animate-spin" />}
                        <span>上传并应用 Logo</span>
                      </button>

                      <button
                        onClick={handleResetLogo}
                        disabled={resettingLogo || !activeBrandLogoUrl}
                        className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs transition-colors disabled:opacity-40 flex items-center gap-1"
                        title="清除自定义 Logo 并恢复系统默认册页 SVG"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>恢复默认册页 Logo</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
          </main>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-xs text-zinc-500 shrink-0">
          <div>{activeBrandName || '知序'} 企业管理控制台 v1.1</div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors font-medium text-xs"
          >
            关闭控制台
          </button>
        </div>
      </div>

      {/* Invite Member Modal Dialog */}
      {showInviteModal && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4 animate-in zoom-in-95 duration-100">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">邀请新企业成员</h3>
              </div>
              <button
                onClick={() => setShowInviteModal(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInviteSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  企业邮箱地址 <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    placeholder="colleague@enterprise.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  成员姓名（可选）
                </label>
                <input
                  type="text"
                  placeholder="例如：张三 / Alex"
                  value={inviteDisplayName}
                  onChange={(e) => setInviteDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  初始组织角色 <span className="text-red-500">*</span>
                </label>
                <select
                  value={inviteRoleId}
                  onChange={(e) => setInviteRoleId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.isSystem ? '系统预置' : '自定义角色'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[11px] leading-relaxed">
                新成员将自动获分配初始密码 <code>Welcome123!</code>，并接入企业默认工作区。已存在账户将直接合并授权。
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={inviting || !inviteEmail.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-medium shadow-xs"
                >
                  {inviting ? '正在发送邀请...' : '确认邀请'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Custom Role Modal Dialog */}
      {showCreateRoleModal && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4 animate-in zoom-in-95 duration-100">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">新建组织角色</h3>
              </div>
              <button
                onClick={() => setShowCreateRoleModal(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRoleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  角色名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="例如：安全合规专员 / 知识运营经理"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  角色职能说明
                </label>
                <textarea
                  rows={2}
                  placeholder="简述该角色的治理定位与负责范围..."
                  value={newRoleDescription}
                  onChange={(e) => setNewRoleDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-zinc-700 dark:text-zinc-300 font-medium mb-1">
                  初始权限复制自（可选）
                </label>
                <select
                  value={newRoleCopyFromId}
                  onChange={(e) => setNewRoleCopyFromId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                >
                  <option value="">空白权限（自行勾选权限点）</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.isSystem ? '系统预置' : '自定义'}) - {(r.permissions || []).length} 项权限
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-700/60 text-zinc-500 dark:text-zinc-400 text-[11px] leading-relaxed">
                创建成功后，您可在角色管理面板中自由勾选或撤销各项细粒度治理权限。
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateRoleModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creatingRole || !newRoleName.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-medium shadow-xs"
                >
                  {creatingRole ? '正在创建...' : '确认创建'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
