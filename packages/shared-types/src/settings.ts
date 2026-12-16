/** Company SMTP settings — password never returned in plaintext (SECURITY.md §11). */
export interface SmtpSettingsView {
  configured: boolean;
  host: string;
  port: number;
  username: string;
  /** Always `••••••••` when a password is stored; null when none configured. */
  passwordMasked: string | null;
  passwordConfigured: boolean;
  fromAddress: string;
  fromName: string;
  useTls: boolean;
  updatedAt: string | null;
}

export interface UpdateSmtpSettingsInput {
  host: string;
  port: number;
  username?: string;
  /** Omit or leave blank to keep the existing password. */
  password?: string;
  fromAddress: string;
  fromName: string;
  useTls: boolean;
}

export interface SendSmtpTestEmailInput {
  toEmail: string;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  fromAddress?: string;
  fromName?: string;
  useTls?: boolean;
}

export interface SendSmtpTestEmailResult {
  sent: boolean;
  toEmail: string;
}

export interface TenantSecurityPolicyRecord {
  isConfigured: boolean;
  twoFactorEnabled: boolean;
  ssoEnabled: boolean;
  sessionTimeoutMinutes: number;
  rateLimitPerMin: number;
  passwordMinLength: number;
  requireSpecialChar: boolean;
  requireNumbers: boolean;
  updatedAt: string | null;
}

export interface UpdateTenantSecurityPolicyInput {
  twoFactorEnabled: boolean;
  ssoEnabled: boolean;
  sessionTimeoutMinutes: number;
  rateLimitPerMin: number;
  passwordMinLength: number;
  requireSpecialChar: boolean;
  requireNumbers: boolean;
}

export interface TenantLoginHistoryItem {
  id: string;
  userEmail: string;
  action: string;
  ipAddress: string | null;
  device: string | null;
  timestamp: string;
  status: 'Success' | 'Failed' | 'Audit';
}

export interface TenantSecurityOverviewResponse {
  policy: TenantSecurityPolicyRecord;
  loginHistory: TenantLoginHistoryItem[];
}

export type TenantConnectorKey =
  | 'slack'
  | 'google_workspace'
  | 'microsoft_teams'
  | 'xero'
  | 'quickbooks'
  | 'jira';

export interface TenantConnectorRecord {
  key: TenantConnectorKey;
  name: string;
  description: string;
  category: string;
  connected: boolean;
  syncFrequency: string;
  webhookUrlMasked: string | null;
  updatedAt: string | null;
}

export interface UpdateTenantConnectorInput {
  connected: boolean;
  syncFrequency?: string;
  webhookUrl?: string | null;
}

export interface TenantBackupExportItem {
  id: string;
  type: string;
  status: string;
  reason: string;
  requestedByName: string | null;
  archiveUrl: string | null;
  archiveSizeBytes: number | null;
  createdAt: string;
  completedAt: string | null;
}

export interface TenantLatestBackupSummary {
  id: string;
  backupType: string;
  status: string;
  sizeBytes: number;
  completedAt: string | null;
}

export interface TenantBackupsOverviewResponse {
  exports: TenantBackupExportItem[];
  latestPlatformBackup: TenantLatestBackupSummary | null;
}
