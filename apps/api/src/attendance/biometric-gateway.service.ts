import { createHash, timingSafeEqual } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AttendanceDeviceStatus,
  AttendanceRecordStatus,
  AttendanceReviewStatus,
  AttendanceSource,
  AuditAction,
  SyncStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SensitiveFieldService } from '../crypto/sensitive-field.service';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';

export interface NormalizedBiometricPunch {
  employeeNumber?: string;
  employeeId?: string;
  punchTime: string;
  punchType?: 'in' | 'out' | 'auto';
  localId?: string;
}

export interface BiometricIngestResult {
  deviceId: string;
  processedCount: number;
  createdCount: number;
  updatedCount: number;
  skippedDuplicates: number;
  anomalyCount: number;
  unmatchedEmployees: string[];
}

const CLOCK_SKEW_THRESHOLD_MS = 10 * 60 * 1000; // 10 minutes (OFFLINE_SYNC.md)

function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed, 'utf8').digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Parses ZKTeco ADMS `ATTLOG` tab-separated lines:
 * `PIN\tYYYY-MM-DD HH:mm:ss\tStatus(0=in,1=out)\tVerify\tWorkCode`
 */
export function parseZktecoAttlog(raw: string): NormalizedBiometricPunch[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const punches: NormalizedBiometricPunch[] = [];

  for (const line of lines) {
    const parts = line.split('\t').map((p) => p.trim());
    if (parts.length < 2) continue;
    const [pin, timestamp, statusCode] = parts;
    if (!pin || !timestamp) continue;
    const isoCandidate = timestamp.includes('T')
      ? timestamp
      : timestamp.replace(' ', 'T') + (timestamp.endsWith('Z') ? '' : 'Z');
    const punchType =
      statusCode === '0' || statusCode === '4'
        ? 'in'
        : statusCode === '1' || statusCode === '5'
          ? 'out'
          : 'auto';
    punches.push({
      employeeNumber: pin,
      punchTime: isoCandidate,
      punchType,
    });
  }
  return punches;
}

@Injectable()
export class BiometricGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly sensitiveFields: SensitiveFieldService,
    private readonly auditService: AuditService,
  ) {}

  async ingestFromHardwareWebhook(input: {
    deviceToken: string;
    deviceId?: string;
    deviceIdentifier?: string;
    punches?: NormalizedBiometricPunch[];
    zktecoRaw?: string;
  }): Promise<BiometricIngestResult> {
    if (!input.deviceToken?.trim()) {
      throw new UnauthorizedException({
        code: 'DEVICE_TOKEN_REQUIRED',
        message: 'Missing x-device-token authentication header',
      });
    }
    if (!input.deviceId && !input.deviceIdentifier) {
      throw new BadRequestException({
        code: 'DEVICE_IDENTIFIER_REQUIRED',
        message: 'Provide either deviceId or deviceIdentifier (serial number)',
      });
    }

    const device = await this.prisma.unscoped.attendanceDevice.findFirst({
      where: {
        deletedAt: null,
        ...(input.deviceId
          ? { id: input.deviceId }
          : { deviceIdentifier: input.deviceIdentifier }),
      },
    });

    if (!device) {
      throw new NotFoundException({
        code: 'DEVICE_NOT_FOUND',
        message: 'Biometric terminal not found',
      });
    }

    if (device.status !== AttendanceDeviceStatus.active || device.suspicious) {
      throw new ForbiddenException({
        code: 'DEVICE_NOT_ACTIVE',
        message: 'Biometric terminal is revoked or flagged as suspicious',
      });
    }

    const storedToken = device.deviceTokenEncrypted
      ? this.safeReveal(device.deviceTokenEncrypted)
      : null;

    if (!storedToken || !this.constantTimeEquals(storedToken, input.deviceToken.trim())) {
      throw new UnauthorizedException({
        code: 'INVALID_DEVICE_TOKEN',
        message: 'Invalid biometric device token',
      });
    }

    const punches = input.zktecoRaw
      ? parseZktecoAttlog(input.zktecoRaw)
      : (input.punches ?? []);

    return this.processPunches({
      tenantId: device.tenantId,
      companyId: device.companyId,
      deviceId: device.id,
      punches,
    });
  }

  async ingestFromAdmin(
    companyId: string,
    deviceId: string,
    input: { punches?: NormalizedBiometricPunch[]; zktecoRaw?: string },
    user: AuthenticatedUser,
  ): Promise<BiometricIngestResult> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const device = await this.prisma.unscoped.attendanceDevice.findFirst({
      where: { id: deviceId, companyId, tenantId: company.tenantId, deletedAt: null },
    });
    if (!device) {
      throw new NotFoundException({
        code: 'DEVICE_NOT_FOUND',
        message: 'Attendance device not found',
      });
    }
    if (device.status !== AttendanceDeviceStatus.active) {
      throw new BadRequestException({
        code: 'DEVICE_REVOKED',
        message: 'Cannot ingest punches for a revoked device',
      });
    }

    const punches = input.zktecoRaw
      ? parseZktecoAttlog(input.zktecoRaw)
      : (input.punches ?? []);

    return this.processPunches({
      tenantId: company.tenantId,
      companyId,
      deviceId: device.id,
      punches,
      actorUserId: user.id,
    });
  }

  private async processPunches(input: {
    tenantId: string;
    companyId: string;
    deviceId: string;
    punches: NormalizedBiometricPunch[];
    actorUserId?: string;
  }): Promise<BiometricIngestResult> {
    if (input.punches.length === 0) {
      throw new BadRequestException({
        code: 'NO_PUNCHES',
        message: 'No biometric punches were provided',
      });
    }

    const now = new Date();
    let createdCount = 0;
    let updatedCount = 0;
    let skippedDuplicates = 0;
    let anomalyCount = 0;
    const unmatchedEmployees: string[] = [];

    for (const punch of input.punches) {
      const punchDate = new Date(punch.punchTime);
      if (Number.isNaN(punchDate.getTime())) continue;

      const employee = await this.prisma.unscoped.employee.findFirst({
        where: {
          tenantId: input.tenantId,
          companyId: input.companyId,
          ...(punch.employeeId
            ? { id: punch.employeeId }
            : { employeeNumber: punch.employeeNumber }),
        },
        select: { id: true },
      });

      if (!employee) {
        unmatchedEmployees.push(punch.employeeNumber || punch.employeeId || 'unknown');
        continue;
      }

      const localId =
        punch.localId ||
        deterministicUuid(
          `${input.deviceId}:${employee.id}:${punchDate.toISOString()}:${punch.punchType ?? 'auto'}`,
        );

      const existingByLocalId = await this.prisma.unscoped.attendanceRecord.findUnique({
        where: {
          employeeId_localId: { employeeId: employee.id, localId },
        },
      });
      if (existingByLocalId) {
        skippedDuplicates += 1;
        continue;
      }

      const dayStart = new Date(
        Date.UTC(
          punchDate.getUTCFullYear(),
          punchDate.getUTCMonth(),
          punchDate.getUTCDate(),
        ),
      );
      const clockSkew = Math.abs(now.getTime() - punchDate.getTime()) > CLOCK_SKEW_THRESHOLD_MS;
      if (clockSkew) anomalyCount += 1;

      const existingDayRecord = await this.prisma.unscoped.attendanceRecord.findFirst({
        where: {
          employeeId: employee.id,
          date: dayStart,
        },
        orderBy: { createdAt: 'desc' },
      });

      const isOut =
        punch.punchType === 'out' ||
        (punch.punchType !== 'in' &&
          Boolean(existingDayRecord?.clockInAt && !existingDayRecord.clockOutAt));

      if (existingDayRecord && isOut && !existingDayRecord.clockOutAt) {
        await this.prisma.unscoped.attendanceRecord.update({
          where: { id: existingDayRecord.id },
          data: {
            clockOutAt: punchDate,
            clockOutServerAt: now,
            syncedAt: now,
            syncStatus: SyncStatus.synced,
            timeAnomaly: existingDayRecord.timeAnomaly || clockSkew,
            payrollEligible: existingDayRecord.payrollEligible && !clockSkew,
            reviewStatus:
              existingDayRecord.timeAnomaly || clockSkew
                ? AttendanceReviewStatus.pending_manager
                : existingDayRecord.reviewStatus,
          },
        });
        updatedCount += 1;
      } else {
        await this.prisma.unscoped.attendanceRecord.create({
          data: {
            employeeId: employee.id,
            date: dayStart,
            clockInAt: isOut ? null : punchDate,
            clockOutAt: isOut ? punchDate : null,
            clockInServerAt: isOut ? null : now,
            clockOutServerAt: isOut ? now : null,
            source: AttendanceSource.biometric,
            status: AttendanceRecordStatus.present,
            deviceId: input.deviceId,
            localId,
            syncedAt: now,
            syncStatus: SyncStatus.synced,
            timeAnomaly: clockSkew,
            payrollEligible: !clockSkew,
            reviewStatus: clockSkew
              ? AttendanceReviewStatus.pending_manager
              : AttendanceReviewStatus.none,
          },
        });
        createdCount += 1;
      }
    }

    await this.prisma.unscoped.attendanceDevice.update({
      where: { id: input.deviceId },
      data: { lastSeenAt: now },
    });

    await this.auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId ?? 'biometric-gateway',
      action: AuditAction.update,
      module: 'attendance',
      recordId: input.deviceId,
      newValue: {
        actionDetail: 'biometric_gateway_ingest',
        processedCount: createdCount + updatedCount,
        createdCount,
        updatedCount,
        skippedDuplicates,
        anomalyCount,
      },
    });

    return {
      deviceId: input.deviceId,
      processedCount: createdCount + updatedCount,
      createdCount,
      updatedCount,
      skippedDuplicates,
      anomalyCount,
      unmatchedEmployees,
    };
  }

  private safeReveal(encrypted: string): string | null {
    try {
      return this.sensitiveFields.reveal(encrypted);
    } catch {
      return null;
    }
  }

  private constantTimeEquals(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }
}
