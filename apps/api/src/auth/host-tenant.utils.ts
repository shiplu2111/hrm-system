const RESERVED_SUBDOMAINS = new Set(['app', 'api', 'platform', 'admin', 'www']);

function extractBaseDomain(urlValue?: string): string | null {
  if (!urlValue) return null;
  try {
    const hostname = new URL(urlValue).hostname.toLowerCase();
    const parts = hostname.split('.').filter(Boolean);
    if (parts.length < 2) return null;
    return parts.slice(-2).join('.');
  } catch {
    return null;
  }
}

function getKnownPortalBaseDomains(): string[] {
  const domains = new Set<string>(['monohr.io', 'cmsnbd.com']);
  for (const envVar of [
    process.env.APP_PORTAL_URL,
    process.env.WEBSITE_URL,
    process.env.PLATFORM_URL,
    process.env.ADMIN_URL,
  ]) {
    const base = extractBaseDomain(envVar);
    if (base && base !== 'localhost' && !/^\d+\.\d+$/.test(base)) {
      domains.add(base);
    }
  }
  return Array.from(domains);
}

/**
 * Classifies an incoming Host / X-Forwarded-Host header as either a wildcard tenant
 * subdomain (`{ tenantSubdomain }`), an external white-label custom domain
 * (`{ customDomain }`), or a shared/local host (`{}`).
 */
export function resolveTenantFromHostHeader(rawHost?: string): {
  tenantSubdomain?: string;
  customDomain?: string;
} {
  if (!rawHost) return {};
  const host = rawHost.split(',')[0].split(':')[0].trim().toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return {};
  }

  for (const baseDomain of getKnownPortalBaseDomains()) {
    if (host === baseDomain) {
      return {};
    }
    const suffix = `.${baseDomain}`;
    if (host.endsWith(suffix)) {
      const prefix = host.slice(0, -suffix.length);
      if (!prefix || prefix.includes('.') || RESERVED_SUBDOMAINS.has(prefix)) {
        return {};
      }
      return { tenantSubdomain: prefix };
    }
  }

  return { customDomain: host };
}
