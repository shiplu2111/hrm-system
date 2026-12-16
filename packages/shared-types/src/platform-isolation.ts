export type TenantIsolationBackupStatus = 'Healthy' | 'Delayed' | 'Pending';

export interface PlatformIsolationModuleDefault {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  required: boolean;
}

export interface PlatformProvisioningDefaults {
  defaultCountryCode: string;
  defaultDataRegion: string;
  defaultTrialDays: number;
  modules: PlatformIsolationModuleDefault[];
  updatedAt: string | null;
}

export interface UpdatePlatformProvisioningDefaultsInput {
  defaultCountryCode: string;
  defaultDataRegion: string;
  defaultTrialDays: number;
  enabledModules: string[];
}

export interface PlatformTenantIsolationItem {
  id: string;
  name: string;
  subdomain: string;
  initials: string;
  plan: string;
  status: string;
  countryCode: string;
  countryName: string;
  region: string;
  databaseScope: string;
  storagePrefix: string;
  encryptionAlgorithm: string;
  backupStatus: TenantIsolationBackupStatus;
  lastBackupAt: string | null;
  restorePoint: string | null;
  companiesCount: number;
  employeesCount: number;
  updatedAt: string;
}

export interface PlatformTenantIsolationMetrics {
  totalTenants: number;
  isolatedTenants: number;
  regionCount: number;
  encryptedPercent: number;
  lastBackupSuccessRate: number | null;
}

export interface PlatformTenantIsolationOverview {
  metrics: PlatformTenantIsolationMetrics;
  tenants: PlatformTenantIsolationItem[];
  defaults: PlatformProvisioningDefaults;
}

export interface TenantIsolationCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface TenantIsolationVerifyResponse {
  tenantId: string;
  tenantName: string;
  verifiedAt: string;
  allPassed: boolean;
  checks: TenantIsolationCheckResult[];
}
