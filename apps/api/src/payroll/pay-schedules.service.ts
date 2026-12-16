import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EmploymentStatus,
  PayScheduleStatus,
  PayrollPeriodStatus,
  type PaySchedule,
} from '@prisma/client';
import type {
  PayScheduleFrequency,
  PayScheduleOverview,
  PayScheduleRecord,
  PaySchedulesListResponse,
  PayScheduleStatus as SharedPayScheduleStatus,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import type {
  CreatePayScheduleDto,
  ListPaySchedulesQueryDto,
  UpdatePayScheduleDto,
} from './dto/pay-schedules.dto';
import { computeNextCutOffDate, computeNextPayDate } from './pay-schedule.utils';
import { formatDateOnly } from './payroll.utils';

@Injectable()
export class PaySchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly auditService: AuditService,
  ) {}

  async list(
    companyId: string,
    query: ListPaySchedulesQueryDto = {},
  ): Promise<PaySchedulesListResponse> {
    const companyMeta = await this.getCompanyWithCurrency(companyId);
    const today = formatDateOnly(new Date());

    const rows = await this.prisma.unscoped.paySchedule.findMany({
      where: {
        tenantId: companyMeta.tenantId,
        companyId,
        deletedAt: null,
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: [{ isDefault: 'desc' }, { status: 'asc' }, { createdAt: 'desc' }],
    });

    const scheduleIds = rows.map((r) => r.id);
    const [groupedCounts, totalActiveEmployees, upcomingPeriods] = await Promise.all([
      scheduleIds.length
        ? this.prisma.unscoped.employee.groupBy({
            by: ['payScheduleId'],
            where: {
              tenantId: companyMeta.tenantId,
              companyId,
              deletedAt: null,
              employmentStatus: EmploymentStatus.active,
              payScheduleId: { in: scheduleIds },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      this.prisma.unscoped.employee.count({
        where: {
          tenantId: companyMeta.tenantId,
          companyId,
          deletedAt: null,
          employmentStatus: EmploymentStatus.active,
        },
      }),
      this.prisma.unscoped.payrollPeriod.findMany({
        where: {
          companyId,
          status: { not: PayrollPeriodStatus.closed },
          OR: [{ paymentDate: { gte: new Date(`${today}T00:00:00.000Z`) } }, { cutOffDate: { gte: new Date(`${today}T00:00:00.000Z`) } }],
        },
        include: { paySchedule: { select: { name: true } } },
        orderBy: { paymentDate: 'asc' },
      }),
    ]);

    const countByScheduleId = new Map<string, number>();
    for (const grp of groupedCounts) {
      if (grp.payScheduleId) {
        countByScheduleId.set(grp.payScheduleId, grp._count._all);
      }
    }

    const schedules: PayScheduleRecord[] = rows.map((row) =>
      this.toRecord(row, countByScheduleId.get(row.id) ?? 0, today),
    );

    const activeSchedules = schedules.filter((s) => s.status === 'active');
    const coveredEmployeesCount = activeSchedules.reduce((sum, s) => sum + s.employeesCount, 0);

    // Determine earliest next cut-off & payment date from active schedules and non-closed upcoming periods
    const cutOffCandidates: Array<{ date: string; name: string }> = [];
    const payDateCandidates: Array<{ date: string; name: string }> = [];

    for (const s of activeSchedules) {
      if (s.nextCutOffDate) cutOffCandidates.push({ date: s.nextCutOffDate, name: s.name });
      if (s.nextPayDate) payDateCandidates.push({ date: s.nextPayDate, name: s.name });
    }
    for (const p of upcomingPeriods) {
      const label = p.name || p.paySchedule?.name || `Cycle ${formatDateOnly(p.startDate)}`;
      if (p.cutOffDate) {
        const d = formatDateOnly(p.cutOffDate);
        if (d >= today) cutOffCandidates.push({ date: d, name: label });
      }
      const pd = formatDateOnly(p.paymentDate);
      if (pd >= today) payDateCandidates.push({ date: pd, name: label });
    }

    cutOffCandidates.sort((a, b) => a.date.localeCompare(b.date));
    payDateCandidates.sort((a, b) => a.date.localeCompare(b.date));

    const overview: PayScheduleOverview = {
      activeSchedulesCount: activeSchedules.length,
      totalSchedulesCount: schedules.length,
      coveredEmployeesCount,
      totalActiveEmployeesCount: totalActiveEmployees,
      nextCutOffDate: cutOffCandidates[0]?.date ?? null,
      nextCutOffScheduleName: cutOffCandidates[0]?.name ?? null,
      nextPayDate: payDateCandidates[0]?.date ?? null,
      nextPayScheduleName: payDateCandidates[0]?.name ?? null,
      defaultCurrency: companyMeta.defaultCurrency,
    };

    return { schedules, overview };
  }

  async create(
    companyId: string,
    dto: CreatePayScheduleDto,
    user: AuthenticatedUser,
  ): Promise<PayScheduleRecord> {
    const companyMeta = await this.getCompanyWithCurrency(companyId);
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Schedule name is required' });
    }

    const currency = (dto.currency?.trim() || companyMeta.defaultCurrency).toUpperCase();
    const today = formatDateOnly(new Date());

    if (dto.employeeIds?.length) {
      await this.assertEmployeesInCompany(companyMeta.tenantId, companyId, dto.employeeIds);
    }

    const created = await this.prisma.unscoped.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.paySchedule.updateMany({
          where: { tenantId: companyMeta.tenantId, companyId, deletedAt: null, isDefault: true },
          data: { isDefault: false },
        });
      }

      const row = await tx.paySchedule.create({
        data: {
          tenantId: companyMeta.tenantId,
          companyId,
          name,
          frequency: dto.frequency,
          cutOffRule: dto.cutOffRule.trim(),
          cutOffDay: dto.cutOffDay ?? null,
          paymentDayRule: dto.paymentDayRule.trim(),
          paymentDay: dto.paymentDay ?? null,
          currency,
          autoProcess: dto.autoProcess ?? true,
          isDefault: dto.isDefault ?? false,
          status: dto.status ?? PayScheduleStatus.active,
        },
      });

      if (dto.assignAllActiveEmployees) {
        await tx.employee.updateMany({
          where: {
            tenantId: companyMeta.tenantId,
            companyId,
            deletedAt: null,
            employmentStatus: EmploymentStatus.active,
          },
          data: { payScheduleId: row.id },
        });
      } else if (dto.employeeIds?.length) {
        await tx.employee.updateMany({
          where: {
            tenantId: companyMeta.tenantId,
            companyId,
            deletedAt: null,
            id: { in: dto.employeeIds },
          },
          data: { payScheduleId: row.id },
        });
      }

      await this.auditService.log(
        {
          tenantId: companyMeta.tenantId,
          userId: user.id,
          action: 'create',
          module: 'payroll',
          recordId: row.id,
          newValue: this.toRecord(row, 0, today) as unknown as Record<string, unknown>,
        },
        tx,
      );

      return row;
    });

    const enrolledCount = await this.countEnrolledEmployees(companyMeta.tenantId, companyId, created.id);
    return this.toRecord(created, enrolledCount, today);
  }

  async update(
    companyId: string,
    scheduleId: string,
    dto: UpdatePayScheduleDto,
    user: AuthenticatedUser,
  ): Promise<PayScheduleRecord> {
    const companyMeta = await this.getCompanyWithCurrency(companyId);
    const existing = await this.findOrThrow(companyMeta.tenantId, companyId, scheduleId);
    const today = formatDateOnly(new Date());

    if (dto.employeeIds?.length) {
      await this.assertEmployeesInCompany(companyMeta.tenantId, companyId, dto.employeeIds);
    }

    const updated = await this.prisma.unscoped.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.paySchedule.updateMany({
          where: {
            tenantId: companyMeta.tenantId,
            companyId,
            deletedAt: null,
            isDefault: true,
            id: { not: scheduleId },
          },
          data: { isDefault: false },
        });
      }

      const row = await tx.paySchedule.update({
        where: { id: scheduleId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
          ...(dto.cutOffRule !== undefined ? { cutOffRule: dto.cutOffRule.trim() } : {}),
          ...(dto.cutOffDay !== undefined ? { cutOffDay: dto.cutOffDay } : {}),
          ...(dto.paymentDayRule !== undefined ? { paymentDayRule: dto.paymentDayRule.trim() } : {}),
          ...(dto.paymentDay !== undefined ? { paymentDay: dto.paymentDay } : {}),
          ...(dto.currency !== undefined ? { currency: dto.currency.trim().toUpperCase() } : {}),
          ...(dto.autoProcess !== undefined ? { autoProcess: dto.autoProcess } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
      });

      if (dto.assignAllActiveEmployees) {
        await tx.employee.updateMany({
          where: {
            tenantId: companyMeta.tenantId,
            companyId,
            deletedAt: null,
            employmentStatus: EmploymentStatus.active,
          },
          data: { payScheduleId: row.id },
        });
      } else if (dto.employeeIds !== undefined) {
        await tx.employee.updateMany({
          where: {
            tenantId: companyMeta.tenantId,
            companyId,
            payScheduleId: row.id,
          },
          data: { payScheduleId: null },
        });
        if (dto.employeeIds.length > 0) {
          await tx.employee.updateMany({
            where: {
              tenantId: companyMeta.tenantId,
              companyId,
              deletedAt: null,
              id: { in: dto.employeeIds },
            },
            data: { payScheduleId: row.id },
          });
        }
      }

      await this.auditService.log(
        {
          tenantId: companyMeta.tenantId,
          userId: user.id,
          action: 'update',
          module: 'payroll',
          recordId: row.id,
          oldValue: this.toRecord(existing, 0, today) as unknown as Record<string, unknown>,
          newValue: this.toRecord(row, 0, today) as unknown as Record<string, unknown>,
        },
        tx,
      );

      return row;
    });

    const enrolledCount = await this.countEnrolledEmployees(companyMeta.tenantId, companyId, updated.id);
    return this.toRecord(updated, enrolledCount, today);
  }

  async remove(
    companyId: string,
    scheduleId: string,
    user: AuthenticatedUser,
  ): Promise<{ deleted: true; id: string }> {
    const companyMeta = await this.getCompanyWithCurrency(companyId);
    const existing = await this.findOrThrow(companyMeta.tenantId, companyId, scheduleId);
    const today = formatDateOnly(new Date());

    await this.prisma.unscoped.$transaction(async (tx) => {
      await tx.employee.updateMany({
        where: { tenantId: companyMeta.tenantId, companyId, payScheduleId: scheduleId },
        data: { payScheduleId: null },
      });

      await tx.paySchedule.update({
        where: { id: scheduleId },
        data: { deletedAt: new Date(), isDefault: false },
      });

      await this.auditService.log(
        {
          tenantId: companyMeta.tenantId,
          userId: user.id,
          action: 'delete',
          module: 'payroll',
          recordId: scheduleId,
          oldValue: this.toRecord(existing, 0, today) as unknown as Record<string, unknown>,
        },
        tx,
      );
    });

    return { deleted: true, id: scheduleId };
  }

  private async getCompanyWithCurrency(companyId: string) {
    const scoped = await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.prisma.unscoped.company.findFirst({
      where: { id: companyId, tenantId: scoped.tenantId },
      select: {
        id: true,
        tenantId: true,
        payrollBaseCurrency: true,
        country: { select: { currency: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found' });
    }
    return {
      tenantId: row.tenantId,
      defaultCurrency: row.payrollBaseCurrency ?? row.country?.currency ?? 'USD',
    };
  }

  private async findOrThrow(tenantId: string, companyId: string, scheduleId: string) {
    const row = await this.prisma.unscoped.paySchedule.findFirst({
      where: { id: scheduleId, tenantId, companyId, deletedAt: null },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pay schedule not found' });
    }
    return row;
  }

  private async assertEmployeesInCompany(
    tenantId: string,
    companyId: string,
    employeeIds: string[],
  ): Promise<void> {
    const count = await this.prisma.unscoped.employee.count({
      where: {
        tenantId,
        companyId,
        deletedAt: null,
        id: { in: employeeIds },
      },
    });
    if (count !== employeeIds.length) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'One or more employees do not belong to this company',
      });
    }
  }

  private async countEnrolledEmployees(
    tenantId: string,
    companyId: string,
    scheduleId: string,
  ): Promise<number> {
    return this.prisma.unscoped.employee.count({
      where: {
        tenantId,
        companyId,
        deletedAt: null,
        employmentStatus: EmploymentStatus.active,
        payScheduleId: scheduleId,
      },
    });
  }

  private toRecord(
    row: PaySchedule,
    employeesCount: number,
    asOfDateOnly: string,
  ): PayScheduleRecord {
    const frequency = row.frequency as PayScheduleFrequency;
    const status = row.status as SharedPayScheduleStatus;
    const nextCutOffDate =
      status === 'active'
        ? computeNextCutOffDate(frequency, row.cutOffRule, row.cutOffDay, asOfDateOnly)
        : null;
    const nextPayDate =
      status === 'active'
        ? computeNextPayDate(frequency, row.paymentDayRule, row.paymentDay, asOfDateOnly, nextCutOffDate)
        : null;

    return {
      id: row.id,
      tenantId: row.tenantId,
      companyId: row.companyId,
      name: row.name,
      frequency,
      cutOffRule: row.cutOffRule,
      cutOffDay: row.cutOffDay,
      paymentDayRule: row.paymentDayRule,
      paymentDay: row.paymentDay,
      currency: row.currency,
      autoProcess: row.autoProcess,
      isDefault: row.isDefault,
      status,
      employeesCount,
      nextCutOffDate,
      nextPayDate,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
