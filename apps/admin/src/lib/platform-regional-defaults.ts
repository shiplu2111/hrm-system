export interface PlatformRegionalDefaults {
  defaultCountryIso: string;
  defaultCurrencyCode: string;
  defaultLanguage: string;
}

const STORAGE_KEY = 'hrm_platform_regional_defaults';

let cachedDefaults: PlatformRegionalDefaults = (() => {
  if (typeof window !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlatformRegionalDefaults>;
        if (parsed.defaultCurrencyCode && parsed.defaultCountryIso && parsed.defaultLanguage) {
          return {
            defaultCountryIso: parsed.defaultCountryIso,
            defaultCurrencyCode: parsed.defaultCurrencyCode,
            defaultLanguage: parsed.defaultLanguage,
          };
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return {
    defaultCountryIso: 'AUS',
    defaultCurrencyCode: 'AUD',
    defaultLanguage: 'en',
  };
})();

let activeCompanyCurrency: string | null = null;
let inflight: Promise<PlatformRegionalDefaults> | null = null;

export function setActiveCompanyCurrency(currency?: string | null): void {
  activeCompanyCurrency = currency?.trim() ? currency.trim().toUpperCase() : null;
}

export function getDefaultCurrencyCode(preferred?: string | null): string {
  if (preferred?.trim()) return preferred.trim().toUpperCase();
  if (activeCompanyCurrency) return activeCompanyCurrency;
  return cachedDefaults.defaultCurrencyCode;
}

export function getDefaultCountryIso(preferred?: string | null): string {
  if (preferred?.trim()) return preferred.trim().toUpperCase();
  return cachedDefaults.defaultCountryIso;
}

export function getDefaultLanguageCode(preferred?: string | null): string {
  if (preferred?.trim()) return preferred.trim().toLowerCase();
  return cachedDefaults.defaultLanguage;
}

export async function prefetchPlatformRegionalDefaults(): Promise<PlatformRegionalDefaults> {
  if (inflight) return inflight;
  const apiBase = (import.meta.env?.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '');
  inflight = fetch(`${apiBase}/public/regional-defaults`)
    .then(async (res) => {
      if (!res.ok) return cachedDefaults;
      const json = (await res.json().catch(() => null)) as {
        data?: Partial<PlatformRegionalDefaults>;
      } | null;
      if (json?.data?.defaultCurrencyCode) {
        cachedDefaults = {
          defaultCountryIso: json.data.defaultCountryIso || cachedDefaults.defaultCountryIso,
          defaultCurrencyCode: json.data.defaultCurrencyCode,
          defaultLanguage: json.data.defaultLanguage || cachedDefaults.defaultLanguage,
        };
        try {
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cachedDefaults));
        } catch {
          // Ignore
        }
      }
      return cachedDefaults;
    })
    .catch(() => cachedDefaults)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
