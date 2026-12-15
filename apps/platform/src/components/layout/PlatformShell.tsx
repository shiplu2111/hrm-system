import { useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { PlatformUserView } from '@hrm/shared-types';
import {
  PLATFORM_NAV_GROUPS,
  type NavItem,
  type PlatformViewKey,
} from '@/config/navigation';
import { usePermissions } from '@/hooks/usePermission';
import {
  getPlatformViewPath,
  PLATFORM_NAVIGATE_EVENT,
  resolvePlatformViewFromLocation,
} from '@/lib/platform-navigation';
import { PlatformTopStrip } from './PlatformTopStrip';
import { PlatformHeader } from './PlatformHeader';
import { PlatformSidebar } from './PlatformSidebar';
import { ComingSoonPlaceholder } from '../ui/ComingSoonPlaceholder';

// Page components
import { PlatformDashboardPage } from '@/pages/platform/PlatformDashboardPage';
import { TenantsPage } from '@/pages/platform/TenantsPage';
import { SandboxTenantsPage } from '@/pages/platform/SandboxTenantsPage';
import { SystemHealthPage } from '@/pages/platform/SystemHealthPage';
import { QueueInspectorPage } from '@/pages/platform/QueueInspectorPage';
import { UsageStoragePage } from '@/pages/platform/UsageStoragePage';
import { TenantIsolationPage } from '@/pages/platform/TenantIsolationPage';
import { BrandingDomainsPage } from '@/pages/platform/BrandingDomainsPage';
import { PlatformBillingPage } from '@/pages/platform/PlatformBillingPage';
import { RevenueReportPage } from '@/pages/platform/RevenueReportPage';
import { CountryCompliancePage } from '@/pages/platform/CountryCompliancePage';
import { ComplianceCalendarPage } from '@/pages/platform/ComplianceCalendarPage';
import { RuleApprovalsInboxPage } from '@/pages/platform/RuleApprovalsInboxPage';
import { RuleSandboxPage } from '@/pages/platform/RuleSandboxPage';
import { PlatformDefaultTemplatesPage } from '@/pages/platform/PlatformDefaultTemplatesPage';
import { PlatformExchangeRatesPage } from '@/pages/platform/PlatformExchangeRatesPage';
import { PlatformLanguagePacksPage } from '@/pages/platform/PlatformLanguagePacksPage';
import { FeatureFlagsPage } from '@/pages/platform/FeatureFlagsPage';
import { PlatformAuditPage } from '@/pages/platform/PlatformAuditPage';
import { SupportTicketsPage } from '@/pages/platform/SupportTicketsPage';
import { GlobalKnowledgeBasePage } from '@/pages/platform/GlobalKnowledgeBasePage';
import { ApiAppsAndKeysPage } from '@/pages/platform/ApiAppsAndKeysPage';
import { WebhookMonitorPage } from '@/pages/platform/WebhookMonitorPage';
import { PlatformBackupsCompliancePage } from '@/pages/platform/PlatformBackupsCompliancePage';
import { PlatformUsersPage } from '@/pages/platform/PlatformUsersPage';
import { PlatformSettingsPage } from '@/pages/platform/PlatformSettingsPage';
import { PlatformMaintenancePage } from '@/pages/platform/PlatformMaintenancePage';
import { PlatformAnnouncementsPage } from '@/pages/platform/PlatformAnnouncementsPage';
import { PlatformDemoRequestsPage } from '@/pages/platform/PlatformDemoRequestsPage';
import { PlatformLeadsPage } from '@/pages/platform/PlatformLeadsPage';
import { MyAccountPage } from '@/pages/platform/MyAccountPage';
import { SupportSessionsLogPage } from '@/pages/platform/SupportSessionsLogPage';
import { ContentDashboardPage } from '@/pages/platform/ContentDashboardPage';
import { CmsPagesPage } from '@/pages/platform/CmsPagesPage';
import { BlogManagementPage } from '@/pages/platform/BlogManagementPage';
import { ChangelogManagementPage } from '@/pages/platform/ChangelogManagementPage';
import { CareersManagementPage } from '@/pages/platform/CareersManagementPage';
import { FaqLibraryPage } from '@/pages/platform/FaqLibraryPage';
import { MediaLibraryPage } from '@/pages/platform/MediaLibraryPage';
import { NavigationMenusPage } from '@/pages/platform/NavigationMenusPage';
import { RedirectsPage } from '@/pages/platform/RedirectsPage';
import { SiteSettingsPage } from '@/pages/platform/SiteSettingsPage';
import { CustomPageBuilder } from '@/components/cms/CustomPageBuilderModal';

interface PlatformShellProps {
  currentUser: PlatformUserView | null;
  onLogout: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onProfileUpdated?: (user: PlatformUserView) => void;
}

export function PlatformShell({
  currentUser,
  onLogout,
  theme,
  onToggleTheme,
  onProfileUpdated,
}: PlatformShellProps) {
  const [currentView, setCurrentView] = useState<PlatformViewKey>(() =>
    resolvePlatformViewFromLocation(),
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { can } = usePermissions();

  // Flat lookup of all navigation items
  const allNavItems = useMemo(() => {
    const map = new Map<PlatformViewKey, NavItem>();
    for (const group of PLATFORM_NAV_GROUPS) {
      for (const item of group.items) {
        map.set(item.key, item);
      }
    }
    return map;
  }, []);

  // Listen for browser history popstate and programmatic navigation events
  useEffect(() => {
    const handlePopState = () => {
      setCurrentView(resolvePlatformViewFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    const handleNavEvent = (e: CustomEvent<PlatformViewKey>) => {
      if (e.detail && allNavItems.has(e.detail)) {
        setCurrentView(e.detail);
        const currentSlug = window.location.pathname.replace(/^\/+|\/+$/g, '');
        const expectedSlug = e.detail === 'dashboard' ? '' : e.detail;
        if (currentSlug !== expectedSlug) {
          window.history.pushState(
            { view: e.detail },
            '',
            getPlatformViewPath(e.detail),
          );
        }
      }
    };
    window.addEventListener(PLATFORM_NAVIGATE_EVENT, handleNavEvent as EventListener);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener(PLATFORM_NAVIGATE_EVENT, handleNavEvent as EventListener);
    };
  }, [allNavItems]);

  const selectView = (view: PlatformViewKey) => {
    setCurrentView(view);
    const targetPath = getPlatformViewPath(view);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== targetPath || window.location.hash) {
      window.history.pushState({ view }, '', targetPath);
    }
  };

  const activeItem = allNavItems.get(currentView);

  const isLeadsRoute = currentView === 'leads' || currentView === 'demo-requests';
  const isRoleAllowedForLeads = ['Platform Owner', 'Platform Admin', 'Sales'].includes(
    currentUser?.roleName || '',
  );

  const isAccessDenied =
    (activeItem?.permission &&
      !can(activeItem.permission.module, activeItem.permission.action)) ||
    (isLeadsRoute && !isRoleAllowedForLeads);

  const renderContent = () => {
    if (isAccessDenied) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[480px] text-center p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm max-w-xl mx-auto my-12">
          <div className="h-14 w-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 mb-4">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
            Access Restricted
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            Your platform role (<span className="font-semibold text-amber-500">{currentUser?.roleName || 'Operator'}</span>) does not have sufficient permissions to view the <span className="font-semibold">{activeItem?.label}</span> module. Contact a Platform Owner if you need access.
          </p>
          <button
            type="button"
            onClick={() => selectView('dashboard')}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-600 text-white dark:text-slate-950 rounded-xl text-sm font-semibold transition"
          >
            Return to Dashboard
          </button>
        </div>
      );
    }

    // If it's explicitly flagged as placeholder or not yet filled
    if (activeItem?.isPlaceholder) {
      return (
        <ComingSoonPlaceholder
          item={activeItem}
          onNavigateHome={() => selectView('dashboard')}
        />
      );
    }

    switch (currentView) {
      case 'dashboard':
        return <PlatformDashboardPage onOpenTenants={() => selectView('tenants')} />;
      case 'system-health':
        return <SystemHealthPage />;
      case 'queue-inspector':
        return <QueueInspectorPage />;
      case 'usage-storage':
        return (
          <UsageStoragePage
            onNavigateToTenant={(tenantId) => {
              localStorage.setItem('hrm_platform_target_tenant', tenantId);
              selectView('tenants');
            }}
          />
        );
      case 'tenants':
        return <TenantsPage initialView="list" />;
      case 'sandbox-tenants':
        return <SandboxTenantsPage />;
      case 'tenant-provisioning':
        return <TenantsPage initialView="create" />;
      case 'tenant-isolation':
        return <TenantIsolationPage />;
      case 'branding-domains':
        return <BrandingDomainsPage />;
      case 'cms-dashboard':
        return <ContentDashboardPage />;
      case 'cms-pages':
        return <CmsPagesPage />;
      case 'cms-blog':
        return <BlogManagementPage />;
      case 'cms-changelog':
        return <ChangelogManagementPage />;
      case 'cms-careers':
        return <CareersManagementPage />;
      case 'cms-faqs':
        return <FaqLibraryPage />;
      case 'cms-media':
        return <MediaLibraryPage />;
      case 'cms-menus':
        return <NavigationMenusPage />;
      case 'cms-redirects':
        return <RedirectsPage />;
      case 'cms-site-settings':
        return <SiteSettingsPage />;
      case 'cms-create-page':
        return (
          <CustomPageBuilder
            mode="create"
            isStandalonePage
            onCreated={() => {
              selectView('cms-pages');
            }}
          />
        );
      case 'billing':
        return <PlatformBillingPage />;
      case 'billing-invoices':
        return <RevenueReportPage />;
      case 'leads':
        return <PlatformLeadsPage />;
      case 'demo-requests':
        return <PlatformDemoRequestsPage />;
      case 'country-compliance':
        return <CountryCompliancePage />;
      case 'compliance-calendar':
        return <ComplianceCalendarPage />;
      case 'rule-approvals':
        return <RuleApprovalsInboxPage />;
      case 'rule-sandbox':
        return <RuleSandboxPage />;
      case 'provisioning-templates':
        return <PlatformDefaultTemplatesPage />;
      case 'exchange-rates':
        return <PlatformExchangeRatesPage />;
      case 'feature-flags':
        return <FeatureFlagsPage />;
      case 'platform-audit':
        return <PlatformAuditPage />;
      case 'support-tickets':
        return <SupportTicketsPage />;
      case 'global-kb':
        return <GlobalKnowledgeBasePage />;
      case 'api-registry':
        return <ApiAppsAndKeysPage />;
      case 'webhook-monitor':
        return <WebhookMonitorPage />;
      case 'backups-compliance':
        return <PlatformBackupsCompliancePage />;
      case 'support-sessions':
        return <SupportSessionsLogPage />;
      case 'platform-users':
        return <PlatformUsersPage />;
      case 'language-packs':
        return <PlatformLanguagePacksPage />;
      case 'platform-settings':
        return <PlatformSettingsPage />;
      case 'system-notifications':
        return <PlatformMaintenancePage />;
      case 'platform-announcements':
        return <PlatformAnnouncementsPage />;
      case 'my-account':
        return <MyAccountPage currentUser={currentUser} onProfileUpdated={onProfileUpdated} />;
      default:
        return (
          <ComingSoonPlaceholder
            item={
              activeItem ?? {
                key: currentView,
                label: 'Module',
                description: 'This platform module is under active construction.',
                icon: () => null,
              }
            }
            onNavigateHome={() => selectView('dashboard')}
          />
        );
    }
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 1. Unmistakable colored top strip (visual cue) */}
      <PlatformTopStrip />

      {/* 2. Top Header */}
      <PlatformHeader
        currentUser={currentUser}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onLogout={onLogout}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onNavigateToAccount={() => selectView('my-account')}
      />

      {/* 3. Main Workspace Area: Left Sidebar + Content Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <PlatformSidebar
          currentView={currentView}
          onSelectView={selectView}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          currentUser={currentUser}
          onLogout={onLogout}
        />

        {/* Content Area */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4 lg:p-6 xl:p-8 bg-slate-100 dark:bg-slate-950">
          <div className="max-w-[1600px] mx-auto">
            {renderContent()}
          </div>
        </main>
      </div>
    </div>
  );
}
