import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { TenantBrandingView, TenantMembershipView } from '@hrm/shared-types';
import {
  applyPortalAuthBundle,
  listPortalTenants,
  switchPortalTenant,
} from '@hrm/portal-ui';
import { useAuth } from '@hrm/portal-ui';
import { getPublicTenantBranding } from '@/lib/branding-domains-api';
import { ApiError } from '@/lib/tenant-api-client';

function parseHexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixRgb(
  base: [number, number, number],
  target: [number, number, number],
  weight: number,
): string {
  const r = Math.round(base[0] * (1 - weight) + target[0] * weight);
  const g = Math.round(base[1] * (1 - weight) + target[1] * weight);
  const b = Math.round(base[2] * (1 - weight) + target[2] * weight);
  return `${r} ${g} ${b}`;
}

function applyTenantBrandingToDom(branding: TenantBrandingView | null) {
  if (typeof document === 'undefined' || !branding) return;
  const root = document.documentElement;
  const primary = branding.primaryColor ? parseHexToRgb(branding.primaryColor) : null;
  const secondary = branding.secondaryColor ? parseHexToRgb(branding.secondaryColor) : null;

  if (primary) {
    const white: [number, number, number] = [255, 255, 255];
    const black: [number, number, number] = [10, 15, 30];
    root.style.setProperty('--accent-50', mixRgb(primary, white, 0.92));
    root.style.setProperty('--accent-100', mixRgb(primary, white, 0.84));
    root.style.setProperty('--accent-200', mixRgb(primary, white, 0.68));
    root.style.setProperty('--accent-300', mixRgb(primary, white, 0.48));
    root.style.setProperty('--accent-400', mixRgb(primary, white, 0.25));
    root.style.setProperty('--accent-500', mixRgb(primary, white, 0.1));
    root.style.setProperty('--accent-600', `${primary[0]} ${primary[1]} ${primary[2]}`);
    root.style.setProperty(
      '--accent-700',
      secondary ? `${secondary[0]} ${secondary[1]} ${secondary[2]}` : mixRgb(primary, black, 0.15),
    );
    root.style.setProperty('--accent-800', mixRgb(secondary ?? primary, black, 0.25));
    root.style.setProperty('--accent-900', mixRgb(secondary ?? primary, black, 0.4));
    root.style.setProperty('--accent-950', mixRgb(secondary ?? primary, black, 0.6));
  }

  if (branding.faviconUrl) {
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = branding.faviconUrl;
  }

  if (branding.appTitle) {
    document.title = branding.appTitle;
  }
}

const COMPANY_KEY = 'hrm_selected_company_id';

interface TenantContextValue {
  memberships: TenantMembershipView[];
  current: TenantMembershipView | null;
  branding: TenantBrandingView | null;
  loading: boolean;
  switching: boolean;
  error: string | null;
  sessionVersion: number;
  /** Changes whenever the active organization session changes; key tenant-scoped state on it. */
  tenantKey: string;
  switchOrganization: (tenantId: string) => Promise<void>;
  refreshMemberships: () => Promise<void>;
  refreshBranding: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

export function TenantProvider({ children }: { children: ReactNode }) {
  const { user, refreshSession } = useAuth();
  const [memberships, setMemberships] = useState<TenantMembershipView[]>([]);
  const [branding, setBranding] = useState<TenantBrandingView | null>(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionVersion, setSessionVersion] = useState(0);

  const membershipsRef = useRef<TenantMembershipView[]>([]);
  membershipsRef.current = memberships;

  const activeSubdomain = useMemo(() => {
    const active =
      memberships.find((m) => m.tenantId === user?.tenantId) ??
      memberships.find((m) => m.isCurrent) ??
      null;
    return active?.subdomain;
  }, [memberships, user?.tenantId]);

  const refreshBranding = useCallback(async () => {
    if (!user?.tenantId) {
      setBranding(null);
      return;
    }
    try {
      const currentMemberships = membershipsRef.current;
      const active =
        currentMemberships.find((m) => m.tenantId === user.tenantId) ??
        currentMemberships.find((m) => m.isCurrent) ??
        null;
      const resolved = await getPublicTenantBranding(active?.subdomain);
      const view: TenantBrandingView = {
        tenantId: resolved.tenantId,
        logoUrl: resolved.branding.logoUrl,
        faviconUrl: resolved.branding.faviconUrl,
        primaryColor: resolved.branding.primaryColor,
        secondaryColor: resolved.branding.secondaryColor,
        appTitle: resolved.branding.appTitle,
        emailSenderName: resolved.branding.emailSenderName,
        emailSenderAddress: resolved.branding.emailSenderAddress,
        showPoweredBy: resolved.branding.showPoweredBy,
        updatedAt: null,
      };
      setBranding(view);
      applyTenantBrandingToDom(view);
    } catch {
      // Non-fatal if endpoint unavailable
    }
  }, [user?.tenantId]);

  const refreshMemberships = useCallback(async () => {
    if (!user) {
      setMemberships([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await listPortalTenants('admin');
      setMemberships(list);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to load organizations';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.tenantId]);

  useEffect(() => {
    void refreshMemberships();
  }, [refreshMemberships, sessionVersion]);

  useEffect(() => {
    void refreshBranding();
  }, [refreshBranding, activeSubdomain, sessionVersion]);

  const switchOrganization = useCallback(
    async (tenantId: string) => {
      if (switching || user?.tenantId === tenantId) return;
      setSwitching(true);
      setError(null);
      try {
        const bundle = await switchPortalTenant('admin', tenantId);
        applyPortalAuthBundle('admin', bundle);
        refreshSession();
        localStorage.removeItem(COMPANY_KEY);
        setSessionVersion((v) => v + 1);
        await refreshMemberships();
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Failed to switch organization';
        setError(message);
        throw err;
      } finally {
        setSwitching(false);
      }
    },
    [refreshMemberships, refreshSession, switching, user?.tenantId],
  );

  const current = useMemo(
    () =>
      memberships.find((m) => m.tenantId === user?.tenantId) ??
      memberships.find((m) => m.isCurrent) ??
      null,
    [memberships, user?.tenantId],
  );

  const tenantKey = `${user?.tenantId ?? 'none'}:${sessionVersion}`;

  const value = useMemo(
    () => ({
      memberships,
      current,
      branding,
      loading,
      switching,
      error,
      sessionVersion,
      tenantKey,
      switchOrganization,
      refreshMemberships,
      refreshBranding,
    }),
    [
      memberships,
      current,
      branding,
      loading,
      switching,
      error,
      sessionVersion,
      tenantKey,
      switchOrganization,
      refreshMemberships,
      refreshBranding,
    ],
  );

  return (
    <TenantContext.Provider value={value}>{children}</TenantContext.Provider>
  );
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used within TenantProvider');
  }
  return ctx;
}
