import React, { useState } from 'react';
import { ZhisuLogo } from '../components/common/ZhisuLogo';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { ShieldCheck, Cpu, ArrowRightLeft, Sparkles } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, register } = useAuth();

  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('alice@enterprise.com');
  const [password, setPassword] = useState('AliceSecurePass123!');
  const [displayName, setDisplayName] = useState('Alice Architect');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isRegister) {
        await register({ email, password, displayName });
      } else {
        await login({ email, password });
      }
      navigate('/');
    } catch (err: any) {
      setError(err.message || '认证失败，请检查账号与密码');
    } finally {
      setLoading(false);
    }
  };

  const handleMicrosoftLogin = () => {
    window.location.href = '/api/auth/microsoft/login';
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Brand Hero Panel */}
      <div className="hidden lg:flex lg:w-5/12 bg-gradient-to-br from-brand-950 via-slate-900 to-zinc-950 p-12 flex-col justify-between text-white relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-10">
            <ZhisuLogo variant="full" size="lg" forceDark subtitle="ZHISU" />
          </div>

          <div className="space-y-4 max-w-md">
            <h2 className="text-3xl font-extrabold tracking-tight leading-snug">
              高可信、无锁定的
              <br />
              企业私有化知识库
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed">
              为企业长期自建设计，告别商业软件受限许可证与数据被劫持风险。
            </p>
          </div>

          <div className="mt-12 space-y-4 max-w-sm">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold">Apache-2.0 纯粹开源许可证</h4>
                <p className="text-xs text-zinc-400">无 AGPL / GPL 商业传染风险，支持内部深度二次开发。</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ArrowRightLeft className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold">Evernote ENEX 无损迁移</h4>
                <p className="text-xs text-zinc-400">完整继承富文本、时间戳、标签体系与图片附件去重落盘。</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Cpu className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold">隔离式企业 AI Gateway</h4>
                <p className="text-xs text-zinc-400">模型零直连数据库，全自动敏感数据脱敏、限流防刷与成本审计。</p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 pt-8 border-t border-white/10 text-xs text-zinc-400 flex items-center justify-between">
          <span>系统状态：PostgreSQL 16 稳定运行</span>
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            服务已就绪
          </span>
        </div>

        {/* Subtle decorative glow */}
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-brand-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* Login Form Section */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden mb-6 flex justify-center">
            <ZhisuLogo variant="full" size="md" subtitle="ZHISU" />
          </div>
          <div className="text-center sm:text-left">
            <h2 className="text-2xl font-bold tracking-tight">
              {isRegister ? '创建企业新成员账号' : '登录知识库'}
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              {isRegister ? '注册后将自动接入默认组织与知识空间' : '输入企业邮箱密码以访问您的笔记本'}
            </p>
          </div>

          {error && (
            <div className="p-3.5 text-xs text-red-700 bg-red-50 dark:bg-red-950/40 dark:text-red-300 rounded-lg border border-red-200 dark:border-red-900/50 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <Input
                label="用户显示名称"
                type="text"
                placeholder="例如：张工 / Tech Lead"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            )}

            <Input
              label="企业邮箱"
              type="email"
              placeholder="user@enterprise.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Input
              label="访问密码"
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            {isRegister && (
              <p className="-mt-1 text-[11px] leading-relaxed text-zinc-400 dark:text-zinc-500">
                密码至少 8 位，且需同时包含字母和数字
              </p>
            )}

            <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={loading}>
              {isRegister ? '立即注册并进入' : '安全登录'}
            </Button>
          </form>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
            <span className="flex-shrink mx-3 text-xs text-zinc-400 dark:text-zinc-500 uppercase">
              或使用企业单点登录
            </span>
            <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
          </div>

          {/* Microsoft Entra ID SSO Button */}
          <button
            type="button"
            onClick={handleMicrosoftLogin}
            className="w-full h-11 px-4 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-3 text-zinc-700 dark:text-zinc-200 shadow-subtle"
          >
            {/* Official Microsoft 4-square SVG logo */}
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21">
              <rect x="1" y="1" width="9" height="9" fill="#f25022" />
              <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
              <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
              <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
            </svg>
            使用 Microsoft 账号登录 (Entra ID)
          </button>

          <div className="text-center pt-2">
            <button
              type="button"
              onClick={() => {
                setIsRegister(!isRegister);
                setError(null);
              }}
              className="text-xs text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 font-medium transition-colors"
            >
              {isRegister ? '已有企业账号？直接登录' : '没有账号？创建新用户'}
            </button>
          </div>

          {/* Quick Testing Hint Box */}
          <div className="p-3 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400 space-y-1">
            <div className="font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              内部预置测试账号提示
            </div>
            <div>Alice (所有者): <code className="text-brand-600 dark:text-brand-400">alice@enterprise.com</code> / <code className="text-zinc-600 dark:text-zinc-300">AliceSecurePass123!</code></div>
            <div>Bob (协作者): <code className="text-brand-600 dark:text-brand-400">bob@enterprise.com</code> / <code className="text-zinc-600 dark:text-zinc-300">BobSecurePass123!</code></div>
          </div>
        </div>
      </div>
    </div>
  );
};
