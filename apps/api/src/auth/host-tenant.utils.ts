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
  const domains = new Set<string>(['monohr.io', 'monobd.io']);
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

/**
 * Builds the canonical portal origin for a tenant:
 * 1. Active custom domain (`https://hr.acme.com`)
 * 2. Tenant subdomain (`https://acme.monohr.io`, stripping `app.`/`portal.`/`www.`)
 * 3. Localhost fallback (`http://localhost:5174`, with `isLocalhost: true`)
 */
export function buildTenantPortalOrigin(params: {
  subdomain?: string | null;
  customDomain?: string | null;
  baseUrlOverride?: string | null;
}): { origin: string; isLocalhost: boolean } {
  const customDomain = params.customDomain?.trim().toLowerCase();
  if (customDomain) {
    return { origin: `https://${customDomain}`, isLocalhost: false };
  }

  const rawBase = (
    params.baseUrlOverride ||
    process.env.APP_PORTAL_URL ||
    process.env.NEXT_PUBLIC_PORTAL_URL ||
    process.env.ADMIN_URL ||
    process.env.PORTAL_URL ||
    'http://localhost:5174'
  ).replace(/\/+$/, '');

  const subdomain = params.subdomain?.trim().toLowerCase();
  try {
    const parsed = new URL(rawBase);
    const host = parsed.hostname.toLowerCase();
    const isLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    if (isLocal) {
      return { origin: rawBase, isLocalhost: true };
    }
    if (subdomain) {
      const rootHost = host.replace(/^(app|portal|www)\./, '');
      const portPart = parsed.port ? `:${parsed.port}` : '';
      return {
        origin: `${parsed.protocol}//${encodeURIComponent(subdomain)}.${rootHost}${portPart}`,
        isLocalhost: false,
      };
    }
    return { origin: rawBase, isLocalhost: false };
  } catch {
    return { origin: rawBase, isLocalhost: true };
  }
}

export async function resolveTenantPortalOrigin(
  prisma: any,
  tenantId: string,
  subdomain?: string | null,
  baseUrlOverride?: string | null,
): Promise<{ origin: string; isLocalhost: boolean }> {
  try {
    const customDomain = await prisma?.unscoped?.tenantCustomDomain?.findFirst({
      where: { tenantId, status: 'active' },
      select: { domain: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (customDomain?.domain) {
      return buildTenantPortalOrigin({
        subdomain,
        customDomain: customDomain.domain,
        baseUrlOverride,
      });
    }
  } catch {
    // Fall through to subdomain/base fallback
  }
  return buildTenantPortalOrigin({ subdomain, baseUrlOverride });
}
