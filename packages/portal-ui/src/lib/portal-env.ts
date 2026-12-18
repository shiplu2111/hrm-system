const RESERVED_HOST_PREFIXES = new Set(['app', 'api', 'platform', 'admin', 'www', 'cname']);
const PLATFORM_BASE_DOMAINS = ['monohr.io', 'monobd.io', 'localhost'];

/**
 * Returns true when running in a production bundle/environment.
 * Supports explicit `VITE_APP_ENV` overrides while defaulting to Vite's build mode (`import.meta.env.PROD`).
 */
export function isProductionMode(): boolean {
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | boolean | undefined> }
  ).env;
  const explicit =
    typeof metaEnv?.VITE_APP_ENV === 'string'
      ? metaEnv.VITE_APP_ENV.trim().toLowerCase()
      : '';
  if (explicit === 'production') return true;
  if (explicit === 'development') return false;
  return Boolean(metaEnv?.PROD);
}

/**
 * Extracts a tenant subdomain from wildcard platform hosts such as `demo.monohr.io` or `acme.monobd.io`.
 * Returns `null` for localhost, raw IP addresses, apex domains, external custom domains (e.g. `hr.bazarjai.com`),
 * and reserved prefixes (`app`, `platform`, etc.).
 */
export function extractTenantSubdomainFromHost(hostname?: string): string | null {
  const raw =
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const host = raw.trim().toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return null;
  }

  const matchedBase = PLATFORM_BASE_DOMAINS.find(
    (base) => host === base || host.endsWith(`.${base}`),
  );
  if (!matchedBase) {
    return null;
  }

  const prefix = host.slice(0, -(matchedBase.length + 1));
  if (!prefix || prefix.includes('.')) {
    return null;
  }

  if (RESERVED_HOST_PREFIXES.has(prefix)) {
    return null;
  }

  return prefix;
}
