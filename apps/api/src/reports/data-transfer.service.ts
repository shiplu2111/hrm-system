import { Injectable } from '@nestjs/common';
import {
  AttendanceRecordStatus,
  AttendanceSource,
  AuditAction,
  EmploymentStatus,
  Prisma,
} from '@prisma/client';
import type {
  DataExportTemplateRecord,
  DataImportEntity,
  DataImportExecuteResult,
  DataImportPreviewResult,
  DataImportValidationRow,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SubscriptionService } from '../billing/subscription.service';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import { canRunReportCategory } from './report-access';

function pickField(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function parseDateValue(raw: string): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

@Injectable()
export class DataTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly auditService: AuditService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  async listExportTemplates(
    companyId: string,
    user: AuthenticatedUser,
  ): Promise<DataExportTemplateRecord[]> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);

    const [employeeCount, attendanceCount, leaveCount, payrollPeriodCount] =
      await Promise.all([
        this.prisma.unscoped.employee.count({
          where: { tenantId: company.tenantId, companyId, deletedAt: null },
        }),
        this.prisma.unscoped.attendanceRecord.count({
          where: { employee: { tenantId: company.tenantId, companyId } },
        }),
        this.prisma.unscoped.leaveRequest.count({
          where: { employee: { tenantId: company.tenantId, companyId } },
        }),
        this.prisma.unscoped.payrollPeriod.count({
          where: { companyId, company: { tenantId: company.tenantId } },
        }),
      ]);

    const templates: DataExportTemplateRecord[] = [
      {
        id: 'tpl-employees',
        entity: 'Employee Master Directory',
        reportId: 'hr.headcount',
        module: 'employee',
        description:
          'Active workforce directory including employee numbers, departments, hire dates, and statuses.',
        recordCount: employeeCount,
        availableFormats: ['csv', 'xlsx'],
      },
      {
        id: 'tpl-payroll',
        entity: 'Payroll Register & Totals',
        reportId: 'payroll.register',
        module: 'payroll',
        description:
          'Company payroll periods, gross earnings, statutory deductions, and net payouts.',
        recordCount: payrollPeriodCount,
        availableFormats: ['csv', 'xlsx'],
      },
      {
        id: 'tpl-attendance',
        entity: 'Daily Attendance Logs',
        reportId: 'attendance.daily',
        module: 'attendance',
        description:
          'Clock-in/out timestamps, attendance status, and server-verified punch records.',
        recordCount: attendanceCount,
        availableFormats: ['csv', 'xlsx'],
      },
      {
        id: 'tpl-leave',
        entity: 'Absence & Leave Ledger',
        reportId: 'attendance.absence',
        module: 'leave',
        description:
          'Employee absence records and approved/pending leave requests.',
        recordCount: leaveCount,
        availableFormats: ['csv', 'xlsx'],
      },
    ];

    return templates.filter((tpl) => {
      if (tpl.module === 'payroll') return canRunReportCategory(user, 'payroll');
      if (tpl.module === 'attendance' || tpl.module === 'leave') {
        return canRunReportCategory(user, 'attendance');
      }
      return canRunReportCategory(user, 'hr');
    });
  }

  async previewImport(
    companyId: string,
    entity: DataImportEntity,
    rows: Array<Record<string, unknown>>,
  ): Promise<DataImportPreviewResult> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const detectedColumns = Array.from(
      new Set(rows.flatMap((r) => Object.keys(r))),
    );

    if (entity === 'employees') {
      const existingEmployees = await this.prisma.unscoped.employee.findMany({
        where: { tenantId: company.tenantId, companyId, deletedAt: null },
        select: { employeeNumber: true, personalInfo: true },
      });
      const existingEmails = new Set(
        existingEmployees
          .map((e) =>
            String(
              ((e.personalInfo as Record<string, unknown> | null)?.email as string) ??
                '',
            )
              .trim()
              .toLowerCase(),
          )
          .filter(Boolean),
      );

      const validationRows: DataImportValidationRow[] = rows.map((row, idx) => {
        const firstName = pickField(row, ['firstName', 'first_name', 'First Name']);
        const lastName = pickField(row, ['lastName', 'last_name', 'Last Name']);
        const fullName = pickField(row, ['fullName', 'full_name', 'Full Name', 'name']);
        const email = pickField(row, ['email', 'workEmail', 'work_email', 'email_addr', 'Email']).toLowerCase();
        const hireDateRaw = pickField(row, ['hireDate', 'hire_date', 'join_date', 'Hire Date']);

        const label =
          [firstName, lastName].filter(Boolean).join(' ') ||
          fullName ||
          email ||
          `Row ${idx + 1}`;

        if (!firstName && !fullName) {
          return {
            rowNumber: idx + 1,
            label,
            status: 'error',
            message: 'Missing firstName / fullName.',
          };
        }
        if (!email || !email.includes('@')) {
          return {
            rowNumber: idx + 1,
            label,
            status: 'error',
            message: 'Missing or invalid email address.',
          };
        }
        if (existingEmails.has(email)) {
          return {
            rowNumber: idx + 1,
            label,
            status: 'warning',
            message: `Email ${email} already exists and will be skipped.`,
          };
        }
        if (hireDateRaw && !parseDateValue(hireDateRaw)) {
          return {
            rowNumber: idx + 1,
            label,
            status: 'warning',
            message: `Unrecognized hireDate "${hireDateRaw}"; today's date will be used.`,
          };
        }

        return {
          rowNumber: idx + 1,
          label,
          status: 'valid',
          message: 'Ready to import.',
        };
      });

      return {
        entity,
        totalRows: rows.length,
        validCount: validationRows.filter((r) => r.status === 'valid').length,
        warningCount: validationRows.filter((r) => r.status === 'warning').length,
        errorCount: validationRows.filter((r) => r.status === 'error').length,
        detectedColumns,
        requiredFields: ['firstName (or fullName)', 'email'],
        rows: validationRows,
      };
    }

    // entity === 'attendance'
    const employees = await this.prisma.unscoped.employee.findMany({
      where: { tenantId: company.tenantId, companyId, deletedAt: null },
      select: { employeeNumber: true },
    });
    const knownNumbers = new Set(
      employees.map((e) => e.employeeNumber.trim().toUpperCase()),
    );

    const validationRows: DataImportValidationRow[] = rows.map((row, idx) => {
      const empNumber = pickField(row, [
        'employeeNumber',
        'employee_number',
        'emp_id',
        'Employee ID',
      ]).toUpperCase();
      const dateRaw = pickField(row, ['date', 'attendance_date', 'Date']);
      const clockInRaw = pickField(row, ['clockIn', 'clock_in', 'clockInAt', 'Clock In']);

      const label = empNumber ? `${empNumber} (${dateRaw || 'no date'})` : `Row ${idx + 1}`;
      if (!empNumber || !knownNumbers.has(empNumber)) {
        return {
          rowNumber: idx + 1,
          label,
          status: 'error',
          message: empNumber
            ? `Employee number "${empNumber}" not found in company.`
            : 'Missing employeeNumber.',
        };
      }
      if (!dateRaw || !parseDateValue(dateRaw)) {
        return {
          rowNumber: idx + 1,
          label,
          status: 'error',
          message: 'Missing or invalid attendance date (YYYY-MM-DD).',
        };
      }
      if (!clockInRaw) {
        return {
          rowNumber: idx + 1,
          label,
          status: 'warning',
          message: 'No clockIn timestamp; record will be marked present without clock-in time.',
        };
      }

      return {
        rowNumber: idx + 1,
        label,
        status: 'valid',
        message: 'Ready to import.',
      };
    });

    return {
      entity,
      totalRows: rows.length,
      validCount: validationRows.filter((r) => r.status === 'valid').length,
      warningCount: validationRows.filter((r) => r.status === 'warning').length,
      errorCount: validationRows.filter((r) => r.status === 'error').length,
      detectedColumns,
      requiredFields: ['employeeNumber', 'date'],
      rows: validationRows,
    };
  }

  async executeImport(
    companyId: string,
    entity: DataImportEntity,
    rows: Array<Record<string, unknown>>,
    user: AuthenticatedUser,
  ): Promise<DataImportExecuteResult> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    let importedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    if (entity === 'employees') {
      const existingEmployees = await this.prisma.unscoped.employee.findMany({
        where: { tenantId: company.tenantId, companyId },
        select: { employeeNumber: true, personalInfo: true },
      });
      const existingEmails = new Set(
        existingEmployees
          .map((e) =>
            String(
              ((e.personalInfo as Record<string, unknown> | null)?.email as string) ??
                '',
            )
              .trim()
              .toLowerCase(),
          )
          .filter(Boolean),
      );
      let seq = existingEmployees.length + 1;

      await this.prisma.unscoped.$transaction(async (tx) => {
        for (let idx = 0; idx < rows.length; idx++) {
          const row = rows[idx]!;
          let firstName = pickField(row, ['firstName', 'first_name', 'First Name']);
          let lastName = pickField(row, ['lastName', 'last_name', 'Last Name']);
          if (!firstName) {
            const fullName = pickField(row, ['fullName', 'full_name', 'Full Name', 'name']);
            if (fullName) {
              const parts = fullName.split(/\s+/);
              firstName = parts[0] ?? '';
              lastName = parts.slice(1).join(' ') || '-';
            }
          }
          if (!lastName) lastName = '-';

          const email = pickField(row, [
            'email',
            'workEmail',
            'work_email',
            'email_addr',
            'Email',
          ]).toLowerCase();

          if (!firstName || !email || !email.includes('@')) {
            skippedCount += 1;
            errors.push(`Row ${idx + 1}: Missing required name or valid email.`);
            continue;
          }
          if (existingEmails.has(email)) {
            skippedCount += 1;
            continue;
          }

          const providedNumber = pickField(row, [
            'employeeNumber',
            'employee_number',
            'emp_id',
            'Employee ID',
          ]);
          const employeeNumber =
            providedNumber || `EMP-${String(seq++).padStart(4, '0')}`;
          const hireDateRaw = pickField(row, [
            'hireDate',
            'hire_date',
            'join_date',
            'Hire Date',
          ]);
          const hireDate = parseDateValue(hireDateRaw) ?? new Date();

          await this.subscriptions.assertEmployeeSeats(company.tenantId, importedCount + 1);

          await tx.employee.create({
            data: {
              tenantId: company.tenantId,
              companyId,
              employeeNumber,
              firstName,
              lastName,
              personalInfo: { email } as Prisma.InputJsonValue,
              employmentStatus: EmploymentStatus.active,
              hireDate,
            },
          });
          existingEmails.add(email);
          importedCount += 1;
        }
      });
    } else {
      const employees = await this.prisma.unscoped.employee.findMany({
        where: { tenantId: company.tenantId, companyId, deletedAt: null },
        select: { id: true, employeeNumber: true },
      });
      const empByNumber = new Map(
        employees.map((e) => [e.employeeNumber.trim().toUpperCase(), e.id]),
      );

      await this.prisma.unscoped.$transaction(async (tx) => {
        for (let idx = 0; idx < rows.length; idx++) {
          const row = rows[idx]!;
          const empNumber = pickField(row, [
            'employeeNumber',
            'employee_number',
            'emp_id',
            'Employee ID',
          ]).toUpperCase();
          const employeeId = empByNumber.get(empNumber);
          const dateRaw = pickField(row, ['date', 'attendance_date', 'Date']);
          const dateVal = parseDateValue(dateRaw);

          if (!employeeId || !dateVal) {
            skippedCount += 1;
            errors.push(`Row ${idx + 1}: Unknown employeeNumber or invalid date.`);
            continue;
          }

          const dateOnly = new Date(
            Date.UTC(
              dateVal.getUTCFullYear(),
              dateVal.getUTCMonth(),
              dateVal.getUTCDate(),
            ),
          );
          const clockInRaw = pickField(row, ['clockIn', 'clock_in', 'clockInAt', 'Clock In']);
          const clockOutRaw = pickField(row, ['clockOut', 'clock_out', 'clockOutAt', 'Clock Out']);
          const clockInAt = clockInRaw ? parseDateValue(`${dateRaw}T${clockInRaw}`) ?? parseDateValue(clockInRaw) : null;
          const clockOutAt = clockOutRaw ? parseDateValue(`${dateRaw}T${clockOutRaw}`) ?? parseDateValue(clockOutRaw) : null;

          const existing = await tx.attendanceRecord.findFirst({
            where: { employeeId, date: dateOnly },
            select: { id: true },
          });

          if (existing) {
            await tx.attendanceRecord.update({
              where: { id: existing.id },
              data: {
                clockInAt,
                clockOutAt,
                clockInServerAt: clockInAt,
                clockOutServerAt: clockOutAt,
              },
            });
          } else {
            await tx.attendanceRecord.create({
              data: {
                employeeId,
                date: dateOnly,
                clockInAt,
                clockOutAt,
                clockInServerAt: clockInAt,
                clockOutServerAt: clockOutAt,
                source: AttendanceSource.manual,
                status: AttendanceRecordStatus.present,
              },
            });
          }
          importedCount += 1;
        }
      });
    }

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.create,
      module: 'reports.data_import',
      recordId: companyId,
      newValue: {
        entity,
        totalRows: rows.length,
        importedCount,
        skippedCount,
      },
    });

    return {
      entity,
      importedCount,
      skippedCount,
      errors: errors.slice(0, 20),
    };
  }
}
