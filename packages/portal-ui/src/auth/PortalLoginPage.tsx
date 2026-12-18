import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Shield,
  Sun,
  UserRound,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import {
  ApiError,
  beginPortalSso,
  forgotPortalPassword,
  getPortalSsoStatus,
  resetPortalPassword,
  type PortalKind,
} from '../lib/portal-auth';
import {
  extractTenantSubdomainFromHost,
  isProductionMode,
} from '../lib/portal-env';
import { Button } from '../components/ui/Button';
import { Input, Label, PasswordInput } from '../components/ui/Form';
import {
  evaluatePasswordRules,
  type PasswordRuleKey,
} from './ForcedPasswordChangePage';

type PortalAuthView = 'login' | 'forgot' | 'reset-code' | 'reset-token';

const RESET_RULE_ORDER: Array<{ key: PasswordRuleKey; label: string }> = [
  { key: 'length', label: 'At least 8 characters' },
  { key: 'lowercase', label: 'A lowercase letter' },
  { key: 'uppercase', label: 'An uppercase letter' },
  { key: 'number', label: 'A number' },
  { key: 'special', label: 'A special character (e.g. ! @ # ?)' },
  { key: 'matches', label: 'Both passwords match' },
];

function resolveInitialResetToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('token')?.trim() || '';
  } catch {
    return '';
  }
}

const PORTAL_META: Record<
  PortalKind,
  {
    title: string;
    subtitle: string;
    icon: typeof Shield;
    dark?: boolean;
    tenantRequired: boolean;
    defaultEmail: string;
    defaultTenant: string;
  }
> = {
  admin: {
    title: 'Company Portal',
    subtitle: 'HR operations and employee self-service',
    icon: Building2,
    tenantRequired: true,
    defaultEmail: 'admin@monobd.io',
    defaultTenant: 'demo',
  },
  employee: {
    title: 'Employee Portal',
    subtitle: 'Self-service dashboard for employees',
    icon: UserRound,
    tenantRequired: true,
    defaultEmail: 'employee@monobd.io',
    defaultTenant: 'demo',
  },
  platform: {
    title: 'Super Admin',
    subtitle: 'Platform control plane',
    icon: Shield,
    dark: true,
    tenantRequired: false,
    defaultEmail: 'super@monobd.io',
    defaultTenant: '',
  },
};

function resolveInitialTenant(defaultTenant: string, isProd: boolean): string {
  if (typeof window === 'undefined') return isProd ? '' : defaultTenant;
  try {
    const param = new URLSearchParams(window.location.search).get('tenant')?.trim();
    if (param) return param;
  } catch {
    // Ignore malformed query string
  }
  const hostTenant = extractTenantSubdomainFromHost();
  if (hostTenant) return hostTenant;
  return isProd ? '' : defaultTenant;
}

export function PortalLoginPage({
  portal,
  onLogin,
}: {
  portal: PortalKind;
  onLogin: (
    email: string,
    password: string,
    tenantSubdomain?: string,
  ) => Promise<void>;
}) {
  const isProd = isProductionMode();
  const meta = PORTAL_META[portal];
  const { theme, toggleTheme } = useTheme();

  const [initialResetToken] = useState(() =>
    portal !== 'platform' ? resolveInitialResetToken() : '',
  );
  const [view, setView] = useState<PortalAuthView>(() =>
    portal !== 'platform' && initialResetToken ? 'reset-token' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showResetPasswords, setShowResetPasswords] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [tenant, setTenant] = useState(() => resolveInitialTenant(meta.defaultTenant, isProd));
  const [needsTenantSelection, setNeedsTenantSelection] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return new URLSearchParams(window.location.search).get('sso_error') || null;
    } catch {
      return null;
    }
  });
  const [ssoInfo, setSsoInfo] = useState<{
    enabled: boolean;
    protocol?: 'oidc' | 'saml';
    providerName?: string;
  }>({ enabled: false });
  const [ssoLoading, setSsoLoading] = useState(false);
  const [brandHeader, setBrandHeader] = useState<{
    logoUrl: string | null;
    appTitle: string | null;
  }>({ logoUrl: null, appTitle: null });

  useEffect(() => {
    if (portal !== 'admin') return;
    let active = true;
    const sub = tenant.trim() || extractTenantSubdomainFromHost() || '';
    const apiBase =
      (import.meta as unknown as { env?: Record<string, string | undefined> })
        .env?.VITE_API_BASE_URL ?? '/api/v1';
    const qs = sub ? `?subdomain=${encodeURIComponent(sub)}` : '';
    void fetch(`${apiBase}/branding/public${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { data?: { name?: string; branding?: { logoUrl?: string | null; appTitle?: string | null } } } | null) => {
        if (!active || !body?.data?.branding) return;
        setBrandHeader({
          logoUrl: body.data.branding.logoUrl ?? null,
          appTitle: body.data.branding.appTitle || body.data.name || null,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [portal, tenant]);

  useEffect(() => {
    if (!meta.tenantRequired) return;
    let active = true;
    const sub = tenant.trim() || extractTenantSubdomainFromHost() || '';
    if (!sub) {
      setSsoInfo({ enabled: false });
      return;
    }
    void getPortalSsoStatus(sub).then((res) => {
      if (active) setSsoInfo(res);
    });
    return () => {
      active = false;
    };
  }, [meta.tenantRequired, tenant]);

  const handleSsoSignIn = async () => {
    setSsoLoading(true);
    setError(null);
    try {
      const sub = tenant.trim() || extractTenantSubdomainFromHost() || undefined;
      const { authorizeUrl } = await beginPortalSso({
        tenantSubdomain: sub,
        redirectUri: window.location.origin + '/',
      });
      window.location.assign(authorizeUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to start Enterprise SSO');
      setSsoLoading(false);
    }
  };
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const showTenantInput = meta.tenantRequired && (!isProd || needsTenantSelection);
  const passwordRules = evaluatePasswordRules('', newPassword, confirmPassword);
  const resetPasswordReady = RESET_RULE_ORDER.every((rule) => passwordRules[rule.key]);

  const returnToLogin = (successBanner?: string) => {
    setView('login');
    setError(null);
    setInfoMessage(successBanner ?? null);
    setResetCode('');
    setNewPassword('');
    setConfirmPassword('');
    setPassword('');
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/reset-password' ||
        window.location.search.includes('token='))
    ) {
      window.history.replaceState(null, '', '/');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setInfoMessage(null);

    try {
      const resolvedTenant = tenant.trim() || undefined;
      await onLogin(
        email.trim(),
        password,
        meta.tenantRequired ? resolvedTenant : undefined,
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TENANT_SELECTION_REQUIRED') {
        setNeedsTenantSelection(true);
      }
      setError(err instanceof ApiError ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    setLoading(true);
    setError(null);
    setInfoMessage(null);

    try {
      const resolvedTenant = tenant.trim() || undefined;
      const res = await forgotPortalPassword({
        email: email.trim(),
        ...(meta.tenantRequired && resolvedTenant
          ? { tenantSubdomain: resolvedTenant }
          : {}),
      });
      setResendCooldown(45);
      setView('reset-code');
      setInfoMessage(res.message);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TENANT_SELECTION_REQUIRED') {
        setNeedsTenantSelection(true);
      }
      setError(
        err instanceof ApiError ? err.message : 'Failed to request password reset',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resetPasswordReady) {
      setError('Please satisfy all password requirements below.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const resolvedTenant = tenant.trim() || undefined;
      const res = await resetPortalPassword({
        newPassword,
        ...(view === 'reset-token'
          ? { token: initialResetToken }
          : {
            email: email.trim(),
            code: resetCode.trim(),
            ...(meta.tenantRequired && resolvedTenant
              ? { tenantSubdomain: resolvedTenant }
              : {}),
          }),
      });
      returnToLogin(res.message);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TENANT_SELECTION_REQUIRED') {
        setNeedsTenantSelection(true);
      }
      setError(
        err instanceof ApiError ? err.message : 'Failed to reset password',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen flex items-center justify-center px-4 py-10 ${meta.dark
        ? 'bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900'
        : 'bg-gradient-to-br from-slate-100 via-blue-50/40 to-indigo-100/60 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30'
        }`}
    >
      <button
        type="button"
        onClick={toggleTheme}
        className={`absolute top-5 right-5 p-2 rounded-lg ${meta.dark
          ? 'text-slate-400 hover:text-white hover:bg-white/10'
          : 'text-secondary hover:text-primary hover:bg-white/60 dark:hover:bg-slate-800/60'
          }`}
      >
        {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center rounded-2xl bg-white/95 px-4 py-2 shadow-sm border border-slate-200/70 mb-4">
            <img
              src={brandHeader.logoUrl || '/brand-logo.png'}
              alt={brandHeader.appTitle || 'Mono HRM'}
              className="h-10 w-auto object-contain"
            />
          </div>
          <h1
            className={`text-2xl font-bold ${meta.dark ? 'text-white' : 'text-primary'
              }`}
          >
            {view === 'forgot'
              ? 'Forgot Password'
              : view === 'reset-code' || view === 'reset-token'
                ? 'Set New Password'
                : brandHeader.appTitle || meta.title}
          </h1>
          <p className={`text-sm mt-1 ${meta.dark ? 'text-indigo-200' : 'text-muted'}`}>
            {view === 'forgot'
              ? "Enter your account email and we'll send a reset link and 6-digit code."
              : view === 'reset-code'
                ? 'Enter the 6-digit verification code from your email and pick a strong password.'
                : view === 'reset-token'
                  ? 'Choose a new strong password for your company portal account.'
                  : meta.subtitle}
          </p>
        </div>

        {view === 'login' && (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className={`rounded-3xl border p-6 space-y-4 shadow-xl ${meta.dark
              ? 'bg-slate-950/90 border-indigo-400/20'
              : 'bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700'
              }`}
          >
            {infoMessage && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </div>
            )}

            {showTenantInput && (
              <div>
                <Label>Tenant subdomain</Label>
                <Input
                  value={tenant}
                  onChange={(e) => setTenant(e.target.value)}
                  placeholder="demo"
                  autoComplete="organization"
                />
              </div>
            )}

            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label>Password</Label>
                {portal !== 'platform' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfoMessage(null);
                      setView('forgot');
                    }}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            {error && (
              <p className="text-sm text-error-600 dark:text-error-400">{error}</p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in…
                </>
              ) : (
                'Sign in'
              )}
            </Button>

            {meta.tenantRequired && ssoInfo.enabled && (
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={ssoLoading || loading}
                onClick={() => void handleSsoSignIn()}
              >
                {ssoLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Redirecting to SSO…
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    Sign in with {ssoInfo.providerName || 'Enterprise SSO'}
                  </>
                )}
              </Button>
            )}

            {/* Quick Demo Fill Buttons (local development only) */}
            {!isProd && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-medium ${meta.dark ? 'text-slate-400' : 'text-secondary'}`}>
                    Quick Fill Credentials:
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(meta.defaultEmail);
                      setPassword('password');
                      if (meta.tenantRequired && !tenant) {
                        setTenant(meta.defaultTenant);
                      }
                      setError(null);
                    }}
                    className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${meta.dark
                      ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-primary hover:bg-slate-100 dark:hover:bg-slate-700/80'
                      }`}
                  >
                    ⚡ {portal === 'platform' ? 'Super Admin' : 'Admin'}
                  </button>

                  {portal === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('employee@monobd.io');
                        setPassword('password');
                        if (meta.tenantRequired && !tenant) {
                          setTenant('demo');
                        }
                        setError(null);
                      }}
                      className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${meta.dark
                        ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-primary hover:bg-slate-100 dark:hover:bg-slate-700/80'
                        }`}
                    >
                      ⚡ Employee
                    </button>
                  )}
                </div>
              </div>
            )}
          </form>
        )}

        {view === 'forgot' && (
          <form
            onSubmit={(e) => void handleForgotSubmit(e)}
            className="rounded-3xl border p-6 space-y-4 shadow-xl bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700"
          >
            {showTenantInput && (
              <div>
                <Label>Tenant subdomain</Label>
                <Input
                  value={tenant}
                  onChange={(e) => setTenant(e.target.value)}
                  placeholder="demo"
                  autoComplete="organization"
                />
              </div>
            )}

            <div>
              <Label>Work Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                autoComplete="email"
                required
              />
            </div>

            {error && (
              <p className="text-sm text-error-600 dark:text-error-400">{error}</p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending reset instructions…
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4" />
                  Send Reset Link &amp; Code
                </>
              )}
            </Button>

            <div className="pt-2 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => returnToLogin()}
                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-primary font-medium cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView('reset-code');
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
              >
                Already have a 6-digit code?
              </button>
            </div>
          </form>
        )}

        {(view === 'reset-code' || view === 'reset-token') && (
          <form
            onSubmit={(e) => void handleResetSubmit(e)}
            className="rounded-3xl border p-6 space-y-4 shadow-xl bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700"
          >
            {infoMessage && (
              <div className="rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/30 p-3 text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                {infoMessage}
              </div>
            )}

            {view === 'reset-code' && (
              <>
                {showTenantInput && (
                  <div>
                    <Label>Tenant subdomain</Label>
                    <Input
                      value={tenant}
                      onChange={(e) => setTenant(e.target.value)}
                      placeholder="demo"
                      autoComplete="organization"
                    />
                  </div>
                )}

                <div>
                  <Label>Work Email</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    autoComplete="email"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <Label>6-Digit Verification Code</Label>
                    <button
                      type="button"
                      disabled={loading || resendCooldown > 0 || !email.trim()}
                      onClick={() => void handleForgotSubmit()}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                    >
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                    </button>
                  </div>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) =>
                      setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    className="font-mono tracking-[0.3em] text-center"
                    required
                  />
                </div>
              </>
            )}

            <div>
              <Label>New Password</Label>
              <PasswordInput
                visible={showResetPasswords}
                onToggleVisible={() => setShowResetPasswords((prev) => !prev)}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>

            <div>
              <Label>Confirm New Password</Label>
              <PasswordInput
                visible={showResetPasswords}
                onToggleVisible={() => setShowResetPasswords((prev) => !prev)}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showResetPasswords}
                onChange={(e) => setShowResetPasswords(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Show passwords
            </label>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-1.5">
              {RESET_RULE_ORDER.map((rule) => {
                const ok = passwordRules[rule.key];
                return (
                  <div
                    key={rule.key}
                    className={`flex items-center gap-2 text-xs ${ok
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                      }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${ok ? 'opacity-100' : 'opacity-30'
                        }`}
                    />
                    <span>{rule.label}</span>
                  </div>
                );
              })}
            </div>

            {error && (
              <p className="text-sm text-error-600 dark:text-error-400">{error}</p>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={
                loading ||
                !resetPasswordReady ||
                (view === 'reset-code' && resetCode.trim().length !== 6)
              }
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Updating password…
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  Reset Password
                </>
              )}
            </Button>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => returnToLogin()}
                className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-primary font-medium cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign in
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
