import { AttendanceDeviceStatus, AuditAction } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  AttendanceCapturePolicyService,
  DEFAULT_CAPTURE_CHANNELS,
} from './attendance-capture-policy.service';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const POLICY_ID = '44444444-4444-4444-8444-444444444444';

const mockUser: AuthenticatedUser = {
  id: USER_ID,
  tenantId: TENANT_ID,
  roleId: 'role-admin',
  roleName: 'Admin',
  employeeId: null,
  email: 'admin@example.com',
  permissions: [],
};

describe('AttendanceCapturePolicyService', () => {
  let service: AttendanceCapturePolicyService;
  let prisma: {
    unscoped: {
      attendanceCapturePolicy: {
        findFirst: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
      };
      attendanceDevice: { count: jest.Mock };
      location: { count: jest.Mock };
    };
  };
  let companyScope: { assertCompanyInTenant: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      unscoped: {
        attendanceCapturePolicy: {
          findFirst: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
        },
        attendanceDevice: { count: jest.fn().mockResolvedValue(2) },
        location: { count: jest.fn().mockResolvedValue(1) },
      },
    };
    companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({
        id: COMPANY_ID,
        tenantId: TENANT_ID,
        name: 'Demo Corp',
      }),
    };
    auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    service = new AttendanceCapturePolicyService(
      prisma as never,
      companyScope as never,
      auditService as never,
    );
  });

  it('returns unconfigured defaults plus live device and geofence counts when none saved', async () => {
    prisma.unscoped.attendanceCapturePolicy.findFirst.mockResolvedValue(null);

    const res = await service.get(COMPANY_ID);

    expect(companyScope.assertCompanyInTenant).toHaveBeenCalledWith(COMPANY_ID);
    expect(prisma.unscoped.attendanceDevice.count).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT_ID,
        companyId: COMPANY_ID,
        deletedAt: null,
        status: AttendanceDeviceStatus.active,
      },
    });
    expect(res.isConfigured).toBe(false);
    expect(res.updatedAt).toBeNull();
    expect(res.activeDevicesCount).toBe(2);
    expect(res.geofenceLocationsCount).toBe(1);
    expect(res.channels).toHaveLength(DEFAULT_CAPTURE_CHANNELS.length);
  });

  it('creates policy row and writes create audit entry on initial save', async () => {
    const now = new Date('2026-12-16T09:00:00.000Z');
    const savedRow = {
      id: POLICY_ID,
      tenantId: TENANT_ID,
      companyId: COMPANY_ID,
      channelsJson: DEFAULT_CAPTURE_CHANNELS.map((c) =>
        c.key === 'face' ? { ...c, enabled: true } : c,
      ),
      singleDevicePolicy: false,
      blockMockLocation: true,
      requireSelfieGlobal: false,
      offlineSyncAllowed: true,
      biometricThresholdPct: 98,
      qrExpirySeconds: 30,
      gpsToleranceMeters: 40,
      updatedBy: USER_ID,
      createdAt: now,
      updatedAt: now,
    };

    prisma.unscoped.attendanceCapturePolicy.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(savedRow);
    prisma.unscoped.attendanceCapturePolicy.create.mockResolvedValue(savedRow);

    const updated = await service.update(
      COMPANY_ID,
      {
        channels: DEFAULT_CAPTURE_CHANNELS.map((c) =>
          c.key === 'face' ? { ...c, enabled: true } : c,
        ),
        singleDevicePolicy: false,
        blockMockLocation: true,
        requireSelfieGlobal: false,
        offlineSyncAllowed: true,
        biometricThresholdPct: 98,
        qrExpirySeconds: 30,
        gpsToleranceMeters: 40,
      },
      mockUser,
    );

    expect(prisma.unscoped.attendanceCapturePolicy.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: TENANT_ID,
          companyId: COMPANY_ID,
          biometricThresholdPct: 98,
          qrExpirySeconds: 30,
          gpsToleranceMeters: 40,
          updatedBy: USER_ID,
        }),
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_ID,
        userId: USER_ID,
        action: AuditAction.create,
        module: 'attendance_capture_policy',
        recordId: POLICY_ID,
      }),
    );
    expect(updated.isConfigured).toBe(true);
    expect(updated.biometricThresholdPct).toBe(98);
    expect(updated.channels.find((c) => c.key === 'face')?.enabled).toBe(true);
  });

  it('updates existing policy row and logs update audit entry', async () => {
    const prev = {
      id: POLICY_ID,
      tenantId: TENANT_ID,
      companyId: COMPANY_ID,
      channelsJson: DEFAULT_CAPTURE_CHANNELS,
      singleDevicePolicy: true,
      blockMockLocation: true,
      requireSelfieGlobal: true,
      offlineSyncAllowed: true,
      biometricThresholdPct: 92,
      qrExpirySeconds: 15,
      gpsToleranceMeters: 25,
      updatedBy: USER_ID,
      createdAt: new Date('2026-12-16T08:00:00.000Z'),
      updatedAt: new Date('2026-12-16T08:00:00.000Z'),
    };
    const next = {
      ...prev,
      gpsToleranceMeters: 50,
      updatedAt: new Date('2026-12-16T10:00:00.000Z'),
    };

    prisma.unscoped.attendanceCapturePolicy.findFirst
      .mockResolvedValueOnce(prev)
      .mockResolvedValueOnce(next);
    prisma.unscoped.attendanceCapturePolicy.update.mockResolvedValue(next);

    const res = await service.update(
      COMPANY_ID,
      {
        channels: DEFAULT_CAPTURE_CHANNELS,
        singleDevicePolicy: true,
        blockMockLocation: true,
        requireSelfieGlobal: true,
        offlineSyncAllowed: true,
        biometricThresholdPct: 92,
        qrExpirySeconds: 15,
        gpsToleranceMeters: 50,
      },
      mockUser,
    );

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.update,
        module: 'attendance_capture_policy',
        recordId: POLICY_ID,
      }),
    );
    expect(res.gpsToleranceMeters).toBe(50);
  });
});
