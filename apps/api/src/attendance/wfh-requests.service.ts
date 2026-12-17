import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, WfhRequestStatus } from '@prisma/client';
import type {
  WfhRequestRecord,
  WfhRequestStatus as SharedWfhStatus,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import { getTenantIdFromSession } from '../tenant/tenant.context';
import type {
  CreateWfhRequestDto,
  ReviewWfhRequestDto,
} from './dto/wfh-request.dto';

function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class WfhRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly auditService: AuditService,
  ) {}

  async listForEmployee(employeeId: string): Promise<WfhRequestRecord[]> {
    const employee = await this.assertEmployeeInTenant(employeeId);
    const rows = await this.prisma.unscoped.wfhRequest.findMany({
      where: { tenantId: employee.tenantId, employeeId: employee.id },
      include: {
        employee: {
          select: { firstName: true, lastName: true, employeeNumber: true },
        },
      },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((r) => this.toRecord(r));
  }

  async createForEmployee(
    employeeId: string,
    dto: CreateWfhRequestDto,
    user: AuthenticatedUser,
  ): Promise<WfhRequestRecord> {
    const employee = await this.assertEmployeeInTenant(employeeId);
    const startDate = parseDateOnly(dto.startDate);
    const endDate = parseDateOnly(dto.endDate);

    if (endDate < startDate) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'End date cannot be earlier than start date',
      });
    }

    const overlapping = await this.prisma.unscoped.wfhRequest.findFirst({
      where: {
        tenantId: employee.tenantId,
        employeeId: employee.id,
        status: { in: [WfhRequestStatus.pending, WfhRequestStatus.approved] },
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
    });
    if (overlapping) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'You already have a pending or approved WFH request for these dates',
      });
    }

    const created = await this.prisma.unscoped.wfhRequest.create({
      data: {
        tenantId: employee.tenantId,
        companyId: employee.companyId,
        employeeId: employee.id,
        startDate,
        endDate,
        reason: dto.reason?.trim() || null,
        status: WfhRequestStatus.pending,
      },
      include: {
        employee: {
          select: { firstName: true, lastName: true, employeeNumber: true },
        },
      },
    });

    await this.auditService.log({
      tenantId: employee.tenantId,
      userId: user.id,
      action: AuditAction.create,
      module: 'attendance.wfh_requests',
      recordId: created.id,
      newValue: {
        employeeId: employee.id,
        startDate: dto.startDate,
        endDate: dto.endDate,
      },
    });

    return this.toRecord(created);
  }

  async cancelForEmployee(
    employeeId: string,
    requestId: string,
    user: AuthenticatedUser,
  ): Promise<WfhRequestRecord> {
    const employee = await this.assertEmployeeInTenant(employeeId);
    const existing = await this.prisma.unscoped.wfhRequest.findFirst({
      where: {
        id: requestId,
        tenantId: employee.tenantId,
        employeeId: employee.id,
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'WFH request not found',
      });
    }
    if (existing.status !== WfhRequestStatus.pending) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Only pending WFH requests can be cancelled',
      });
    }

    const updated = await this.prisma.unscoped.wfhRequest.update({
      where: { id: existing.id },
      data: { status: WfhRequestStatus.cancelled },
      include: {
        employee: {
          select: { firstName: true, lastName: true, employeeNumber: true },
        },
      },
    });

    await this.auditService.log({
      tenantId: employee.tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'attendance.wfh_requests',
      recordId: updated.id,
      oldValue: { status: existing.status },
      newValue: { status: updated.status },
    });

    return this.toRecord(updated);
  }

  async listForCompany(
    companyId: string,
    status?: SharedWfhStatus,
  ): Promise<WfhRequestRecord[]> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const rows = await this.prisma.unscoped.wfhRequest.findMany({
      where: {
        tenantId: company.tenantId,
        companyId,
        ...(status ? { status: status as WfhRequestStatus } : {}),
      },
      include: {
        employee: {
          select: { firstName: true, lastName: true, employeeNumber: true },
        },
      },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((r) => this.toRecord(r));
  }

  async review(
    companyId: string,
    requestId: string,
    dto: ReviewWfhRequestDto,
    user: AuthenticatedUser,
  ): Promise<WfhRequestRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.wfhRequest.findFirst({
      where: { id: requestId, tenantId: company.tenantId, companyId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'WFH request not found',
      });
    }
    if (existing.status !== WfhRequestStatus.pending) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `Cannot review a WFH request that is already ${existing.status}`,
      });
    }

    const updated = await this.prisma.unscoped.wfhRequest.update({
      where: { id: existing.id },
      data: {
        status: dto.status as WfhRequestStatus,
        reviewedById: user.id,
        reviewedAt: new Date(),
        reviewNote: dto.reviewNote?.trim() || null,
      },
      include: {
        employee: {
          select: { firstName: true, lastName: true, employeeNumber: true },
        },
      },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'attendance.wfh_requests',
      recordId: updated.id,
      oldValue: { status: existing.status },
      newValue: { status: updated.status, reviewNote: updated.reviewNote },
    });

    return this.toRecord(updated);
  }

  private async assertEmployeeInTenant(employeeId: string) {
    const tenantId = getTenantIdFromSession();
    const row = await this.prisma.scoped.employee.findFirst({
      where: { id: employeeId, deletedAt: null },
      select: { id: true, tenantId: true, companyId: true },
    });
    if (!row || (tenantId && row.tenantId !== tenantId)) {
      throw new ForbiddenException({
        code: 'NOT_FOUND',
        message: 'Employee not found',
      });
    }
    return row;
  }

  private toRecord(row: {
    id: string;
    companyId: string;
    employeeId: string;
    startDate: Date;
    endDate: Date;
    reason: string | null;
    status: WfhRequestStatus;
    reviewedById: string | null;
    reviewedAt: Date | null;
    reviewNote: string | null;
    createdAt: Date;
    employee: {
      firstName: string;
      lastName: string;
      employeeNumber: string;
    };
  }): WfhRequestRecord {
    return {
      id: row.id,
      companyId: row.companyId,
      employeeId: row.employeeId,
      employeeName: `${row.employee.firstName} ${row.employee.lastName}`.trim(),
      employeeNumber: row.employee.employeeNumber,
      startDate: toDateOnly(row.startDate),
      endDate: toDateOnly(row.endDate),
      reason: row.reason,
      status: row.status as SharedWfhStatus,
      reviewedById: row.reviewedById,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      reviewNote: row.reviewNote,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
