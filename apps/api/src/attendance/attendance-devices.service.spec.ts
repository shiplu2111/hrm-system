import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  AttendanceDeviceStatus,
  AttendanceDeviceType,
  AuditAction,
} from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AttendanceDevicesService } from './attendance-devices.service';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const EMPLOYEE_ID = '44444444-4444-4444-8444-444444444444';
const LOCATION_ID = '55555555-5555-4555-8555-555555555555';
const DEVICE_ID = '66666666-6666-4666-8666-666666666666';

const mockUser: AuthenticatedUser = {
  id: USER_ID,
  tenantId: TENANT_ID,
  roleId: 'role-admin',
  roleName: 'Admin',
  employeeId: null,
  email: 'admin@example.com',
  permissions: [],
};

function makeRow(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-16T08:00:00.000Z');
  return {
    id: DEVICE_ID,
    tenantId: TENANT_ID,
    companyId: COMPANY_ID,
    employeeId: EMPLOYEE_ID,
    locationId: LOCATION_ID,
    deviceName: 'Lobby ZKTeco K40',
    deviceType: AttendanceDeviceType.terminal,
    deviceIdentifier: 'ZKT-001',
    deviceTokenEncrypted: 'enc:secret-token-1234',
    locationLabel: null,
    lastSeenAt: now,
    suspicious: false,
    status: AttendanceDeviceStatus.active,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    employee: {
      id: EMPLOYEE_ID,
      firstName: 'Rahim',
      lastName: 'Uddin',
      employeeNumber: 'EMP-001',
    },
    location: {
      id: LOCATION_ID,
      name: 'Dhaka HQ',
    },
    ...overrides,
  };
}

describe('AttendanceDevicesService', () => {
  let service: AttendanceDevicesService;
  let prisma: {
    unscoped: {
      attendanceDevice: {
        findMany: jest.Mock;
        findFirst: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
      };
      employee: { findFirst: jest.Mock };
      location: { findFirst: jest.Mock };
    };
  };
  let companyScope: { assertCompanyInTenant: jest.Mock };
  let sensitiveFields: { encryptIfPresent: jest.Mock; mask: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      unscoped: {
        attendanceDevice: {
          findMany: jest.fn(),
          findFirst: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
        },
        employee: { findFirst: jest.fn() },
        location: { findFirst: jest.fn() },
      },
    };
    companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({
        id: COMPANY_ID,
        tenantId: TENANT_ID,
        name: 'Demo Corp',
      }),
    };
    sensitiveFields = {
      encryptIfPresent: jest.fn((v?: string | null) =>
        v?.trim() ? `enc:${v.trim()}` : null,
      ),
      mask: jest.fn((stored?: string | null) =>
        stored ? `****${stored.slice(-4)}` : null,
      ),
    };
    auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    service = new AttendanceDevicesService(
      prisma as never,
      companyScope as never,
      sensitiveFields as never,
      auditService as never,
    );
  });

  it('lists devices scoped to tenant & company and computes overview counts', async () => {
    prisma.unscoped.attendanceDevice.findMany.mockResolvedValue([
      makeRow({ id: 'd1', status: AttendanceDeviceStatus.active, suspicious: false }),
      makeRow({
        id: 'd2',
        deviceName: 'Suspicious Laptop',
        deviceType: AttendanceDeviceType.laptop,
        status: AttendanceDeviceStatus.revoked,
        suspicious: true,
      }),
    ]);

    const res = await service.list(COMPANY_ID, { status: AttendanceDeviceStatus.revoked });

    expect(companyScope.assertCompanyInTenant).toHaveBeenCalledWith(COMPANY_ID);
    expect(prisma.unscoped.attendanceDevice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT_ID, companyId: COMPANY_ID, deletedAt: null },
      }),
    );
    expect(res.overview).toEqual({
      total: 2,
      activeCount: 1,
      revokedCount: 1,
      suspiciousCount: 1,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].deviceName).toBe('Suspicious Laptop');
    expect(res.items[0].deviceTokenMasked).toBe('****1234');
  });

  it('creates a device with encrypted token, relation check, and audit log', async () => {
    prisma.unscoped.employee.findFirst.mockResolvedValue({ id: EMPLOYEE_ID });
    prisma.unscoped.location.findFirst.mockResolvedValue({ id: LOCATION_ID });
    const createdRow = makeRow();
    prisma.unscoped.attendanceDevice.create.mockResolvedValue(createdRow);

    const record = await service.create(
      COMPANY_ID,
      {
        deviceName: '  Lobby ZKTeco K40  ',
        deviceType: AttendanceDeviceType.terminal,
        employeeId: EMPLOYEE_ID,
        locationId: LOCATION_ID,
        deviceToken: 'secret-token-1234',
      },
      mockUser,
    );

    expect(sensitiveFields.encryptIfPresent).toHaveBeenCalledWith('secret-token-1234');
    expect(prisma.unscoped.attendanceDevice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: TENANT_ID,
          companyId: COMPANY_ID,
          deviceName: 'Lobby ZKTeco K40',
          deviceTokenEncrypted: 'enc:secret-token-1234',
        }),
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_ID,
        userId: USER_ID,
        action: AuditAction.create,
        module: 'attendance_devices',
        recordId: DEVICE_ID,
      }),
    );
    expect(record.deviceTokenMasked).toBe('****1234');
    expect(record.employeeName).toBe('Rahim Uddin');
    expect(record.locationName).toBe('Dhaka HQ');
  });

  it('rejects device creation when employee belongs to another company/tenant', async () => {
    prisma.unscoped.employee.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        COMPANY_ID,
        {
          deviceName: 'MacBook Pro',
          deviceType: AttendanceDeviceType.laptop,
          employeeId: EMPLOYEE_ID,
        },
        mockUser,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('toggles suspicious flag & status and logs update audit', async () => {
    prisma.unscoped.attendanceDevice.findFirst.mockResolvedValue(makeRow());
    prisma.unscoped.attendanceDevice.update.mockResolvedValue(
      makeRow({ status: AttendanceDeviceStatus.revoked, suspicious: true }),
    );

    const updated = await service.update(
      COMPANY_ID,
      DEVICE_ID,
      { status: AttendanceDeviceStatus.revoked, suspicious: true },
      mockUser,
    );

    expect(updated.status).toBe('revoked');
    expect(updated.suspicious).toBe(true);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.update,
        module: 'attendance_devices',
        recordId: DEVICE_ID,
      }),
    );
  });

  it('soft-deletes device and writes delete audit entry', async () => {
    prisma.unscoped.attendanceDevice.findFirst.mockResolvedValue(makeRow());
    prisma.unscoped.attendanceDevice.update.mockResolvedValue(
      makeRow({ deletedAt: new Date(), status: AttendanceDeviceStatus.revoked }),
    );

    const result = await service.remove(COMPANY_ID, DEVICE_ID, mockUser);

    expect(result).toEqual({ id: DEVICE_ID, deleted: true });
    expect(prisma.unscoped.attendanceDevice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: DEVICE_ID },
        data: expect.objectContaining({
          status: AttendanceDeviceStatus.revoked,
        }),
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.delete,
        module: 'attendance_devices',
        recordId: DEVICE_ID,
      }),
    );
  });

  it('throws NotFoundException when deleting a missing or cross-tenant device', async () => {
    prisma.unscoped.attendanceDevice.findFirst.mockResolvedValue(null);

    await expect(
      service.remove(COMPANY_ID, DEVICE_ID, mockUser),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
