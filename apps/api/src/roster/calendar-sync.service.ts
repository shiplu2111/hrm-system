import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { LeaveRequestStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';

export type CalendarSyncScope = 'company' | 'personal';

export interface CalendarFeedLinks {
  scope: CalendarSyncScope;
  icsUrl: string;
  webcalUrl: string;
  googleCalendarSubscribeUrl: string;
  outlookSubscribeUrl: string;
}

interface CalendarTokenPayload {
  tenantId: string;
  companyId: string;
  employeeId: string | null;
  scope: CalendarSyncScope;
}

function getApiPublicBase(): string {
  return (
    process.env.API_PUBLIC_URL ??
    process.env.APP_URL ??
    (process.env.NODE_ENV === 'production' ? 'https://api.monohr.io' : 'http://localhost:3000')
  ).replace(/\/$/, '');
}

function getCalendarSigningKey(): string {
  return (
    process.env.JWT_SECRET ||
    process.env.FIELD_ENCRYPTION_KEY ||
    'dev-calendar-feed-secret-change-in-prod'
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days),
  );
}

function formatIcsDateTime(date: Date, timeSource: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(timeSource.getUTCHours()).padStart(2, '0');
  const mm = String(timeSource.getUTCMinutes()).padStart(2, '0');
  const ss = String(timeSource.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

@Injectable()
export class CalendarSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
  ) {}

  async getFeedLinks(
    companyId: string,
    scope: CalendarSyncScope,
    user: AuthenticatedUser,
  ): Promise<CalendarFeedLinks> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const effectiveScope: CalendarSyncScope =
      scope === 'personal' && user.employeeId ? 'personal' : 'company';

    const token = this.signToken({
      tenantId: company.tenantId,
      companyId,
      employeeId: effectiveScope === 'personal' ? (user.employeeId ?? null) : null,
      scope: effectiveScope,
    });

    const icsUrl = `${getApiPublicBase()}/api/v1/integrations/calendar/feed.ics?token=${encodeURIComponent(token)}`;
    const webcalUrl = icsUrl.replace(/^https?:\/\//i, 'webcal://');
    const googleCalendarSubscribeUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`;
    const outlookSubscribeUrl = `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(icsUrl)}&name=${encodeURIComponent(`${company.name} HR Calendar`)}`;

    return {
      scope: effectiveScope,
      icsUrl,
      webcalUrl,
      googleCalendarSubscribeUrl,
      outlookSubscribeUrl,
    };
  }

  async generateIcsForUser(
    companyId: string,
    scope: CalendarSyncScope,
    user: AuthenticatedUser,
  ): Promise<{ filename: string; ics: string }> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const effectiveScope: CalendarSyncScope =
      scope === 'personal' && user.employeeId ? 'personal' : 'company';

    const ics = await this.buildIcsFeed({
      tenantId: company.tenantId,
      companyId,
      employeeId: effectiveScope === 'personal' ? (user.employeeId ?? null) : null,
      scope: effectiveScope,
    });

    return {
      filename: `${company.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${effectiveScope}-calendar.ics`,
      ics,
    };
  }

  async generateIcsFromToken(token: string): Promise<string> {
    const payload = this.verifyToken(token);
    return this.buildIcsFeed(payload);
  }

  private async buildIcsFeed(payload: CalendarTokenPayload): Promise<string> {
    const company = await this.prisma.unscoped.company.findFirst({
      where: { id: payload.companyId, tenantId: payload.tenantId },
      select: { id: true, name: true },
    });
    const calendarName = company
      ? `${company.name} — Leaves, Holidays & Shifts`
      : 'MONO-HR Leave & Shift Calendar';

    const windowStart = addUtcDays(new Date(), -60);
    const windowEnd = addUtcDays(new Date(), 180);

    const [leaves, holidays, rosters] = await Promise.all([
      this.prisma.unscoped.leaveRequest.findMany({
        where: {
          status: LeaveRequestStatus.approved,
          endDate: { gte: windowStart },
          startDate: { lte: windowEnd },
          employee: {
            companyId: payload.companyId,
            tenantId: payload.tenantId,
            ...(payload.employeeId ? { id: payload.employeeId } : {}),
          },
        },
        include: {
          employee: { select: { firstName: true, lastName: true } },
          leaveType: { select: { name: true } },
        },
        take: 500,
      }),
      this.prisma.unscoped.holiday.findMany({
        where: {
          companyId: payload.companyId,
          tenantId: payload.tenantId,
          date: { gte: windowStart, lte: windowEnd },
        },
        take: 250,
      }),
      this.prisma.unscoped.roster.findMany({
        where: {
          date: { gte: windowStart, lte: windowEnd },
          employee: {
            companyId: payload.companyId,
            tenantId: payload.tenantId,
            ...(payload.employeeId ? { id: payload.employeeId } : {}),
          },
        },
        include: {
          employee: { select: { firstName: true, lastName: true } },
          shift: { select: { name: true, startTime: true, endTime: true } },
          location: { select: { name: true } },
        },
        take: 500,
      }),
    ]);

    const dtstamp = formatIcsDateTime(new Date(), new Date());
    const events: string[] = [];

    for (const leave of leaves) {
      const empName = `${leave.employee.firstName} ${leave.employee.lastName}`.trim();
      const dtStart = formatIcsDate(leave.startDate);
      const dtEnd = formatIcsDate(addUtcDays(leave.endDate, 1));
      events.push(
        [
          'BEGIN:VEVENT',
          `UID:leave-${leave.id}@monohr.io`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART;VALUE=DATE:${dtStart}`,
          `DTEND;VALUE=DATE:${dtEnd}`,
          `SUMMARY:${escapeIcsText(`[Leave] ${empName} — ${leave.leaveType.name}`)}`,
          leave.reason
            ? `DESCRIPTION:${escapeIcsText(leave.reason)}`
            : 'DESCRIPTION:Approved Leave',
          'END:VEVENT',
        ].join('\r\n'),
      );
    }

    for (const holiday of holidays) {
      const dtStart = formatIcsDate(holiday.date);
      const dtEnd = formatIcsDate(addUtcDays(holiday.date, 1));
      events.push(
        [
          'BEGIN:VEVENT',
          `UID:holiday-${holiday.id}@monohr.io`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART;VALUE=DATE:${dtStart}`,
          `DTEND;VALUE=DATE:${dtEnd}`,
          `SUMMARY:${escapeIcsText(`[Holiday] ${holiday.name}`)}`,
          `DESCRIPTION:${escapeIcsText(`Scope: ${holiday.scope}`)}`,
          'END:VEVENT',
        ].join('\r\n'),
      );
    }

    for (const roster of rosters) {
      const empName = `${roster.employee.firstName} ${roster.employee.lastName}`.trim();
      const dtStart = formatIcsDateTime(roster.date, roster.shift.startTime);
      const isOvernight =
        roster.shift.endTime.getUTCHours() < roster.shift.startTime.getUTCHours();
      const endDate = isOvernight ? addUtcDays(roster.date, 1) : roster.date;
      const dtEnd = formatIcsDateTime(endDate, roster.shift.endTime);

      events.push(
        [
          'BEGIN:VEVENT',
          `UID:shift-${roster.id}@monohr.io`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART:${dtStart}`,
          `DTEND:${dtEnd}`,
          `SUMMARY:${escapeIcsText(`[Shift] ${roster.shift.name} — ${empName}`)}`,
          ...(roster.location?.name
            ? [`LOCATION:${escapeIcsText(roster.location.name)}`]
            : []),
          'END:VEVENT',
        ].join('\r\n'),
      );
    }

    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//MONO-HR//Leave & Shift Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
      ...events,
      'END:VCALENDAR',
      '',
    ].join('\r\n');
  }

  private signToken(payload: CalendarTokenPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', getCalendarSigningKey())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyToken(token: string): CalendarTokenPayload {
    const [encoded, sig] = (token || '').split('.');
    if (!encoded || !sig) {
      throw new UnauthorizedException({
        code: 'INVALID_CALENDAR_TOKEN',
        message: 'Invalid calendar feed token.',
      });
    }
    const expectedSig = createHmac('sha256', getCalendarSigningKey())
      .update(encoded)
      .digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
      throw new UnauthorizedException({
        code: 'INVALID_CALENDAR_TOKEN',
        message: 'Calendar feed signature mismatch.',
      });
    }
    return JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as CalendarTokenPayload;
  }
}
