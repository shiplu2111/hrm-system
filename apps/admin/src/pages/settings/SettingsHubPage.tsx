import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  GitBranch,
  ShieldCheck,
  Webhook,
  Database,
  Globe,
  Sliders,
  Key,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Check,
  ArrowRight,
  HardDrive,
  Coins,
  Save,
} from 'lucide-react';
import type {
  TenantBackupExportItem,
  TenantConnectorRecord,
  TenantLatestBackupSummary,
  TenantLoginHistoryItem,
} from '@hrm/shared-types';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Label, Select } from '@/components/ui/Form';
import { Toggle } from '@/components/ui/Toggle';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { NotificationSettingsScreen } from '@/components/settings/notifications/NotificationSettingsScreen';
import { ApiAccessSettingsPanel } from '@/components/settings/ApiAccessSettingsPanel';
import { SupportAccessSettingsPanel } from '@/components/settings/SupportAccessSettingsPanel';
import { BrandingSettingsPanel } from '@/components/settings/BrandingSettingsPanel';
import { CustomDomainsSettingsPanel } from '@/components/settings/CustomDomainsSettingsPanel';
import { OrgErrorBanner } from '@/components/org/OrgScreenParts';
import { usePermissions } from '@hrm/portal-ui';
import { canViewPage } from '@/config/page-permissions';
import { useNav, type PageKey } from '@/context/NavContext';
import { useCompany } from '@/context/CompanyContext';
import { useTenant } from '@/context/TenantContext';
import {
  getCompanyProfile,
  updateCompany,
  updateCurrentTenant,
} from '@/lib/organization-api';
import {
  downloadCalendarIcs,
  getCalendarSyncFeedUrls,
  getTenantBackupsOverview,
  getTenantSecurityOverview,
  getTenantSsoConfig,
  listTenantConnectors,
  requestTenantBackupExport,
  updateTenantConnector,
  updateTenantSecurityPolicy,
  updateTenantSsoConfig,
  type CalendarSyncFeedLinks,
  type SsoIdpConfigView,
  type SsoProtocol,
} from '@/lib/settings-hub-api';
import { saveBlob } from '@/lib/download';
import { ApiError } from '@/lib/tenant-api-client';

type SettingsGroup =
  | 'branding'
  | 'general'
  | 'notifications'
  | 'workflows'
  | 'security'
  | 'integrations'
  | 'backup-i18n';

function groupForPage(page: PageKey): SettingsGroup | null {
  switch (page) {
    case 'settings-integrations':
      return 'integrations';
    case 'settings-notifications':
      return 'notifications';
    case 'settings-security':
      return 'security';
    case 'settings-backup':
      return 'backup-i18n';
    case 'settings-general':
    case 'settings-hub':
      return 'general';
    default:
      return null;
  }
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function SettingsHubPage() {
  const { current, navigate } = useNav();
  const { can } = usePermissions();
  const canViewAuditLog = can('audit', 'view');
  const canEditSettings = can('settings', 'edit');

  const [activeGroup, setActiveGroup] = useState<SettingsGroup>(
    () => groupForPage(current) ?? 'general',
  );

  useEffect(() => {
    const group = groupForPage(current);
    if (group) setActiveGroup(group);
  }, [current]);

  const { companyId, company, refresh: refreshCompany } = useCompany();
  const { current: currentTenant, refreshMemberships } = useTenant();

  // ---------------- GENERAL SYSTEM SETTINGS STATE ----------------
  const currentOrgName = currentTenant?.tenantName ?? company?.name ?? '';
  const [orgNameInput, setOrgNameInput] = useState(currentOrgName);
  const [timezoneInput, setTimezoneInput] = useState('Asia/Dhaka');
  const [dateFormatInput, setDateFormatInput] = useState('YYYY-MM-DD');
  const [numberFormatInput, setNumberFormatInput] = useState('1,234.56');
  const [generalSaving, setGeneralSaving] = useState(false);
  const [generalSuccess, setGeneralSuccess] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);

  useEffect(() => {
    if (currentOrgName) {
      setOrgNameInput(currentOrgName);
    }
  }, [currentOrgName]);

  useEffect(() => {
    if (!companyId || activeGroup !== 'general') return;
    getCompanyProfile(companyId)
      .then((profile) => {
        if (profile.timezone) setTimezoneInput(profile.timezone);
      })
      .catch(() => undefined);
  }, [companyId, activeGroup]);

  // ---------------- SECURITY & AUDIT STATE ----------------
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securitySaving, setSecuritySaving] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securitySuccess, setSecuritySuccess] = useState<string | null>(null);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [sessionTimeout, setSessionTimeout] = useState(30);
  const [rateLimit, setRateLimit] = useState(120);
  const [passwordMinLength, setPasswordMinLength] = useState(10);
  const [requireSpecialChar, setRequireSpecialChar] = useState(true);
  const [requireNumbers, setRequireNumbers] = useState(true);
  const [loginHistory, setLoginHistory] = useState<TenantLoginHistoryItem[]>([]);
  const [ssoConfig, setSsoConfig] = useState<SsoIdpConfigView | null>(null);
  const [ssoProtocol, setSsoProtocol] = useState<SsoProtocol>('oidc');
  const [ssoProviderName, setSsoProviderName] = useState('Okta / Entra ID');
  const [ssoIssuerUrl, setSsoIssuerUrl] = useState('');
  const [ssoAuthUrl, setSsoAuthUrl] = useState('');
  const [ssoTokenUrl, setSsoTokenUrl] = useState('');
  const [ssoUserinfoUrl, setSsoUserinfoUrl] = useState('');
  const [ssoClientId, setSsoClientId] = useState('');
  const [ssoClientSecret, setSsoClientSecret] = useState('');
  const [samlEntryPoint, setSamlEntryPoint] = useState('');
  const [samlIssuer, setSamlIssuer] = useState('');
  const [samlCertificate, setSamlCertificate] = useState('');
  const [ssoSaving, setSsoSaving] = useState(false);

  const loadSecurity = useCallback(async () => {
    setSecurityLoading(true);
    setSecurityError(null);
    try {
      const [data, sso] = await Promise.all([
        getTenantSecurityOverview(),
        getTenantSsoConfig().catch(() => null),
      ]);
      setTwoFactorEnabled(data.policy.twoFactorEnabled);
      setSsoEnabled(sso?.enabled ?? data.policy.ssoEnabled);
      setSessionTimeout(data.policy.sessionTimeoutMinutes);
      setRateLimit(data.policy.rateLimitPerMin);
      setPasswordMinLength(data.policy.passwordMinLength);
      setRequireSpecialChar(data.policy.requireSpecialChar);
      setRequireNumbers(data.policy.requireNumbers);
      setLoginHistory(data.loginHistory);
      if (sso) {
        setSsoConfig(sso);
        setSsoProtocol(sso.protocol);
        setSsoProviderName(sso.providerName);
        setSsoIssuerUrl(sso.issuerUrl);
        setSsoAuthUrl(sso.authorizationUrl);
        setSsoTokenUrl(sso.tokenUrl);
        setSsoUserinfoUrl(sso.userinfoUrl);
        setSsoClientId(sso.clientId);
        setSamlEntryPoint(sso.samlEntryPoint);
        setSamlIssuer(sso.samlIssuer);
        setSamlCertificate(sso.samlCertificate);
      }
    } catch (err) {
      setSecurityError(
        err instanceof ApiError ? err.message : 'Failed to load security settings',
      );
    } finally {
      setSecurityLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeGroup === 'security') {
      void loadSecurity();
    }
  }, [activeGroup, loadSecurity]);

  const handleSaveSecurityPolicy = async () => {
    setSecuritySaving(true);
    setSecurityError(null);
    setSecuritySuccess(null);
    try {
      await updateTenantSecurityPolicy({
        twoFactorEnabled,
        ssoEnabled,
        sessionTimeoutMinutes: sessionTimeout,
        rateLimitPerMin: rateLimit,
        passwordMinLength,
        requireSpecialChar,
        requireNumbers,
      });
      setSecuritySuccess('Security policy saved');
      setTimeout(() => setSecuritySuccess(null), 3000);
    } catch (err) {
      setSecurityError(
        err instanceof ApiError ? err.message : 'Failed to save security policy',
      );
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleSaveSsoConfig = async () => {
    setSsoSaving(true);
    setSecurityError(null);
    setSecuritySuccess(null);
    try {
      const saved = await updateTenantSsoConfig({
        enabled: ssoEnabled,
        protocol: ssoProtocol,
        providerName: ssoProviderName,
        issuerUrl: ssoIssuerUrl,
        authorizationUrl: ssoAuthUrl,
        tokenUrl: ssoTokenUrl,
        userinfoUrl: ssoUserinfoUrl,
        clientId: ssoClientId,
        clientSecret: ssoClientSecret || undefined,
        samlEntryPoint,
        samlIssuer,
        samlCertificate,
      });
      setSsoConfig(saved);
      setSsoClientSecret('');
      setSecuritySuccess('Enterprise SSO IdP configuration saved');
      setTimeout(() => setSecuritySuccess(null), 3000);
    } catch (err) {
      setSecurityError(
        err instanceof ApiError ? err.message : 'Failed to save SSO configuration',
      );
    } finally {
      setSsoSaving(false);
    }
  };

  // ---------------- INTEGRATIONS & CONNECTORS STATE ----------------
  const [connectors, setConnectors] = useState<TenantConnectorRecord[]>([]);
  const [calendarLinks, setCalendarLinks] = useState<CalendarSyncFeedLinks | null>(null);
  const [calendarScope, setCalendarScope] = useState<'company' | 'personal'>('company');
  const [calendarBusy, setCalendarBusy] = useState(false);

  const loadCalendarLinks = useCallback(
    async (scope: 'company' | 'personal') => {
      if (!companyId) return;
      try {
        const links = await getCalendarSyncFeedUrls(companyId, scope);
        setCalendarLinks(links);
      } catch {
        setCalendarLinks(null);
      }
    },
    [companyId],
  );

  useEffect(() => {
    if (activeGroup === 'integrations' && companyId) {
      void loadCalendarLinks(calendarScope);
    }
  }, [activeGroup, companyId, calendarScope, loadCalendarLinks]);

  const handleDownloadIcs = async () => {
    if (!companyId) return;
    setCalendarBusy(true);
    try {
      const file = await downloadCalendarIcs(companyId, calendarScope);
      saveBlob(file.blob, file.filename);
    } finally {
      setCalendarBusy(false);
    }
  };
  const [connectorsLoading, setConnectorsLoading] = useState(false);
  const [connectorsError, setConnectorsError] = useState<string | null>(null);
  const [editingConnector, setEditingConnector] =
    useState<TenantConnectorRecord | null>(null);
  const [connectorConnected, setConnectorConnected] = useState(false);
  const [connectorSyncFreq, setConnectorSyncFreq] = useState('Real-time');
  const [connectorWebhookUrl, setConnectorWebhookUrl] = useState('');
  const [connectorSaving, setConnectorSaving] = useState(false);

  const loadConnectors = useCallback(async () => {
    setConnectorsLoading(true);
    setConnectorsError(null);
    try {
      setConnectors(await listTenantConnectors());
    } catch (err) {
      setConnectorsError(
        err instanceof ApiError ? err.message : 'Failed to load integration connectors',
      );
    } finally {
      setConnectorsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeGroup === 'integrations') {
      void loadConnectors();
    }
  }, [activeGroup, loadConnectors]);

  const openConnectorModal = (connector: TenantConnectorRecord) => {
    setEditingConnector(connector);
    setConnectorConnected(connector.connected);
    setConnectorSyncFreq(connector.syncFrequency);
    setConnectorWebhookUrl('');
  };

  const handleSaveConnector = async () => {
    if (!editingConnector) return;
    setConnectorSaving(true);
    setConnectorsError(null);
    try {
      const updated = await updateTenantConnector(editingConnector.key, {
        connected: connectorConnected,
        syncFrequency: connectorSyncFreq,
        ...(connectorWebhookUrl.trim()
          ? { webhookUrl: connectorWebhookUrl.trim() }
          : {}),
      });
      setConnectors(updated);
      setEditingConnector(null);
    } catch (err) {
      setConnectorsError(
        err instanceof ApiError ? err.message : 'Failed to update connector',
      );
    } finally {
      setConnectorSaving(false);
    }
  };

  // ---------------- BACKUPS & DATA EXPORTS STATE ----------------
  const [exportsList, setExportsList] = useState<TenantBackupExportItem[]>([]);
  const [latestBackup, setLatestBackup] =
    useState<TenantLatestBackupSummary | null>(null);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupsError, setBackupsError] = useState<string | null>(null);
  const [exportRunning, setExportRunning] = useState(false);

  const loadBackups = useCallback(async () => {
    setBackupsLoading(true);
    setBackupsError(null);
    try {
      const data = await getTenantBackupsOverview();
      setExportsList(data.exports);
      setLatestBackup(data.latestPlatformBackup);
    } catch (err) {
      setBackupsError(
        err instanceof ApiError ? err.message : 'Failed to load backup exports',
      );
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeGroup === 'backup-i18n') {
      void loadBackups();
    }
  }, [activeGroup, loadBackups]);

  const handleRequestExport = async () => {
    setExportRunning(true);
    setBackupsError(null);
    try {
      await requestTenantBackupExport(
        'Tenant data export requested from Settings Hub',
      );
      await loadBackups();
    } catch (err) {
      setBackupsError(
        err instanceof ApiError ? err.message : 'Failed to request export',
      );
    } finally {
      setExportRunning(false);
    }
  };

  const allSettingsNavItems = [
    {
      key: 'branding' as const,
      label: 'Branding & Custom Domain',
      icon: Globe,
      badge: 'White-Label',
      desc: 'Logo, theme color, custom domain & TLS',
      page: 'settings-general' as const,
    },
    {
      key: 'notifications' as const,
      label: 'Notifications & Email',
      icon: Bell,
      badge: 'SMTP',
      desc: 'Event channels, live delivery & SMTP',
      page: 'settings-notifications' as const,
    },
    {
      key: 'workflows' as const,
      label: 'Approval Workflows',
      icon: GitBranch,
      desc: 'Who approves claims, timesheets & offers',
      page: 'settings-workflows' as const,
    },
    {
      key: 'security' as const,
      label: 'Security & Audit Logs',
      icon: ShieldCheck,
      badge: 'SOC2',
      desc: '2FA, SSO, Login Audit & Policies',
      page: 'settings-security' as const,
    },
    {
      key: 'integrations' as const,
      label: 'Integrations & API',
      icon: Webhook,
      badge: 'REST API',
      desc: 'API Keys, Webhooks & Connectors',
      page: 'settings-integrations' as const,
    },
    {
      key: 'backup-i18n' as const,
      label: 'Backup & Multi-Currency',
      icon: Database,
      badge: 'i18n',
      desc: 'Data Exports, Snapshots & Currencies',
      page: 'settings-backup' as const,
    },
    {
      key: 'general' as const,
      label: 'General System Settings',
      icon: Sliders,
      desc: 'Timezones, Formats & System Identity',
      page: 'settings-general' as const,
    },
  ];
  const settingsNavItems = allSettingsNavItems.filter((item) =>
    canViewPage(item.page, can),
  );

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      <div>
        <h1 className="text-xl font-bold text-primary">
          System Architecture & Settings Hub
        </h1>
        <p className="text-sm text-secondary mt-0.5">
          Enterprise configuration, notification engines, visual approval workflows, and audit security.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT SUB-SIDEBAR */}
        <aside className="lg:col-span-3 space-y-2 surface border border-base rounded-2xl p-3 shadow-sm">
          <div className="text-[11px] font-bold text-muted uppercase tracking-wider px-3 py-2">
            System Modules
          </div>

          <nav className="space-y-1">
            {settingsNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeGroup === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setActiveGroup(item.key);
                    navigate(item.page);
                  }}
                  className={`w-full flex items-start gap-3 p-3 rounded-xl text-left transition-all ${
                    isActive
                      ? 'bg-accent-50 dark:bg-accent-950/40 border border-accent-500/40 text-accent-700 dark:text-accent-300 shadow-sm'
                      : 'border border-transparent text-secondary hover:text-primary hover:bg-[rgb(var(--bg-hover))]'
                  }`}
                >
                  <div
                    className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      isActive
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'bg-[rgb(var(--bg-muted))] text-muted'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold leading-tight truncate">
                        {item.label}
                      </span>
                      {item.badge && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-accent-100 dark:bg-accent-900/50 text-accent-700 dark:text-accent-300">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-muted line-clamp-1 mt-0.5">
                      {item.desc}
                    </span>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* RIGHT MAIN CONTENT AREA */}
        <main className="lg:col-span-9 space-y-6">
          {activeGroup === 'branding' && (
            <div className="space-y-6">
              <BrandingSettingsPanel />
              <CustomDomainsSettingsPanel />
            </div>
          )}

          {activeGroup === 'notifications' && (
            <div className="space-y-6">
              <NotificationSettingsScreen />
            </div>
          )}

          {/* ================= SECURITY, 2FA & AUDIT LOG ================= */}
          {activeGroup === 'security' && (
            <div className="space-y-6">
              {securityError && <OrgErrorBanner message={securityError} />}

              <Card>
                <CardHeader className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-accent-500" />
                    <CardTitle>Authentication & Security Policies</CardTitle>
                  </div>
                  <div className="flex items-center gap-3">
                    {securitySuccess && (
                      <span className="text-xs font-medium text-success-600 dark:text-success-400 flex items-center gap-1">
                        <CheckCircle2 className="h-4 w-4" /> {securitySuccess}
                      </span>
                    )}
                    {canEditSettings && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleSaveSecurityPolicy}
                        disabled={securityLoading || securitySaving}
                      >
                        <Save className="h-3.5 w-3.5" />
                        {securitySaving ? 'Saving...' : 'Save Security Policy'}
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardBody className="space-y-4">
                  {securityLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-20 w-full rounded-xl" />
                      <Skeleton className="h-20 w-full rounded-xl" />
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="surface border border-base rounded-xl p-4 flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-primary text-sm flex items-center gap-1.5">
                              <Lock className="h-4 w-4 text-accent-500" /> Mandatory 2-Factor Authentication (2FA)
                            </div>
                            <div className="text-xs text-secondary mt-1">
                              Enforce TOTP authenticator app for tenant accounts.
                            </div>
                          </div>
                          <Toggle
                            checked={twoFactorEnabled}
                            onChange={() => setTwoFactorEnabled((v) => !v)}
                          />
                        </div>

                        <div className="surface border border-base rounded-xl p-4 flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-primary text-sm flex items-center gap-1.5">
                              <Key className="h-4 w-4 text-success-500" /> SAML 2.0 Single Sign-On (SSO)
                            </div>
                            <div className="text-xs text-secondary mt-1">
                              Allow enterprise SSO via Okta, Azure AD, or Google Workspace.
                            </div>
                          </div>
                          <Toggle
                            checked={ssoEnabled}
                            onChange={() => setSsoEnabled((v) => !v)}
                          />
                        </div>
                      </div>

                      {ssoEnabled && (
                        <div className="surface border border-base rounded-xl p-4 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-semibold text-primary">
                                Identity Provider (IdP) Configuration
                              </h4>
                              <p className="text-xs text-secondary">
                                Configure OIDC or SAML 2.0 federation. Client secrets are encrypted with AES-256 at rest.
                              </p>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => void handleSaveSsoConfig()}
                              disabled={ssoSaving}
                            >
                              {ssoSaving ? 'Saving SSO...' : 'Save SSO Config'}
                            </Button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label>Protocol</Label>
                              <Select
                                value={ssoProtocol}
                                onChange={(e) => setSsoProtocol(e.target.value as SsoProtocol)}
                              >
                                <option value="oidc">OpenID Connect (OIDC)</option>
                                <option value="saml">SAML 2.0</option>
                              </Select>
                            </div>
                            <div>
                              <Label>Provider Display Name</Label>
                              <Input
                                value={ssoProviderName}
                                onChange={(e) => setSsoProviderName(e.target.value)}
                                placeholder="e.g. Okta, Microsoft Entra ID, Google Workspace"
                              />
                            </div>
                          </div>

                          {ssoProtocol === 'oidc' ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <Label>Authorization URL</Label>
                                <Input
                                  value={ssoAuthUrl}
                                  onChange={(e) => setSsoAuthUrl(e.target.value)}
                                  placeholder="https://idp.example.com/oauth2/v1/authorize"
                                />
                              </div>
                              <div>
                                <Label>Token URL</Label>
                                <Input
                                  value={ssoTokenUrl}
                                  onChange={(e) => setSsoTokenUrl(e.target.value)}
                                  placeholder="https://idp.example.com/oauth2/v1/token"
                                />
                              </div>
                              <div>
                                <Label>Userinfo URL (Optional)</Label>
                                <Input
                                  value={ssoUserinfoUrl}
                                  onChange={(e) => setSsoUserinfoUrl(e.target.value)}
                                  placeholder="https://idp.example.com/oauth2/v1/userinfo"
                                />
                              </div>
                              <div>
                                <Label>Client ID</Label>
                                <Input
                                  value={ssoClientId}
                                  onChange={(e) => setSsoClientId(e.target.value)}
                                  placeholder="0oa..."
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <Label>
                                  Client Secret {ssoConfig?.hasClientSecret ? '(Saved — leave blank to keep)' : ''}
                                </Label>
                                <Input
                                  type="password"
                                  value={ssoClientSecret}
                                  onChange={(e) => setSsoClientSecret(e.target.value)}
                                  placeholder={ssoConfig?.hasClientSecret ? '••••••••••••' : 'Enter OIDC client secret'}
                                />
                              </div>
                              {ssoConfig?.oidcRedirectUri && (
                                <div className="sm:col-span-2 text-[11px] text-secondary font-mono bg-subtle rounded-lg px-3 py-2">
                                  Callback Redirect URI: {ssoConfig.oidcRedirectUri}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <Label>IdP SSO Entry Point URL</Label>
                                <Input
                                  value={samlEntryPoint}
                                  onChange={(e) => setSamlEntryPoint(e.target.value)}
                                  placeholder="https://idp.example.com/app/saml/sso"
                                />
                              </div>
                              <div>
                                <Label>SP / IdP Issuer Entity ID</Label>
                                <Input
                                  value={samlIssuer}
                                  onChange={(e) => setSamlIssuer(e.target.value)}
                                  placeholder="urn:monohr:sp"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <Label>IdP X.509 Certificate (PEM)</Label>
                                <textarea
                                  rows={3}
                                  value={samlCertificate}
                                  onChange={(e) => setSamlCertificate(e.target.value)}
                                  placeholder="-----BEGIN CERTIFICATE-----..."
                                  className="w-full rounded-lg border border-base bg-surface p-2.5 font-mono text-xs text-primary focus:outline-none"
                                />
                              </div>
                              {ssoConfig?.samlAcsUrl && (
                                <div className="sm:col-span-2 text-[11px] text-secondary font-mono bg-subtle rounded-lg px-3 py-2">
                                  ACS Callback URL: {ssoConfig.samlAcsUrl}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-base">
                        <div>
                          <div className="flex items-center justify-between mb-1 text-xs">
                            <Label>Session Inactivity Timeout</Label>
                            <span className="font-bold text-primary">
                              {sessionTimeout} mins
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={240}
                            step={5}
                            value={sessionTimeout}
                            onChange={(e) =>
                              setSessionTimeout(parseInt(e.target.value, 10) || 30)
                            }
                            className="w-full accent-accent-600"
                          />
                        </div>

                        <div>
                          <Label>API Rate Limit (Req/Min/IP)</Label>
                          <Input
                            type="number"
                            min={10}
                            max={10000}
                            value={rateLimit}
                            onChange={(e) =>
                              setRateLimit(parseInt(e.target.value, 10) || 60)
                            }
                          />
                        </div>

                        <div>
                          <Label>Minimum Password Length</Label>
                          <Input
                            type="number"
                            min={8}
                            max={64}
                            value={passwordMinLength}
                            onChange={(e) =>
                              setPasswordMinLength(
                                parseInt(e.target.value, 10) || 8,
                              )
                            }
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-6 pt-2 text-xs text-secondary">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={requireSpecialChar}
                            onChange={(e) => setRequireSpecialChar(e.target.checked)}
                          />
                          Require special character in passwords
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={requireNumbers}
                            onChange={(e) => setRequireNumbers(e.target.checked)}
                          />
                          Require numeric digit in passwords
                        </label>
                      </div>
                    </>
                  )}
                </CardBody>
              </Card>

              <SupportAccessSettingsPanel />

              {/* Login History Table */}
              <Card>
                <CardHeader>
                  <CardTitle>Recent Authentication Audit Log</CardTitle>
                </CardHeader>
                <CardBody className="p-0">
                  {securityLoading ? (
                    <div className="p-5">
                      <Skeleton className="h-32 w-full" />
                    </div>
                  ) : loginHistory.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        icon={ShieldCheck}
                        title="No Authentication Events Recorded"
                        description="Login and password audit events for this tenant will appear here as users sign in."
                        compact
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-[rgb(var(--bg-muted))] border-b border-base text-xs">
                          <tr>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              User Account
                            </th>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              IP Address
                            </th>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              Device / User Agent
                            </th>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              Timestamp
                            </th>
                            <th className="text-right px-5 py-2.5 font-semibold text-secondary">
                              Event
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[rgb(var(--border-base))] text-xs">
                          {loginHistory.map((lh) => (
                            <tr key={lh.id} className="hover:bg-[rgb(var(--bg-hover))]">
                              <td className="px-5 py-3 font-semibold text-primary">
                                {lh.userEmail}
                              </td>
                              <td className="px-5 py-3 text-secondary font-mono">
                                {lh.ipAddress || '—'}
                              </td>
                              <td className="px-5 py-3 text-muted">
                                {lh.device || 'Web Client'}
                              </td>
                              <td className="px-5 py-3 font-mono text-muted">
                                {new Date(lh.timestamp).toLocaleString()}
                              </td>
                              <td className="px-5 py-3 text-right">
                                <Badge
                                  tone={lh.status === 'Success' ? 'success' : 'neutral'}
                                  dot
                                >
                                  {lh.action}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardBody>
              </Card>

              {canViewAuditLog && (
                <Card>
                  <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-sm font-semibold text-primary">
                        Audit log
                      </div>
                      <p className="text-xs text-secondary mt-0.5">
                        Search every recorded change by module, user, date range or record ID.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => navigate('audit-log')}
                    >
                      Open audit log <ArrowRight className="h-4 w-4" />
                    </Button>
                  </CardBody>
                </Card>
              )}
            </div>
          )}

          {/* ================= INTEGRATIONS & API ================= */}
          {activeGroup === 'integrations' && (
            <div className="space-y-6">
              <ApiAccessSettingsPanel />

              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle>Google Calendar &amp; Microsoft Outlook Sync</CardTitle>
                    <p className="text-xs text-secondary mt-0.5">
                      Subscribe to live approved leaves, public holidays, and shift rosters via signed RFC 5545 iCal (.ics) feeds.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={calendarScope}
                      onChange={(e) =>
                        setCalendarScope(e.target.value as 'company' | 'personal')
                      }
                    >
                      <option value="company">Company-wide Feed</option>
                      <option value="personal">My Personal Feed</option>
                    </Select>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleDownloadIcs()}
                      disabled={calendarBusy || !companyId}
                    >
                      {calendarBusy ? 'Exporting...' : 'Download .ICS'}
                    </Button>
                  </div>
                </CardHeader>
                {calendarLinks && (
                  <CardBody className="space-y-3">
                    <div className="text-xs font-mono bg-subtle rounded-lg px-3 py-2 break-all text-secondary">
                      {calendarLinks.icsUrl}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={calendarLinks.googleCalendarSubscribeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-base bg-surface px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
                      >
                        Add to Google Calendar
                      </a>
                      <a
                        href={calendarLinks.outlookSubscribeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-base bg-surface px-3 py-1.5 text-xs font-medium text-primary hover:bg-subtle"
                      >
                        Add to Microsoft Outlook
                      </a>
                    </div>
                  </CardBody>
                )}
              </Card>

              {connectorsError && <OrgErrorBanner message={connectorsError} />}

              <div>
                <h3 className="text-sm font-bold text-primary mb-3">
                  Enterprise Connectors & Ecosystem
                </h3>
                {connectorsLoading ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {[1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-40 w-full rounded-xl" />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {connectors.map((c) => (
                      <Card
                        key={c.key}
                        className="hover:shadow-card-hover transition-shadow flex flex-col justify-between"
                      >
                        <CardHeader className="pb-2 flex items-start justify-between">
                          <div>
                            <CardTitle className="text-sm font-bold">
                              {c.name}
                            </CardTitle>
                            <span className="text-[11px] text-muted">
                              {c.category}
                            </span>
                          </div>
                          <Badge
                            tone={c.connected ? 'success' : 'neutral'}
                            dot={c.connected}
                          >
                            {c.connected ? 'Connected' : 'Not Connected'}
                          </Badge>
                        </CardHeader>
                        <CardBody className="pt-0 space-y-3 flex-1 flex flex-col justify-between">
                          <p className="text-xs text-secondary">{c.description}</p>
                          <div className="flex items-center justify-between pt-2 border-t border-base text-xs">
                            <span className="text-muted">{c.syncFrequency}</span>
                            {canEditSettings && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => openConnectorModal(c)}
                              >
                                Configure
                              </Button>
                            )}
                          </div>
                        </CardBody>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= BACKUP & MULTI-CURRENCY / I18N ================= */}
          {activeGroup === 'backup-i18n' && (
            <div className="space-y-6">
              {backupsError && <OrgErrorBanner message={backupsError} />}

              <Card>
                <CardHeader className="flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <CardTitle>Tenant Data Exports & Snapshot Status</CardTitle>
                    <p className="text-xs text-secondary mt-0.5">
                      {latestBackup?.completedAt
                        ? `Latest platform encrypted snapshot: ${new Date(
                            latestBackup.completedAt,
                          ).toLocaleString()} (${formatBytes(latestBackup.sizeBytes)})`
                        : 'Request audited tenant archive exports for compliance and disaster recovery.'}
                    </p>
                  </div>
                  {canEditSettings && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleRequestExport}
                      disabled={exportRunning || backupsLoading}
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      {exportRunning ? 'Requesting...' : 'Request Data Export'}
                    </Button>
                  )}
                </CardHeader>
                <CardBody className="p-0">
                  {backupsLoading ? (
                    <div className="p-5">
                      <Skeleton className="h-32 w-full" />
                    </div>
                  ) : exportsList.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        icon={Database}
                        title="No Export Requests Yet"
                        description="Request an encrypted tenant data export above to generate a downloadable archive."
                        compact
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-[rgb(var(--bg-muted))] border-b border-base text-xs">
                          <tr>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              Request / Reason
                            </th>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              Requested By
                            </th>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              Size
                            </th>
                            <th className="text-left px-5 py-2.5 font-semibold text-secondary">
                              Created
                            </th>
                            <th className="text-right px-5 py-2.5 font-semibold text-secondary">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[rgb(var(--border-base))] text-xs">
                          {exportsList.map((exp) => (
                            <tr
                              key={exp.id}
                              className="hover:bg-[rgb(var(--bg-hover))]"
                            >
                              <td className="px-5 py-3 text-primary font-medium">
                                {exp.reason}
                              </td>
                              <td className="px-5 py-3 text-secondary">
                                {exp.requestedByName || '—'}
                              </td>
                              <td className="px-5 py-3 font-semibold text-primary">
                                {formatBytes(exp.archiveSizeBytes)}
                              </td>
                              <td className="px-5 py-3 text-muted">
                                {new Date(exp.createdAt).toLocaleString()}
                              </td>
                              <td className="px-5 py-3 text-right">
                                <Badge
                                  tone={
                                    exp.status === 'completed'
                                      ? 'success'
                                      : exp.status === 'failed' ||
                                          exp.status === 'rejected'
                                        ? 'error'
                                        : 'warning'
                                  }
                                  dot
                                >
                                  {exp.status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardBody>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Coins className="h-4 w-4 text-accent-500" /> Currency &amp; Exchange Rates
                    </CardTitle>
                  </CardHeader>
                  <CardBody className="space-y-3">
                    <p className="text-xs text-secondary">
                      Payroll base currency per company and effective-dated exchange rates.
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate('settings-currency')}
                    >
                      Manage currencies &amp; rates
                    </Button>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Globe className="h-4 w-4 text-success-500" /> Localization
                    </CardTitle>
                  </CardHeader>
                  <CardBody className="space-y-3">
                    <p className="text-xs text-secondary">
                      Default language (English or বাংলা), time zone, and date and number formats per company and branch.
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate('settings-localization')}
                    >
                      Manage localization
                    </Button>
                  </CardBody>
                </Card>
              </div>
            </div>
          )}

          {/* ================= GENERAL SYSTEM SETTINGS ================= */}
          {activeGroup === 'general' && (
            <Card>
              <CardHeader>
                <CardTitle>System Identity & Global Formatting</CardTitle>
              </CardHeader>
              <CardBody className="space-y-4">
                {generalSuccess && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{generalSuccess}</span>
                  </div>
                )}
                {generalError && (
                  <div className="rounded-xl border border-error-200 bg-error-50 dark:bg-error-950/40 p-3.5 text-sm text-error-800 dark:text-error-200 flex items-center gap-2.5">
                    <AlertTriangle className="h-5 w-5 text-error-600 dark:text-error-400 shrink-0" />
                    <span>{generalError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="system-identity-name">
                      Organization / System Name
                    </Label>
                    <Input
                      id="system-identity-name"
                      value={orgNameInput}
                      onChange={(e) => setOrgNameInput(e.target.value)}
                      placeholder="e.g. My Organization"
                    />
                    <p className="text-[11px] text-secondary mt-1">
                      Updates the organization & company brand displayed in sidebar, topbar, and reports.
                    </p>
                  </div>
                  <div>
                    <Label>Default System Timezone</Label>
                    <Select
                      value={timezoneInput}
                      onChange={(e) => setTimezoneInput(e.target.value)}
                    >
                      <option value="Asia/Dhaka">
                        Dhaka / Bangladesh Standard Time - GMT+06:00
                      </option>
                      <option value="Australia/Sydney">
                        Sydney / AEST - GMT+10:00
                      </option>
                      <option value="Europe/London">London / GMT</option>
                      <option value="America/New_York">
                        Eastern Time (US & Canada)
                      </option>
                      <option value="America/Los_Angeles">
                        Pacific Time (US & Canada)
                      </option>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Date Format</Label>
                    <Select
                      value={dateFormatInput}
                      onChange={(e) => setDateFormatInput(e.target.value)}
                    >
                      <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                    </Select>
                  </div>
                  <div>
                    <Label>Number & Currency Format</Label>
                    <Select
                      value={numberFormatInput}
                      onChange={(e) => setNumberFormatInput(e.target.value)}
                    >
                      <option value="1,234.56">1,234.56 (Standard)</option>
                      <option value="1.234,56">1.234,56 (European)</option>
                    </Select>
                  </div>
                </div>

                <div className="pt-4 border-t border-base flex justify-end">
                  <Button
                    variant="primary"
                    disabled={generalSaving || !orgNameInput.trim()}
                    onClick={async () => {
                      setGeneralSaving(true);
                      setGeneralError(null);
                      setGeneralSuccess(null);
                      try {
                        await updateCurrentTenant({ name: orgNameInput.trim() });
                        if (companyId) {
                          await updateCompany(companyId, {
                            name: orgNameInput.trim(),
                            timezone: timezoneInput,
                            dateFormat: dateFormatInput,
                            numberFormat: numberFormatInput,
                          });
                        }
                        await refreshMemberships();
                        await refreshCompany();
                        setGeneralSuccess(
                          'Organization and System preferences updated successfully!',
                        );
                        setTimeout(() => setGeneralSuccess(null), 5000);
                      } catch (err) {
                        setGeneralError(
                          err instanceof ApiError
                            ? err.message
                            : 'Failed to update system identity',
                        );
                      } finally {
                        setGeneralSaving(false);
                      }
                    }}
                  >
                    <Check className="h-4 w-4" />
                    {generalSaving ? 'Saving…' : 'Save System Preferences'}
                  </Button>
                </div>
              </CardBody>
            </Card>
          )}
        </main>
      </div>

      {/* Connector Configuration Modal */}
      <Modal
        open={Boolean(editingConnector)}
        onClose={() => setEditingConnector(null)}
        title={
          editingConnector
            ? `Configure ${editingConnector.name}`
            : 'Configure Connector'
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setEditingConnector(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleSaveConnector}
              disabled={connectorSaving}
            >
              {connectorSaving ? 'Saving...' : 'Save Connector'}
            </Button>
          </>
        }
      >
        {editingConnector && (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-xl border border-base">
              <div>
                <div className="text-sm font-semibold text-primary">
                  Enable Integration
                </div>
                <div className="text-xs text-secondary">
                  Activate synchronization for {editingConnector.name}
                </div>
              </div>
              <Toggle
                checked={connectorConnected}
                onChange={() => setConnectorConnected((v) => !v)}
              />
            </div>

            <div>
              <Label>Sync Frequency</Label>
              <Select
                value={connectorSyncFreq}
                onChange={(e) => setConnectorSyncFreq(e.target.value)}
              >
                <option value="Real-time">Real-time</option>
                <option value="Hourly">Hourly</option>
                <option value="Daily">Daily</option>
                <option value="Per Payroll Run">Per Payroll Run</option>
                <option value="Event-driven">Event-driven</option>
              </Select>
            </div>

            <div>
              <Label>
                Webhook / Endpoint URL{' '}
                {editingConnector.webhookUrlMasked
                  ? `(Current: ${editingConnector.webhookUrlMasked})`
                  : '(Optional)'}
              </Label>
              <Input
                type="password"
                autoComplete="new-password"
                value={connectorWebhookUrl}
                onChange={(e) => setConnectorWebhookUrl(e.target.value)}
                placeholder={
                  editingConnector.webhookUrlMasked
                    ? 'Leave blank to keep existing encrypted URL'
                    : 'https://hooks.example.com/...'
                }
              />
              <p className="text-[11px] text-muted mt-1">
                Stored encrypted at rest (AES-256) and masked when viewed.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
