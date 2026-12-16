import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  AuditAction,
  BackupStatus,
  DataRequestStatus,
  DataRequestType,
  Prisma,
  TenantSettingCategory,
} from '@prisma/client';
import type {
  TenantBackupExportItem,
  TenantBackupsOverviewResponse,
  TenantConnectorKey,
  TenantConnectorRecord,
  TenantLoginHistoryItem,
  TenantSecurityOverviewResponse,
  TenantSecurityPolicyRecord,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SensitiveFieldService } from '../crypto/sensitive-field.service';
import { PrismaService } from '../database/prisma.service';
import { getTenantIdFromSession } from '../tenant/tenant.context';
import type {
  RequestTenantBackupExportDto,
  UpdateTenantConnectorDto,
  UpdateTenantSecurityPolicyDto,
} from './dto/tenant-hub-settings.dto';

interface StoredConnectorEntry {
  connected: boolean;
  syncFrequency: string;
  webhookUrlEncrypted: string | null;
  updatedAt: string;
}

export const CONNECTOR_CATALOG: Array<{
  key: TenantConnectorKey;
  name: string;
  description: string;
  category: string;
  defaultFrequency: string;
}> = [
  {
    key: 'slack',
    name: 'Slack',
    description:
      'Send leave approvals, attendance reminders, and announcements directly to Slack channels.',
    category: 'Messaging',
    defaultFrequency: 'Real-time',
  },
  {
    key: 'google_workspace',
    name: 'Google Workspace',
    description:
      'Sync employee directory, calendar out-of-office events, and SSO authentication.',
    category: 'Identity & Calendar',
    defaultFrequency: 'Hourly',
  },
  {
    key: 'microsoft_teams',
    name: 'Microsoft Teams',
    description:
      'Deliver workflow approval cards and HR notifications inside Microsoft Teams.',
    category: 'Messaging',
    defaultFrequency: 'Real-time',
  },
  {
    key: 'xero',
    name: 'Xero Accounting',
    description:
      'Export approved payroll journal entries and contractor bills to Xero.',
    category: 'Accounting',
    defaultFrequency: 'Per Payroll Run',
  },
  {
    key: 'quickbooks',
    name: 'QuickBooks Online',
    description:
      'Synchronize payroll liabilities, reimbursements, and ledger mappings with QuickBooks.',
    category: 'Accounting',
    defaultFrequency: 'Per Payroll Run',
  },
  {
    key: 'jira',
    name: 'Jira Service Desk',
    description:
      'Automatically open IT onboarding/offboarding provisioning tickets on employee lifecycle events.',
    category: 'IT & Provisioning',
    defaultFrequency: 'Event-driven',
  },
];

@Injectable()
export class TenantHubSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sensitiveFields: SensitiveFieldService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthenticatedUser): string {
    const tenantId = getTenantIdFromSession() ?? user.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Tenant context is required',
      });
    }
    return tenantId;
  }

  async getSecurityOverview(
    user: AuthenticatedUser,
  ): Promise<TenantSecurityOverviewResponse> {
    const tenantId = this.requireTenantId(user);

    const [setting, authLogs] = await Promise.all([
      this.prisma.unscoped.tenantSetting.findUnique({
        where: {
          tenantId_category_key: {
            tenantId,
            category: TenantSettingCategory.security,
            key: 'auth_policy',
          },
        },
      }),
      this.prisma.unscoped.auditLog.findMany({
        where: {
          tenantId,
          module: 'auth',
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    const userIds = Array.from(new Set(authLogs.map((l) => l.userId)));
    const users = userIds.length
      ? await this.prisma.unscoped.user.findMany({
          where: { id: { in: userIds }, tenantId },
          select: { id: true, email: true },
        })
      : [];
    const emailById = new Map(users.map((u) => [u.id, u.email]));

    const loginHistory: TenantLoginHistoryItem[] = authLogs.map((log) => ({
      id: log.id,
      userEmail: emailById.get(log.userId) ?? 'Unknown User',
      action: log.action,
      ipAddress: log.ipAddress ?? null,
      device: log.device ?? null,
      timestamp: log.createdAt.toISOString(),
      status: log.action === AuditAction.create || log.action === AuditAction.update ? 'Success' : 'Audit',
    }));

    return {
      policy: this.toSecurityPolicyRecord(setting?.value, setting?.updatedAt ?? null),
      loginHistory,
    };
  }

  async updateSecurityPolicy(
    dto: UpdateTenantSecurityPolicyDto,
    user: AuthenticatedUser,
  ): Promise<TenantSecurityPolicyRecord> {
    const tenantId = this.requireTenantId(user);
    const existing = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.security,
          key: 'auth_policy',
        },
      },
    });

    const payload = {
      twoFactorEnabled: dto.twoFactorEnabled,
      ssoEnabled: dto.ssoEnabled,
      sessionTimeoutMinutes: dto.sessionTimeoutMinutes,
      rateLimitPerMin: dto.rateLimitPerMin,
      passwordMinLength: dto.passwordMinLength,
      requireSpecialChar: dto.requireSpecialChar,
      requireNumbers: dto.requireNumbers,
    };

    const saved = await this.prisma.unscoped.tenantSetting.upsert({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.security,
          key: 'auth_policy',
        },
      },
      create: {
        tenantId,
        category: TenantSettingCategory.security,
        key: 'auth_policy',
        value: payload as Prisma.InputJsonValue,
        updatedBy: user.id,
      },
      update: {
        value: payload as Prisma.InputJsonValue,
        updatedBy: user.id,
      },
    });

    await this.auditService.log({
      tenantId,
      userId: user.id,
      action: existing ? AuditAction.update : AuditAction.create,
      module: 'security_policy',
      recordId: saved.id,
      oldValue: existing ? (existing.value as Record<string, unknown>) : undefined,
      newValue: payload,
    });

    return this.toSecurityPolicyRecord(saved.value, saved.updatedAt);
  }

  async listConnectors(user: AuthenticatedUser): Promise<TenantConnectorRecord[]> {
    const tenantId = this.requireTenantId(user);
    const setting = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.integration,
          key: 'connectors',
        },
      },
    });

    const map = this.parseConnectorMap(setting?.value);
    return CONNECTOR_CATALOG.map((item) => {
      const saved = map[item.key];
      return {
        key: item.key,
        name: item.name,
        description: item.description,
        category: item.category,
        connected: saved?.connected ?? false,
        syncFrequency: saved?.syncFrequency ?? item.defaultFrequency,
        webhookUrlMasked: this.sensitiveFields.mask(saved?.webhookUrlEncrypted),
        updatedAt: saved?.updatedAt ?? null,
      };
    });
  }

  async updateConnector(
    key: string,
    dto: UpdateTenantConnectorDto,
    user: AuthenticatedUser,
  ): Promise<TenantConnectorRecord[]> {
    const catalogItem = CONNECTOR_CATALOG.find((c) => c.key === key);
    if (!catalogItem) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Unknown integration connector key',
      });
    }

    const tenantId = this.requireTenantId(user);
    const existing = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.integration,
          key: 'connectors',
        },
      },
    });

    const currentMap = this.parseConnectorMap(existing?.value);
    const prevEntry = currentMap[catalogItem.key];

    const encryptedWebhook =
      dto.webhookUrl === undefined
        ? (prevEntry?.webhookUrlEncrypted ?? null)
        : this.sensitiveFields.encryptIfPresent(dto.webhookUrl);

    const nextMap: Record<string, StoredConnectorEntry> = {
      ...currentMap,
      [catalogItem.key]: {
        connected: dto.connected,
        syncFrequency:
          dto.syncFrequency?.trim() ||
          prevEntry?.syncFrequency ||
          catalogItem.defaultFrequency,
        webhookUrlEncrypted: encryptedWebhook,
        updatedAt: new Date().toISOString(),
      },
    };

    const saved = await this.prisma.unscoped.tenantSetting.upsert({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.integration,
          key: 'connectors',
        },
      },
      create: {
        tenantId,
        category: TenantSettingCategory.integration,
        key: 'connectors',
        value: nextMap as unknown as Prisma.InputJsonValue,
        updatedBy: user.id,
      },
      update: {
        value: nextMap as unknown as Prisma.InputJsonValue,
        updatedBy: user.id,
      },
    });

    await this.auditService.log({
      tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'tenant_integrations',
      recordId: saved.id,
      oldValue: prevEntry
        ? { key: catalogItem.key, connected: prevEntry.connected, syncFrequency: prevEntry.syncFrequency }
        : undefined,
      newValue: {
        key: catalogItem.key,
        connected: nextMap[catalogItem.key].connected,
        syncFrequency: nextMap[catalogItem.key].syncFrequency,
        hasWebhookUrl: Boolean(nextMap[catalogItem.key].webhookUrlEncrypted),
      },
    });

    return this.listConnectors(user);
  }

  async getBackupsOverview(
    user: AuthenticatedUser,
  ): Promise<TenantBackupsOverviewResponse> {
    const tenantId = this.requireTenantId(user);

    const [exportRows, latestBackup] = await Promise.all([
      this.prisma.unscoped.dataRequest.findMany({
        where: {
          tenantId,
          type: DataRequestType.tenant_export,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.unscoped.backupRun.findFirst({
        where: { status: BackupStatus.completed },
        orderBy: { completedAt: 'desc' },
        select: {
          id: true,
          backupType: true,
          status: true,
          sizeBytes: true,
          completedAt: true,
        },
      }),
    ]);

    const exports: TenantBackupExportItem[] = exportRows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      reason: row.reason,
      requestedByName: row.requestedByName ?? null,
      archiveUrl: row.archiveUrl ?? null,
      archiveSizeBytes:
        row.archiveSizeBytes !== null ? Number(row.archiveSizeBytes) : null,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    }));

    return {
      exports,
      latestPlatformBackup: latestBackup
        ? {
            id: latestBackup.id,
            backupType: latestBackup.backupType,
            status: latestBackup.status,
            sizeBytes: Number(latestBackup.sizeBytes),
            completedAt: latestBackup.completedAt
              ? latestBackup.completedAt.toISOString()
              : null,
          }
        : null,
    };
  }

  async requestTenantExport(
    dto: RequestTenantBackupExportDto,
    user: AuthenticatedUser,
  ): Promise<TenantBackupExportItem> {
    const tenantId = this.requireTenantId(user);
    const reason =
      dto.reason?.trim() || 'Tenant snapshot export requested from Settings Hub';

    const created = await this.prisma.unscoped.dataRequest.create({
      data: {
        tenantId,
        type: DataRequestType.tenant_export,
        status: DataRequestStatus.pending,
        requestedByUserId: user.id,
        requestedByName: user.email,
        reason,
      },
    });

    await this.auditService.log({
      tenantId,
      userId: user.id,
      action: AuditAction.create,
      module: 'tenant_backup_export',
      recordId: created.id,
      newValue: { type: created.type, status: created.status, reason },
    });

    return {
      id: created.id,
      type: created.type,
      status: created.status,
      reason: created.reason,
      requestedByName: created.requestedByName ?? null,
      archiveUrl: created.archiveUrl ?? null,
      archiveSizeBytes:
        created.archiveSizeBytes !== null ? Number(created.archiveSizeBytes) : null,
      createdAt: created.createdAt.toISOString(),
      completedAt: created.completedAt ? created.completedAt.toISOString() : null,
    };
  }

  private toSecurityPolicyRecord(
    raw: unknown,
    updatedAt: Date | null,
  ): TenantSecurityPolicyRecord {
    const obj =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    return {
      isConfigured: Boolean(obj),
      twoFactorEnabled:
        typeof obj?.twoFactorEnabled === 'boolean' ? obj.twoFactorEnabled : true,
      ssoEnabled: typeof obj?.ssoEnabled === 'boolean' ? obj.ssoEnabled : false,
      sessionTimeoutMinutes:
        typeof obj?.sessionTimeoutMinutes === 'number'
          ? obj.sessionTimeoutMinutes
          : 30,
      rateLimitPerMin:
        typeof obj?.rateLimitPerMin === 'number' ? obj.rateLimitPerMin : 120,
      passwordMinLength:
        typeof obj?.passwordMinLength === 'number' ? obj.passwordMinLength : 10,
      requireSpecialChar:
        typeof obj?.requireSpecialChar === 'boolean' ? obj.requireSpecialChar : true,
      requireNumbers:
        typeof obj?.requireNumbers === 'boolean' ? obj.requireNumbers : true,
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
    };
  }

  private parseConnectorMap(raw: unknown): Record<string, StoredConnectorEntry> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, StoredConnectorEntry> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const entry = v as Record<string, unknown>;
      out[k] = {
        connected: Boolean(entry.connected),
        syncFrequency:
          typeof entry.syncFrequency === 'string' && entry.syncFrequency
            ? entry.syncFrequency
            : 'Real-time',
        webhookUrlEncrypted:
          typeof entry.webhookUrlEncrypted === 'string'
            ? entry.webhookUrlEncrypted
            : null,
        updatedAt:
          typeof entry.updatedAt === 'string'
            ? entry.updatedAt
            : new Date().toISOString(),
      };
    }
    return out;
  }
}
