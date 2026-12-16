import { NotFoundException } from '@nestjs/common';
import { BackupStatus, PlatformSettingCategory } from '@prisma/client';
import { PlatformIsolationService } from './platform-isolation.service';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';

describe('PlatformIsolationService', () => {
  let service: PlatformIsolationService;
  let prisma: {
    unscoped: {
      tenant: { findMany: jest.Mock; findUnique: jest.Mock };
      backupRun: { findMany: jest.Mock };
      platformSetting: { findUnique: jest.Mock; upsert: jest.Mock };
      company: { count: jest.Mock };
      employee: { count: jest.Mock };
      user: { count: jest.Mock };
    };
  };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      unscoped: {
        tenant: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
        },
        backupRun: { findMany: jest.fn() },
        platformSetting: { findUnique: jest.fn(), upsert: jest.fn() },
        company: { count: jest.fn().mockResolvedValue(1) },
        employee: { count: jest.fn().mockResolvedValue(12) },
        user: { count: jest.fn().mockResolvedValue(5) },
      },
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };

    service = new PlatformIsolationService(prisma as never, auditService as never);
  });

  it('computes real metrics, tenant isolation rows, and provisioning defaults', async () => {
    const now = new Date();
    prisma.unscoped.tenant.findMany.mockResolvedValue([
      {
        id: TENANT_ID,
        name: 'Demo Corp',
        subdomain: 'demo',
        planId: 'enterprise',
        status: 'active',
        updatedAt: now,
        createdAt: now,
        companies: [{ country: { isoCode: 'BD', name: 'Bangladesh' } }],
        _count: { companies: 1, employees: 12 },
      },
    ]);
    prisma.unscoped.backupRun.findMany.mockResolvedValue([
      {
        id: 'bk-1',
        status: BackupStatus.completed,
        completedAt: now,
      },
    ]);
    prisma.unscoped.platformSetting.findUnique.mockResolvedValue(null);

    const overview = await service.getOverview();

    expect(overview.metrics.totalTenants).toBe(1);
    expect(overview.metrics.isolatedTenants).toBe(1);
    expect(overview.metrics.lastBackupSuccessRate).toBe(100);
    expect(overview.tenants[0].name).toBe('Demo Corp');
    expect(overview.tenants[0].backupStatus).toBe('Healthy');
    expect(overview.tenants[0].region).toBe('AP Southeast · Singapore');
    expect(overview.defaults.defaultCountryCode).toBe('BD');
  });

  it('persists provisioning defaults in PlatformSetting and writes audit log', async () => {
    const now = new Date();
    prisma.unscoped.platformSetting.findUnique.mockResolvedValue(null);
    prisma.unscoped.platformSetting.upsert.mockResolvedValue({
      id: 'set-1',
      value: {
        defaultCountryCode: 'SG',
        defaultDataRegion: 'AP Southeast · Singapore',
        defaultTrialDays: 14,
        enabledModules: ['attendance', 'payroll', 'core'],
      },
      updatedAt: now,
    });

    const saved = await service.updateDefaults(
      {
        defaultCountryCode: 'sg',
        defaultDataRegion: 'AP Southeast · Singapore',
        defaultTrialDays: 14,
        enabledModules: ['attendance', 'payroll'],
      },
      ACTOR_ID,
    );

    expect(prisma.unscoped.platformSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          category_key: {
            category: PlatformSettingCategory.country_config,
            key: 'provisioning_defaults',
          },
        },
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'tenant_isolation_defaults',
        userId: ACTOR_ID,
      }),
    );
    expect(saved.defaultCountryCode).toBe('SG');
    expect(saved.defaultTrialDays).toBe(14);
  });

  it('verifies tenant isolation boundaries and throws NotFoundException for unknown tenant', async () => {
    prisma.unscoped.tenant.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.verifyTenantIsolation(TENANT_ID, ACTOR_ID),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.unscoped.tenant.findUnique.mockResolvedValueOnce({
      id: TENANT_ID,
      name: 'Demo Corp',
      status: 'active',
    });

    const result = await service.verifyTenantIsolation(TENANT_ID, ACTOR_ID);

    expect(result.tenantId).toBe(TENANT_ID);
    expect(result.checks).toHaveLength(3);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'verify_isolation',
        tenantId: TENANT_ID,
      }),
    );
  });
});
