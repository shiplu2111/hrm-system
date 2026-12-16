import type {
  TenantBackupExportItem,
  TenantBackupsOverviewResponse,
  TenantConnectorKey,
  TenantConnectorRecord,
  TenantSecurityOverviewResponse,
  TenantSecurityPolicyRecord,
  UpdateTenantConnectorInput,
  UpdateTenantSecurityPolicyInput,
} from '@hrm/shared-types';
import { tenantApiRequest } from './tenant-api-client';
import { fetchTenantFile, type DownloadedFile } from './download';

export function getTenantSecurityOverview(): Promise<TenantSecurityOverviewResponse> {
  return tenantApiRequest<TenantSecurityOverviewResponse>(
    '/settings/hub/security',
  );
}

export function updateTenantSecurityPolicy(
  input: UpdateTenantSecurityPolicyInput,
): Promise<TenantSecurityPolicyRecord> {
  return tenantApiRequest<TenantSecurityPolicyRecord>(
    '/settings/hub/security',
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function listTenantConnectors(): Promise<TenantConnectorRecord[]> {
  return tenantApiRequest<TenantConnectorRecord[]>(
    '/settings/hub/integrations',
  );
}

export function updateTenantConnector(
  key: TenantConnectorKey,
  input: UpdateTenantConnectorInput,
): Promise<TenantConnectorRecord[]> {
  return tenantApiRequest<TenantConnectorRecord[]>(
    `/settings/hub/integrations/${encodeURIComponent(key)}`,
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function getTenantBackupsOverview(): Promise<TenantBackupsOverviewResponse> {
  return tenantApiRequest<TenantBackupsOverviewResponse>(
    '/settings/hub/backups',
  );
}

export type SsoProtocol = 'oidc' | 'saml';

export interface SsoIdpConfigView {
  enabled: boolean;
  protocol: SsoProtocol;
  providerName: string;
  issuerUrl: string;
  authorizationUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  clientId: string;
  hasClientSecret: boolean;
  samlEntryPoint: string;
  samlIssuer: string;
  samlCertificate: string;
  oidcRedirectUri: string;
  samlAcsUrl: string;
  updatedAt: string | null;
}

export interface UpdateSsoIdpConfigInput {
  enabled: boolean;
  protocol: SsoProtocol;
  providerName: string;
  issuerUrl?: string;
  authorizationUrl?: string;
  tokenUrl?: string;
  userinfoUrl?: string;
  clientId?: string;
  clientSecret?: string;
  samlEntryPoint?: string;
  samlIssuer?: string;
  samlCertificate?: string;
}

export function getTenantSsoConfig(): Promise<SsoIdpConfigView> {
  return tenantApiRequest<SsoIdpConfigView>('/auth/sso/config');
}

export function updateTenantSsoConfig(
  input: UpdateSsoIdpConfigInput,
): Promise<SsoIdpConfigView> {
  return tenantApiRequest<SsoIdpConfigView>('/auth/sso/config', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export interface CalendarSyncFeedLinks {
  scope: 'company' | 'personal';
  icsUrl: string;
  webcalUrl: string;
  googleCalendarSubscribeUrl: string;
  outlookSubscribeUrl: string;
}

export function getCalendarSyncFeedUrls(
  companyId: string,
  scope: 'company' | 'personal' = 'company',
): Promise<CalendarSyncFeedLinks> {
  return tenantApiRequest<CalendarSyncFeedLinks>(
    `/companies/${companyId}/calendar-sync/feed-url?scope=${scope}`,
  );
}

export function downloadCalendarIcs(
  companyId: string,
  scope: 'company' | 'personal' = 'company',
): Promise<DownloadedFile> {
  return fetchTenantFile(
    `/companies/${companyId}/calendar-sync/export.ics?scope=${scope}`,
    {
      filename: `monohr-${scope}-calendar.ics`,
      errorMessage: (status) => `Failed to export calendar .ics (${status})`,
    },
  );
}

export function requestTenantBackupExport(
  reason?: string,
): Promise<TenantBackupExportItem> {
  return tenantApiRequest<TenantBackupExportItem>(
    '/settings/hub/backups/export',
    { method: 'POST', body: JSON.stringify(reason ? { reason } : {}) },
  );
}
