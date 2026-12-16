import type {
  PlatformProvisioningDefaults,
  PlatformTenantIsolationOverview,
  TenantIsolationVerifyResponse,
  UpdatePlatformProvisioningDefaultsInput,
} from '@hrm/shared-types';
import { apiRequest } from './api-client';

export function getPlatformIsolationOverview(): Promise<PlatformTenantIsolationOverview> {
  return apiRequest<PlatformTenantIsolationOverview>('/platform/isolation');
}

export function updatePlatformProvisioningDefaults(
  input: UpdatePlatformProvisioningDefaultsInput,
): Promise<PlatformProvisioningDefaults> {
  return apiRequest<PlatformProvisioningDefaults>('/platform/isolation/defaults', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function verifyTenantIsolation(
  tenantId: string,
): Promise<TenantIsolationVerifyResponse> {
  return apiRequest<TenantIsolationVerifyResponse>(
    `/platform/isolation/${tenantId}/verify`,
    { method: 'POST' },
  );
}
