import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  AuditAction,
  type ScheduledReport,
  ScheduledReportFrequency,
  ScheduledReportStatus,
} from '@prisma/client';
import type {
  ReportCategory,
  ReportExportFormat,
  ScheduledReportFrequency as SharedFrequency,
  ScheduledReportRecord,
  ScheduledReportStatus as SharedStatus,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import { MailService } from '../settings/mail.service';
import { SmtpSettingsService } from '../settings/smtp-settings.service';
import type {
  CreateScheduledReportDto,
  UpdateScheduledReportDto,
} from './dto/scheduled-report.dto';
import { canRunReportCategory } from './report-access';
import { findReportDefinition } from './reports.constants';
import { ReportsService } from './reports.service';

export function computeNextRunAt(
  frequency: SharedFrequency,
  from = new Date(),
): Date {
  const next = new Date(
    Date.UTC(
      from.getUTCFullYear(),
      from.getUTCMonth(),
      from.getUTCDate(),
      8,
      0,
      0,
      0,
    ),
  );

  if (frequency === 'daily') {
    if (next <= from) {
      next.setUTCDate(next.getUTCDate() + 1);
    }
    return next;
  }

  if (frequency === 'weekly') {
    // Next Monday 08:00 UTC
    const day = next.getUTCDay();
    const diff = (8 - day) % 7 || 7;
    next.setUTCDate(next.getUTCDate() + diff);
    return next;
  }

  if (frequency === 'monthly') {
    // 1st of next month 08:00 UTC
    return new Date(
      Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1, 8, 0, 0, 0),
    );
  }

  // quarterly: 1st of next quarter 08:00 UTC
  const currentQuarter = Math.floor(from.getUTCMonth() / 3);
  const nextQuarterMonth = (currentQuarter + 1) * 3;
  return new Date(
    Date.UTC(from.getUTCFullYear(), nextQuarterMonth, 1, 8, 0, 0, 0),
  );
}

@Injectable()
export class ScheduledReportsService {
  private readonly logger = new Logger(ScheduledReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly reportsService: ReportsService,
    private readonly smtpSettingsService: SmtpSettingsService,
    private readonly mailService: MailService,
    private readonly auditService: AuditService,
  ) {}

  async list(companyId: string): Promise<ScheduledReportRecord[]> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const rows = await this.prisma.unscoped.scheduledReport.findMany({
      where: { tenantId: company.tenantId, companyId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toRecord(row));
  }

  async create(
    companyId: string,
    dto: CreateScheduledReportDto,
    user: AuthenticatedUser,
  ): Promise<ScheduledReportRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const definition = findReportDefinition(dto.reportId);
    if (!definition) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: `Report "${dto.reportId}" was not found`,
      });
    }
    if (!canRunReportCategory(user, definition.category)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: `You don't have access to ${definition.category} reports`,
      });
    }

    const recipients = Array.from(
      new Set(dto.recipients.map((r) => r.trim().toLowerCase()).filter(Boolean)),
    );

    const row = await this.prisma.unscoped.scheduledReport.create({
      data: {
        tenantId: company.tenantId,
        companyId,
        reportId: definition.id,
        reportName: definition.title,
        category: definition.category,
        frequency: dto.frequency as ScheduledReportFrequency,
        format: dto.format,
        recipients,
        nextRunAt: computeNextRunAt(dto.frequency),
        status: ScheduledReportStatus.active,
        createdById: user.id,
      },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.create,
      module: 'reports.scheduled',
      recordId: row.id,
      newValue: {
        reportId: row.reportId,
        frequency: row.frequency,
        format: row.format,
        recipients: row.recipients,
      },
    });

    return this.toRecord(row);
  }

  async update(
    companyId: string,
    scheduleId: string,
    dto: UpdateScheduledReportDto,
    user: AuthenticatedUser,
  ): Promise<ScheduledReportRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.scheduledReport.findFirst({
      where: { id: scheduleId, tenantId: company.tenantId, companyId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Scheduled report not found',
      });
    }

    const nextFrequency =
      (dto.frequency as ScheduledReportFrequency | undefined) ??
      existing.frequency;
    const nextRunAt =
      dto.frequency && dto.frequency !== existing.frequency
        ? computeNextRunAt(dto.frequency)
        : existing.nextRunAt;

    const recipients = dto.recipients
      ? Array.from(
          new Set(
            dto.recipients.map((r) => r.trim().toLowerCase()).filter(Boolean),
          ),
        )
      : existing.recipients;

    const updated = await this.prisma.unscoped.scheduledReport.update({
      where: { id: existing.id },
      data: {
        frequency: nextFrequency,
        format: dto.format ?? existing.format,
        recipients,
        status: (dto.status as ScheduledReportStatus | undefined) ?? existing.status,
        nextRunAt,
      },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'reports.scheduled',
      recordId: updated.id,
      oldValue: {
        frequency: existing.frequency,
        format: existing.format,
        status: existing.status,
        recipients: existing.recipients,
      },
      newValue: {
        frequency: updated.frequency,
        format: updated.format,
        status: updated.status,
        recipients: updated.recipients,
      },
    });

    return this.toRecord(updated);
  }

  async remove(
    companyId: string,
    scheduleId: string,
    user: AuthenticatedUser,
  ): Promise<{ id: string; deleted: boolean }> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.scheduledReport.findFirst({
      where: { id: scheduleId, tenantId: company.tenantId, companyId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Scheduled report not found',
      });
    }

    await this.prisma.unscoped.scheduledReport.delete({
      where: { id: existing.id },
    });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: AuditAction.delete,
      module: 'reports.scheduled',
      recordId: existing.id,
      oldValue: {
        reportId: existing.reportId,
        reportName: existing.reportName,
      },
    });

    return { id: existing.id, deleted: true };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async processDueSchedules(): Promise<void> {
    const now = new Date();
    const due = await this.prisma.unscoped.scheduledReport.findMany({
      where: {
        status: ScheduledReportStatus.active,
        nextRunAt: { lte: now },
      },
      take: 25,
    });

    for (const schedule of due) {
      try {
        const format = (schedule.format === 'xlsx' ? 'xlsx' : 'csv') as ReportExportFormat;
        const payload = await this.reportsService.exportForSchedule(
          schedule.companyId,
          schedule.reportId,
          format,
        );
        const smtp = await this.smtpSettingsService.resolveDecryptedSettings(
          schedule.companyId,
        );
        const previewNote =
          typeof payload.buffer === 'string'
            ? payload.buffer.slice(0, 4000)
            : `Binary ${format.toUpperCase()} report generated (${payload.buffer.byteLength} bytes).`;

        for (const recipient of schedule.recipients) {
          await this.mailService.sendMail({
            settings: smtp,
            to: recipient,
            subject: `[Scheduled Report] ${schedule.reportName}`,
            text: `Your ${schedule.frequency} scheduled report "${schedule.reportName}" (${payload.filename}) is ready.\n\n${previewNote}`,
            html: `<p>Your <strong>${schedule.frequency}</strong> scheduled report <strong>${schedule.reportName}</strong> (<code>${payload.filename}</code>) has been generated.</p>`,
          });
        }

        await this.prisma.unscoped.scheduledReport.update({
          where: { id: schedule.id },
          data: {
            lastRunAt: now,
            lastRunStatus: 'sent',
            nextRunAt: computeNextRunAt(schedule.frequency as SharedFrequency, now),
          },
        });
      } catch (err) {
        this.logger.warn(
          `Scheduled report ${schedule.id} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        await this.prisma.unscoped.scheduledReport.update({
          where: { id: schedule.id },
          data: {
            lastRunAt: now,
            lastRunStatus: 'failed',
            nextRunAt: computeNextRunAt(schedule.frequency as SharedFrequency, now),
          },
        });
      }
    }
  }

  private toRecord(row: ScheduledReport): ScheduledReportRecord {
    return {
      id: row.id,
      companyId: row.companyId,
      reportId: row.reportId,
      reportName: row.reportName,
      category: row.category as ReportCategory,
      frequency: row.frequency as SharedFrequency,
      format: (row.format === 'xlsx' ? 'xlsx' : 'csv') as ReportExportFormat,
      recipients: row.recipients,
      nextRunAt: row.nextRunAt.toISOString(),
      lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
      lastRunStatus: row.lastRunStatus,
      status: row.status as SharedStatus,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
