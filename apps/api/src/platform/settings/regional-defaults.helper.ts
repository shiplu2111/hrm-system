import { PlatformSettingCategory } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';

export interface RegionalDefaults {
  defaultCountryIso: string;
  defaultCurrencyCode: string;
  defaultLanguage: string;
}

export async function resolvePlatformRegionalDefaults(
  prisma: PrismaService,
): Promise<RegionalDefaults> {
  const row = await prisma.unscoped.platformSetting.findUnique({
    where: {
      category_key: {
        category: PlatformSettingCategory.country_config,
        key: 'regional_defaults',
      },
    },
    select: { value: true },
  });

  const val = (row?.value ?? {}) as Record<string, unknown>;
  return {
    defaultCountryIso:
      typeof val.defaultCountryIso === 'string' && val.defaultCountryIso.trim()
        ? val.defaultCountryIso.trim().toUpperCase()
        : 'AUS',
    defaultCurrencyCode:
      typeof val.defaultCurrencyCode === 'string' && val.defaultCurrencyCode.trim()
        ? val.defaultCurrencyCode.trim().toUpperCase()
        : 'AUD',
    defaultLanguage:
      typeof val.defaultLanguage === 'string' && val.defaultLanguage.trim()
        ? val.defaultLanguage.trim().toLowerCase()
        : 'en',
  };
}

export async function resolveCompanyOrPlatformCurrency(
  prisma: PrismaService,
  companyId?: string | null,
): Promise<string> {
  if (companyId) {
    const company = await prisma.unscoped.company.findUnique({
      where: { id: companyId },
      select: {
        payrollBaseCurrency: true,
        country: { select: { currency: true } },
      },
    });
    const resolved =
      company?.payrollBaseCurrency?.trim() || company?.country?.currency?.trim();
    if (resolved) return resolved.toUpperCase();
  }
  const defaults = await resolvePlatformRegionalDefaults(prisma);
  return defaults.defaultCurrencyCode;
}
