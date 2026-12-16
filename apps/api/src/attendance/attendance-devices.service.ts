import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttendanceDeviceStatus,
  AuditAction,
  Prisma,
} from '@prisma/client';
import type {
  AttendanceDeviceRecord,
  AttendanceDevicesListResponse,
  AttendanceDevicesOverview,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SensitiveFieldService } from '../crypto/sensitive-field.service';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import type {
  CreateAttendanceDeviceDto,
  ListAttendanceDevicesQueryDto,
  UpdateAttendanceDeviceDto,
} from './dto/attendance-devices.dto';

type DeviceWithRelations = Prisma.AttendanceDeviceGetPayload<{
  include: {
    employee: {
      select: { id: true; firstName: true; lastName: true; employeeNumber: true };
    };
    location: {
      select: { id: true; name: true };
    };
  };
}>;

@Injectable()
export class AttendanceDevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly sensitiveFields: SensitiveFieldService,
    private readonly auditService: AuditService,
  ) {}

  async list(
    companyId: string,
    query: ListAttendanceDevicesQueryDto = {},
  ): Promise<AttendanceDevicesListResponse> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);

    const allRows = await this.prisma.unscoped.attendanceDevice.findMany({
      where: {
        tenantId: company.tenantId,
        companyId,
        deletedAt: null,
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        },
        location: {
          select: { id: true, name: true },
        },
      },
      orderBy: [{ suspicious: 'desc' }, { status: 'asc' }, { createdAt: 'desc' }],
    });

    const overview: AttendanceDevicesOverview = {
      total: allRows.length,
      activeCount: allRows.filter((d) => d.status === AttendanceDeviceStatus.active).length,
      revokedCount: allRows.filter((d) => d.status === AttendanceDeviceStatus.revoked).length,
      suspiciousCount: allRows.filter((d) => d.suspicious).length,
    };

    const needle = query.search?.trim().toLowerCase() ?? '';
    const filtered = allRows.filter((row) => {
      if (query.deviceType && row.deviceType !== query.deviceType) return false;
      if (query.status && row.status !== query.status) return false;
      if (needle) {
        const employeeName = row.employee
          ? `${row.employee.firstName} ${row.employee.lastName}`.toLowerCase()
          : '';
        const employeeNo = row.employee?.employeeNumber?.toLowerCase() ?? '';
        const loc = (row.location?.name ?? row.locationLabel ?? '').toLowerCase();
        const identifier = row.deviceIdentifier?.toLowerCase() ?? '';
        const haystack = `${row.deviceName.toLowerCase()} ${employeeName} ${employeeNo} ${loc} ${identifier}`;
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

    return {
      items: filtered.map((row) => this.toRecord(row)),
      overview,
    };
  }

  async create(
    companyId: string,
    dto: CreateAttendanceDeviceDto,
    user: AuthenticatedUser,
  ): Promise<AttendanceDeviceRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const deviceName = dto.deviceName.trim();
    if (!deviceName) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Device name is required',
      });
    }

    await this.assertOptionalRelations(
      company.tenantId,
      companyId,
      dto.employeeId,
      dto.locationId,
    );

    const encryptedToken = this.sensitiveFields.encryptIfPresent(dto.deviceToken);

    const created = await this.prisma.unscoped.attendanceDevice.create({
      data: {
        tenantId: company.tenantId,
        companyId,
        employeeId: dto.employeeId ?? null,
        locationId: dto.locationId ?? null,
        deviceName,
        deviceType: dto.deviceType,
        deviceIdentifier: dto.deviceIdentifier?.trim() || null,
        deviceTokenEncrypted: encryptedToken,
        locationLabel: dto.locationLabel?.trim() || null,
        lastSeenAt: new Date(),
        suspicious: dto.suspicious ?? false,
        status: dto.status ?? AttendanceDeviceStatus.active,
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        },
        location: {
          select: { id: true, name: true },
        },
      },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.create,
      module: 'attendance_devices',
      recordId: created.id,
      newValue: this.toAuditSnapshot(created),
    });

    return this.toRecord(created);
  }

  async update(
    companyId: string,
    deviceId: string,
    dto: UpdateAttendanceDeviceDto,
    user: AuthenticatedUser,
  ): Promise<AttendanceDeviceRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.attendanceDevice.findFirst({
      where: {
        id: deviceId,
        tenantId: company.tenantId,
        companyId,
        deletedAt: null,
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        },
        location: {
          select: { id: true, name: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Attendance device not found',
      });
    }

    if (dto.deviceName !== undefined && !dto.deviceName.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Device name cannot be empty',
      });
    }

    await this.assertOptionalRelations(
      company.tenantId,
      companyId,
      dto.employeeId,
      dto.locationId,
    );

    const data: Prisma.AttendanceDeviceUncheckedUpdateInput = {};
    if (dto.deviceName !== undefined) data.deviceName = dto.deviceName.trim();
    if (dto.deviceType !== undefined) data.deviceType = dto.deviceType;
    if (dto.employeeId !== undefined) data.employeeId = dto.employeeId;
    if (dto.locationId !== undefined) data.locationId = dto.locationId;
    if (dto.locationLabel !== undefined) {
      data.locationLabel = dto.locationLabel?.trim() || null;
    }
    if (dto.deviceIdentifier !== undefined) {
      data.deviceIdentifier = dto.deviceIdentifier?.trim() || null;
    }
    if (dto.deviceToken !== undefined) {
      data.deviceTokenEncrypted = this.sensitiveFields.encryptIfPresent(dto.deviceToken);
    }
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.suspicious !== undefined) data.suspicious = dto.suspicious;

    const updated = await this.prisma.unscoped.attendanceDevice.update({
      where: { id: deviceId },
      data,
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        },
        location: {
          select: { id: true, name: true },
        },
      },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'attendance_devices',
      recordId: updated.id,
      oldValue: this.toAuditSnapshot(existing),
      newValue: this.toAuditSnapshot(updated),
    });

    return this.toRecord(updated);
  }

  async heartbeat(
    companyId: string,
    deviceId: string,
    user: AuthenticatedUser,
  ): Promise<AttendanceDeviceRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.attendanceDevice.findFirst({
      where: {
        id: deviceId,
        tenantId: company.tenantId,
        companyId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Attendance device not found',
      });
    }

    const updated = await this.prisma.unscoped.attendanceDevice.update({
      where: { id: deviceId },
      data: { lastSeenAt: new Date() },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        },
        location: {
          select: { id: true, name: true },
        },
      },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'attendance_devices',
      recordId: updated.id,
      oldValue: { lastSeenAt: existing.lastSeenAt?.toISOString() ?? null },
      newValue: { lastSeenAt: updated.lastSeenAt?.toISOString() ?? null, event: 'heartbeat' },
    });

    return this.toRecord(updated);
  }

  async remove(
    companyId: string,
    deviceId: string,
    user: AuthenticatedUser,
  ): Promise<{ id: string; deleted: boolean }> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.attendanceDevice.findFirst({
      where: {
        id: deviceId,
        tenantId: company.tenantId,
        companyId,
        deletedAt: null,
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true },
        },
        location: {
          select: { id: true, name: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Attendance device not found',
      });
    }

    await this.prisma.unscoped.attendanceDevice.update({
      where: { id: deviceId },
      data: { deletedAt: new Date(), status: AttendanceDeviceStatus.revoked },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.delete,
      module: 'attendance_devices',
      recordId: existing.id,
      oldValue: this.toAuditSnapshot(existing),
    });

    return { id: existing.id, deleted: true };
  }

  private async assertOptionalRelations(
    tenantId: string,
    companyId: string,
    employeeId?: string | null,
    locationId?: string | null,
  ): Promise<void> {
    if (employeeId) {
      const emp = await this.prisma.unscoped.employee.findFirst({
        where: { id: employeeId, tenantId, companyId, deletedAt: null },
        select: { id: true },
      });
      if (!emp) {
        throw new BadRequestException({
          code: 'INVALID_EMPLOYEE',
          message: 'Selected employee does not belong to this company',
        });
      }
    }

    if (locationId) {
      const loc = await this.prisma.unscoped.location.findFirst({
        where: { id: locationId, companyId },
        select: { id: true },
      });
      if (!loc) {
        throw new BadRequestException({
          code: 'INVALID_LOCATION',
          message: 'Selected location does not belong to this company',
        });
      }
    }
  }

  private toRecord(row: DeviceWithRelations): AttendanceDeviceRecord {
    return {
      id: row.id,
      companyId: row.companyId,
      employeeId: row.employeeId,
      employeeName: row.employee
        ? `${row.employee.firstName} ${row.employee.lastName}`.trim()
        : null,
      employeeNumber: row.employee?.employeeNumber ?? null,
      locationId: row.locationId,
      locationName: row.location?.name ?? row.locationLabel ?? null,
      deviceName: row.deviceName,
      deviceType: row.deviceType,
      deviceIdentifier: row.deviceIdentifier ?? null,
      deviceTokenMasked: this.sensitiveFields.mask(row.deviceTokenEncrypted),
      lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
      suspicious: row.suspicious,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toAuditSnapshot(row: DeviceWithRelations): Record<string, unknown> {
    return {
      deviceName: row.deviceName,
      deviceType: row.deviceType,
      employeeId: row.employeeId,
      locationId: row.locationId,
      locationLabel: row.locationLabel,
      deviceIdentifier: row.deviceIdentifier,
      hasDeviceToken: Boolean(row.deviceTokenEncrypted),
      suspicious: row.suspicious,
      status: row.status,
    };
  }
}
