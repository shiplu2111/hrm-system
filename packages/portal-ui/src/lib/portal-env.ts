const RESERVED_HOST_PREFIXES = new Set(['app', 'api', 'platform', 'admin', 'www']);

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
 * Extracts a tenant subdomain from wildcard hosts such as `demo.monohr.io` or `acme.cmsnbd.com`.
 * Returns `null` for localhost, raw IP addresses, apex domains, and reserved prefixes (`app`, `platform`, etc.).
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

  const parts = host.split('.').filter(Boolean);
  if (parts.length < 3) {
    return null;
  }

  const candidate = parts[0];
  if (!candidate || RESERVED_HOST_PREFIXES.has(candidate)) {
    return null;
  }

  return candidate;
}
