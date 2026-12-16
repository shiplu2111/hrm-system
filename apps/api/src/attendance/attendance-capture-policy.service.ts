import { Injectable } from '@nestjs/common';
import {
  AttendanceDeviceStatus,
  AuditAction,
  Prisma,
} from '@prisma/client';
import type {
  AttendanceCaptureChannelConfig,
  AttendanceCaptureChannelKey,
  AttendanceCapturePolicyRecord,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { CompanyScopeService } from '../organization/company-scope.service';
import type { UpdateAttendanceCapturePolicyDto } from './dto/attendance-capture-policy.dto';

export const DEFAULT_CAPTURE_CHANNELS: AttendanceCaptureChannelConfig[] = [
  {
    key: 'mobile',
    name: 'Mobile App GPS & Selfie',
    description:
      'Employees clock in via iOS/Android app with GPS lock and optional live selfie verification.',
    enabled: true,
    requiresPhoto: true,
    requiresGeofence: true,
    allowedRoles: 'All Employees',
  },
  {
    key: 'web',
    name: 'Web Browser Clock-In',
    description:
      'Portal-based clock in with IP whitelist restriction and network subnet validation.',
    enabled: true,
    requiresPhoto: false,
    requiresGeofence: false,
    allowedRoles: 'Office & Remote Staff',
  },
  {
    key: 'biometric',
    name: 'Biometric & RFID Terminals',
    description:
      'Physical hardware terminals at office turnstiles with fingerprint and RFID card readers.',
    enabled: true,
    requiresPhoto: false,
    requiresGeofence: true,
    allowedRoles: 'On-site Staff',
  },
  {
    key: 'qr',
    name: 'Dynamic QR Code Kiosk',
    description:
      'Wall-mounted tablet displaying a cryptographic rotating QR code for staff scanning.',
    enabled: true,
    requiresPhoto: true,
    requiresGeofence: true,
    allowedRoles: 'All Employees',
  },
  {
    key: 'face',
    name: 'Facial Recognition Terminal',
    description:
      'Contactless AI face terminal with 3D liveness detection and anti-spoofing.',
    enabled: false,
    requiresPhoto: true,
    requiresGeofence: true,
    allowedRoles: 'Executive & HQ Staff',
  },
  {
    key: 'bot',
    name: 'Slack / Teams Bot Punch',
    description:
      'Quick check-in commands (/clockin) directly inside Slack or Microsoft Teams channels.',
    enabled: false,
    requiresPhoto: false,
    requiresGeofence: false,
    allowedRoles: 'Remote Only',
  },
];

@Injectable()
export class AttendanceCapturePolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    private readonly auditService: AuditService,
  ) {}

  async get(companyId: string): Promise<AttendanceCapturePolicyRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);

    const [row, activeDevicesCount, geofenceLocationsCount] = await Promise.all([
      this.prisma.unscoped.attendanceCapturePolicy.findFirst({
        where: { tenantId: company.tenantId, companyId },
      }),
      this.prisma.unscoped.attendanceDevice.count({
        where: {
          tenantId: company.tenantId,
          companyId,
          deletedAt: null,
          status: AttendanceDeviceStatus.active,
        },
      }),
      this.prisma.unscoped.location.count({
        where: {
          companyId,
          lat: { not: null },
          lng: { not: null },
          geofenceRadiusM: { not: null },
        },
      }),
    ]);

    if (!row) {
      return {
        companyId,
        isConfigured: false,
        channels: DEFAULT_CAPTURE_CHANNELS.map((c) => ({ ...c })),
        singleDevicePolicy: true,
        blockMockLocation: true,
        requireSelfieGlobal: true,
        offlineSyncAllowed: true,
        biometricThresholdPct: 92,
        qrExpirySeconds: 15,
        gpsToleranceMeters: 25,
        activeDevicesCount,
        geofenceLocationsCount,
        updatedAt: null,
      };
    }

    return {
      companyId,
      isConfigured: true,
      channels: this.mergeChannels(row.channelsJson),
      singleDevicePolicy: row.singleDevicePolicy,
      blockMockLocation: row.blockMockLocation,
      requireSelfieGlobal: row.requireSelfieGlobal,
      offlineSyncAllowed: row.offlineSyncAllowed,
      biometricThresholdPct: row.biometricThresholdPct,
      qrExpirySeconds: row.qrExpirySeconds,
      gpsToleranceMeters: row.gpsToleranceMeters,
      activeDevicesCount,
      geofenceLocationsCount,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async update(
    companyId: string,
    dto: UpdateAttendanceCapturePolicyDto,
    user: AuthenticatedUser,
  ): Promise<AttendanceCapturePolicyRecord> {
    const company = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.attendanceCapturePolicy.findFirst({
      where: { tenantId: company.tenantId, companyId },
    });

    const normalizedChannels = this.normalizeIncomingChannels(dto.channels);

    const saved = existing
      ? await this.prisma.unscoped.attendanceCapturePolicy.update({
          where: { id: existing.id },
          data: {
            channelsJson: normalizedChannels as unknown as Prisma.InputJsonValue,
            singleDevicePolicy: dto.singleDevicePolicy,
            blockMockLocation: dto.blockMockLocation,
            requireSelfieGlobal: dto.requireSelfieGlobal,
            offlineSyncAllowed: dto.offlineSyncAllowed,
            biometricThresholdPct: dto.biometricThresholdPct,
            qrExpirySeconds: dto.qrExpirySeconds,
            gpsToleranceMeters: dto.gpsToleranceMeters,
            updatedBy: user.id,
          },
        })
      : await this.prisma.unscoped.attendanceCapturePolicy.create({
          data: {
            tenantId: company.tenantId,
            companyId,
            channelsJson: normalizedChannels as unknown as Prisma.InputJsonValue,
            singleDevicePolicy: dto.singleDevicePolicy,
            blockMockLocation: dto.blockMockLocation,
            requireSelfieGlobal: dto.requireSelfieGlobal,
            offlineSyncAllowed: dto.offlineSyncAllowed,
            biometricThresholdPct: dto.biometricThresholdPct,
            qrExpirySeconds: dto.qrExpirySeconds,
            gpsToleranceMeters: dto.gpsToleranceMeters,
            updatedBy: user.id,
          },
        });

    await this.auditService.log({
      tenantId: company.tenantId,
      userId: user.id,
      action: existing ? AuditAction.update : AuditAction.create,
      module: 'attendance_capture_policy',
      recordId: saved.id,
      oldValue: existing
        ? {
            singleDevicePolicy: existing.singleDevicePolicy,
            blockMockLocation: existing.blockMockLocation,
            requireSelfieGlobal: existing.requireSelfieGlobal,
            offlineSyncAllowed: existing.offlineSyncAllowed,
            biometricThresholdPct: existing.biometricThresholdPct,
            qrExpirySeconds: existing.qrExpirySeconds,
            gpsToleranceMeters: existing.gpsToleranceMeters,
            channelsCount: this.mergeChannels(existing.channelsJson).filter((c) => c.enabled).length,
          }
        : undefined,
      newValue: {
        singleDevicePolicy: saved.singleDevicePolicy,
        blockMockLocation: saved.blockMockLocation,
        requireSelfieGlobal: saved.requireSelfieGlobal,
        offlineSyncAllowed: saved.offlineSyncAllowed,
        biometricThresholdPct: saved.biometricThresholdPct,
        qrExpirySeconds: saved.qrExpirySeconds,
        gpsToleranceMeters: saved.gpsToleranceMeters,
        enabledChannels: normalizedChannels.filter((c) => c.enabled).map((c) => c.key),
      },
    });

    return this.get(companyId);
  }

  private normalizeIncomingChannels(
    incoming: UpdateAttendanceCapturePolicyDto['channels'],
  ): AttendanceCaptureChannelConfig[] {
    const byKey = new Map<AttendanceCaptureChannelKey, AttendanceCaptureChannelConfig>();
    for (const c of incoming) {
      byKey.set(c.key, {
        key: c.key,
        name: c.name.trim() || c.key,
        description: c.description.trim(),
        enabled: c.enabled,
        requiresPhoto: c.requiresPhoto,
        requiresGeofence: c.requiresGeofence,
        allowedRoles: c.allowedRoles.trim() || 'All Employees',
      });
    }

    return DEFAULT_CAPTURE_CHANNELS.map((def) => {
      const override = byKey.get(def.key);
      return override
        ? {
            ...def,
            name: override.name || def.name,
            description: override.description || def.description,
            enabled: override.enabled,
            requiresPhoto: override.requiresPhoto,
            requiresGeofence: override.requiresGeofence,
            allowedRoles: override.allowedRoles || def.allowedRoles,
          }
        : { ...def };
    });
  }

  private mergeChannels(raw: unknown): AttendanceCaptureChannelConfig[] {
    if (!Array.isArray(raw)) {
      return DEFAULT_CAPTURE_CHANNELS.map((c) => ({ ...c }));
    }
    const byKey = new Map<string, Record<string, unknown>>();
    for (const item of raw) {
      if (item && typeof item === 'object' && 'key' in item) {
        const key = String((item as Record<string, unknown>).key);
        byKey.set(key, item as Record<string, unknown>);
      }
    }

    return DEFAULT_CAPTURE_CHANNELS.map((def) => {
      const saved = byKey.get(def.key);
      if (!saved) return { ...def };
      return {
        key: def.key,
        name: typeof saved.name === 'string' && saved.name ? saved.name : def.name,
        description:
          typeof saved.description === 'string' && saved.description
            ? saved.description
            : def.description,
        enabled:
          typeof saved.enabled === 'boolean' ? saved.enabled : def.enabled,
        requiresPhoto:
          typeof saved.requiresPhoto === 'boolean'
            ? saved.requiresPhoto
            : def.requiresPhoto,
        requiresGeofence:
          typeof saved.requiresGeofence === 'boolean'
            ? saved.requiresGeofence
            : def.requiresGeofence,
        allowedRoles:
          typeof saved.allowedRoles === 'string' && saved.allowedRoles
            ? saved.allowedRoles
            : def.allowedRoles,
      };
    });
  }
}
