import { BadRequestException } from '@nestjs/common';
import {
  AuditAction,
  BackupStatus,
  DataRequestStatus,
  DataRequestType,
  TenantSettingCategory,
} from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { TenantHubSettingsService } from './tenant-hub-settings.service';

const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

const mockUser: AuthenticatedUser = {
  id: USER_ID,
  tenantId: TENANT_ID,
  roleId: 'role-admin',
  roleName: 'Admin',
  employeeId: null,
  email: 'admin@example.com',
  permissions: [],
};

describe('TenantHubSettingsService', () => {
  let service: TenantHubSettingsService;
  let prisma: {
    unscoped: {
      tenantSetting: { findUnique: jest.Mock; upsert: jest.Mock };
      auditLog: { findMany: jest.Mock };
      user: { findMany: jest.Mock };
      dataRequest: { findMany: jest.Mock; create: jest.Mock };
      backupRun: { findFirst: jest.Mock };
    };
  };
  let sensitiveFields: { encryptIfPresent: jest.Mock; mask: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      unscoped: {
        tenantSetting: { findUnique: jest.fn(), upsert: jest.fn() },
        auditLog: { findMany: jest.fn().mockResolvedValue([]) },
        user: { findMany: jest.fn().mockResolvedValue([]) },
        dataRequest: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
        backupRun: { findFirst: jest.fn().mockResolvedValue(null) },
      },
    };
    sensitiveFields = {
      encryptIfPresent: jest.fn((v?: string | null) =>
        v?.trim() ? `enc:${v.trim()}` : null,
      ),
      mask: jest.fn((stored?: string | null) =>
        stored ? `****${stored.slice(-4)}` : null,
      ),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };

    service = new TenantHubSettingsService(
      prisma as never,
      sensitiveFields as never,
      auditService as never,
    );
  });

  it('loads security overview with defaults and real tenant auth audit logs', async () => {
    const now = new Date('2026-12-16T08:00:00.000Z');
    prisma.unscoped.tenantSetting.findUnique.mockResolvedValue(null);
    prisma.unscoped.auditLog.findMany.mockResolvedValue([
      {
        id: 'log-1',
        userId: USER_ID,
        action: AuditAction.create,
        module: 'auth',
        ipAddress: '103.10.20.30',
        device: 'Chrome / Linux',
        createdAt: now,
      },
    ]);
    prisma.unscoped.user.findMany.mockResolvedValue([
      { id: USER_ID, email: 'admin@example.com' },
    ]);

    const res = await service.getSecurityOverview(mockUser);

    expect(res.policy.isConfigured).toBe(false);
    expect(res.policy.twoFactorEnabled).toBe(true);
    expect(res.loginHistory).toHaveLength(1);
    expect(res.loginHistory[0].userEmail).toBe('admin@example.com');
    expect(res.loginHistory[0].status).toBe('Success');
  });

  it('persists security policy and writes audit log', async () => {
    const now = new Date('2026-12-16T09:00:00.000Z');
    prisma.unscoped.tenantSetting.findUnique.mockResolvedValue(null);
    prisma.unscoped.tenantSetting.upsert.mockResolvedValue({
      id: 'set-1',
      value: {
        twoFactorEnabled: true,
        ssoEnabled: true,
        sessionTimeoutMinutes: 60,
        rateLimitPerMin: 200,
        passwordMinLength: 12,
        requireSpecialChar: true,
        requireNumbers: true,
      },
      updatedAt: now,
    });

    const saved = await service.updateSecurityPolicy(
      {
        twoFactorEnabled: true,
        ssoEnabled: true,
        sessionTimeoutMinutes: 60,
        rateLimitPerMin: 200,
        passwordMinLength: 12,
        requireSpecialChar: true,
        requireNumbers: true,
      },
      mockUser,
    );

    expect(prisma.unscoped.tenantSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_category_key: {
            tenantId: TENANT_ID,
            category: TenantSettingCategory.security,
            key: 'auth_policy',
          },
        },
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.create,
        module: 'security_policy',
      }),
    );
    expect(saved.isConfigured).toBe(true);
    expect(saved.sessionTimeoutMinutes).toBe(60);
  });

  it('updates connector with encrypted webhook URL and rejects unknown keys', async () => {
    await expect(
      service.updateConnector('unknown', { connected: true }, mockUser),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.unscoped.tenantSetting.findUnique.mockResolvedValue(null);
    prisma.unscoped.tenantSetting.upsert.mockResolvedValue({ id: 'set-2' });

    await service.updateConnector(
      'slack',
      {
        connected: true,
        syncFrequency: 'Real-time',
        webhookUrl: 'https://hooks.slack.com/services/T000/B000/1234',
      },
      mockUser,
    );

    expect(sensitiveFields.encryptIfPresent).toHaveBeenCalledWith(
      'https://hooks.slack.com/services/T000/B000/1234',
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'tenant_integrations',
      }),
    );
  });

  it('lists tenant export requests and creates new tenant_export DataRequest', async () => {
    const now = new Date('2026-12-16T10:00:00.000Z');
    prisma.unscoped.backupRun.findFirst.mockResolvedValue({
      id: 'bk-1',
      backupType: 'full',
      status: BackupStatus.completed,
      sizeBytes: BigInt(1024000),
      completedAt: now,
    });
    prisma.unscoped.dataRequest.create.mockResolvedValue({
      id: 'exp-1',
      type: DataRequestType.tenant_export,
      status: DataRequestStatus.pending,
      reason: 'Audit export',
      requestedByName: 'admin@example.com',
      archiveUrl: null,
      archiveSizeBytes: null,
      createdAt: now,
      completedAt: null,
    });

    const overview = await service.getBackupsOverview(mockUser);
    expect(overview.latestPlatformBackup?.sizeBytes).toBe(1024000);

    const created = await service.requestTenantExport(
      { reason: 'Audit export' },
      mockUser,
    );
    expect(created.id).toBe('exp-1');
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'tenant_backup_export',
        recordId: 'exp-1',
      }),
    );
  });
});
