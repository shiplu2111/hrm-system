import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import type {
  TenantSetupStatusView,
  TenantSetupStepDefinition,
  TenantSetupStepKey,
  TenantSetupWorkDay,
} from '@hrm/shared-types';
import { AuditService } from '../../audit/audit.service';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../database/prisma.service';
import { resolvePlatformRegionalDefaults } from '../../platform/settings/regional-defaults.helper';
import { EmployeesService } from '../../employees/employees.service';
import { BrandingService } from '../../settings/branding.service';
import {
  CompleteTenantSetupDto,
  SetupBrandingDto,
  SetupCompanyProfileDto,
  SetupLocationsDepartmentsDto,
  SetupWorkScheduleDto,
} from './dto/tenant-setup.dto';

interface StoredSetupState {
  currentStep?: TenantSetupStepKey;
  completedSteps?: TenantSetupStepKey[];
  skippedSteps?: TenantSetupStepKey[];
  startedAt?: string | null;
  completedAt?: string | null;
}

const STEP_META: Array<{
  key: TenantSetupStepKey;
  title: string;
  description: string;
  required: boolean;
}> = [
  {
    key: 'company_profile',
    title: 'Company Profile & Fiscal Year',
    description: 'Confirm your organization name, fiscal year start, timezone, and date formatting.',
    required: true,
  },
  {
    key: 'locations_departments',
    title: 'Locations & Departments',
    description: 'Set up your primary office/branch location and initial departments.',
    required: true,
  },
  {
    key: 'work_schedule',
    title: 'Work Schedule & Shift',
    description: 'Define working days, standard shift hours, and attendance grace minutes.',
    required: true,
  },
  {
    key: 'branding',
    title: 'Workspace Branding',
    description: 'Customize portal title, accent color, and email sender name (optional).',
    required: false,
  },
  {
    key: 'team_invite',
    title: 'Team Kickstart & Launch',
    description: 'Optionally add your first employee record and unlock your dashboard.',
    required: false,
  },
];

const MANDATORY_STEP_KEYS: TenantSetupStepKey[] = [
  'company_profile',
  'locations_departments',
  'work_schedule',
];

const DEFAULT_WORK_DAYS: TenantSetupWorkDay[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

function parseStoredState(raw: unknown): Required<StoredSetupState> {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const validKeys = new Set<TenantSetupStepKey>(STEP_META.map((s) => s.key));
  const filterKeys = (list: unknown): TenantSetupStepKey[] =>
    Array.isArray(list)
      ? list.filter((k): k is TenantSetupStepKey => typeof k === 'string' && validKeys.has(k as TenantSetupStepKey))
      : [];

  const currentStepRaw = obj.currentStep;
  const currentStep: TenantSetupStepKey =
    typeof currentStepRaw === 'string' && validKeys.has(currentStepRaw as TenantSetupStepKey)
      ? (currentStepRaw as TenantSetupStepKey)
      : 'company_profile';

  return {
    currentStep,
    completedSteps: Array.from(new Set(filterKeys(obj.completedSteps))),
    skippedSteps: Array.from(new Set(filterKeys(obj.skippedSteps))),
    startedAt: typeof obj.startedAt === 'string' ? obj.startedAt : null,
    completedAt: typeof obj.completedAt === 'string' ? obj.completedAt : null,
  };
}

function formatTimeHm(date: Date | null | undefined, fallback: string): string {
  if (!date) return fallback;
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function toDbTime(hm: string): Date {
  return new Date(`1970-01-01T${hm}:00.000Z`);
}

function hasEditSettingsPermission(user: AuthenticatedUser): boolean {
  return (user.permissions ?? []).some(
    (p) => p.module === 'settings' && p.action === 'edit',
  );
}

@Injectable()
export class TenantSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly brandingService: BrandingService,
    private readonly employeesService: EmployeesService,
    private readonly audit: AuditService,
  ) {}

  private assertTenantId(user: AuthenticatedUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Tenant context is required for company setup.',
      });
    }
    return user.tenantId;
  }

  async getStatus(user: AuthenticatedUser): Promise<TenantSetupStatusView> {
    const tenantId = this.assertTenantId(user);
    const [tenant, companies, branding] = await Promise.all([
      this.prisma.unscoped.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          name: true,
          subdomain: true,
          setupCompleted: true,
          setupState: true,
        },
      }),
      this.prisma.unscoped.company.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
        include: {
          country: {
            select: {
              isoCode: true,
              name: true,
              currency: true,
              timezone: true,
              dateFormat: true,
            },
          },
          locations: {
            orderBy: { createdAt: 'asc' },
            select: { id: true, name: true, address: true, timezone: true },
          },
          departments: {
            orderBy: { name: 'asc' },
            select: { id: true, name: true },
          },
          shifts: {
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: {
              id: true,
              name: true,
              startTime: true,
              endTime: true,
              graceMinutes: true,
              weekendRule: true,
            },
          },
          _count: {
            select: {
              locations: true,
              departments: true,
              shifts: true,
              employees: true,
            },
          },
        },
      }),
      this.brandingService.getBranding(tenantId),
    ]);

    if (!tenant || companies.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Workspace company record was not found for this tenant.',
      });
    }

    const company = companies[0];
    const progress = parseStoredState(tenant.setupState);

    // If setupCompleted is already true (existing/demo tenant), treat all mandatory steps complete
    const completedSet = new Set<TenantSetupStepKey>(progress.completedSteps);
    const skippedSet = new Set<TenantSetupStepKey>(progress.skippedSteps);
    if (tenant.setupCompleted) {
      for (const s of MANDATORY_STEP_KEYS) completedSet.add(s);
    }

    const steps: TenantSetupStepDefinition[] = STEP_META.map((meta) => ({
      key: meta.key,
      title: meta.title,
      description: meta.description,
      required: meta.required,
      completed: completedSet.has(meta.key),
      skipped: !completedSet.has(meta.key) && skippedSet.has(meta.key),
    }));

    const primaryShift = company.shifts[0];
    const weekendObj =
      primaryShift?.weekendRule &&
      typeof primaryShift.weekendRule === 'object' &&
      !Array.isArray(primaryShift.weekendRule)
        ? (primaryShift.weekendRule as Record<string, unknown>)
        : null;
    const storedWorkDays = Array.isArray(weekendObj?.workDays)
      ? (weekendObj!.workDays.filter((d): d is TenantSetupWorkDay => typeof d === 'string') as TenantSetupWorkDay[])
      : DEFAULT_WORK_DAYS;

    return {
      setupCompleted: tenant.setupCompleted,
      canConfigure: hasEditSettingsPermission(user),
      tenant: {
        id: tenant.id,
        name: tenant.name,
        subdomain: tenant.subdomain,
        countryIso: company.country?.isoCode ?? null,
        countryName: company.country?.name ?? null,
        currency: company.payrollBaseCurrency ?? company.country?.currency ?? null,
        timezone: company.timezone ?? company.country?.timezone ?? null,
      },
      company: {
        id: company.id,
        name: company.name,
        financialYearStart: company.financialYearStart,
        payrollBaseCurrency: company.payrollBaseCurrency ?? company.country?.currency ?? null,
        timezone: company.timezone ?? company.country?.timezone ?? 'UTC',
        dateFormat: company.dateFormat ?? company.country?.dateFormat ?? 'DD/MM/YYYY',
        numberFormat: company.numberFormat ?? '1,234.56',
        defaultLanguage:
          company.defaultLanguage ??
          (await resolvePlatformRegionalDefaults(this.prisma)).defaultLanguage,
      },
      progress: {
        currentStep: progress.currentStep,
        completedSteps: Array.from(completedSet),
        skippedSteps: Array.from(skippedSet),
        startedAt: progress.startedAt,
        completedAt: progress.completedAt,
      },
      steps,
      counts: company._count,
      locations: company.locations,
      departments: company.departments,
      workSchedule: {
        shiftId: primaryShift?.id ?? null,
        shiftName: primaryShift?.name ?? 'Standard Office Shift',
        startTime: formatTimeHm(primaryShift?.startTime, '09:00'),
        endTime: formatTimeHm(primaryShift?.endTime, '18:00'),
        graceMinutes: primaryShift?.graceMinutes ?? 15,
        workDays: storedWorkDays.length > 0 ? storedWorkDays : DEFAULT_WORK_DAYS,
      },
      branding: {
        appTitle: branding.appTitle ?? null,
        primaryColor: branding.primaryColor,
        emailSenderName: branding.emailSenderName ?? null,
      },
    };
  }

  private async getPrimaryTenantAndCompany(tenantId: string) {
    const [tenant, company] = await Promise.all([
      this.prisma.unscoped.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, name: true, setupCompleted: true, setupState: true },
      }),
      this.prisma.unscoped.company.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    if (!tenant || !company) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Company workspace not found for this tenant.',
      });
    }

    return { tenant, company };
  }

  private buildUpdatedState(
    existingRaw: unknown,
    stepCompleted: TenantSetupStepKey | null,
    stepSkipped: TenantSetupStepKey | null,
    nextStep: TenantSetupStepKey,
  ): StoredSetupState {
    const parsed = parseStoredState(existingRaw);
    const completed = new Set<TenantSetupStepKey>(parsed.completedSteps);
    const skipped = new Set<TenantSetupStepKey>(parsed.skippedSteps);

    if (stepCompleted) {
      completed.add(stepCompleted);
      skipped.delete(stepCompleted);
    }
    if (stepSkipped) {
      skipped.add(stepSkipped);
      completed.delete(stepSkipped);
    }

    return {
      currentStep: nextStep,
      completedSteps: Array.from(completed),
      skippedSteps: Array.from(skipped),
      startedAt: parsed.startedAt ?? new Date().toISOString(),
      completedAt: parsed.completedAt,
    };
  }

  async saveCompanyProfile(
    user: AuthenticatedUser,
    dto: SetupCompanyProfileDto,
  ): Promise<TenantSetupStatusView> {
    const tenantId = this.assertTenantId(user);
    const { tenant, company } = await this.getPrimaryTenantAndCompany(tenantId);
    const nextState = this.buildUpdatedState(
      tenant.setupState,
      'company_profile',
      null,
      'locations_departments',
    );

    await this.prisma.unscoped.$transaction(async (tx) => {
      await tx.tenant.update({
        where: { id: tenantId },
        data: {
          name: dto.tenantName.trim(),
          setupState: nextState as Prisma.InputJsonValue,
        },
      });
      await tx.company.update({
        where: { id: company.id },
        data: {
          name: dto.companyName.trim(),
          financialYearStart: dto.financialYearStart,
          timezone: dto.timezone.trim(),
          dateFormat: dto.dateFormat.trim(),
          numberFormat: dto.numberFormat.trim(),
          defaultLanguage: dto.defaultLanguage.trim(),
        },
      });
    });

    await this.audit.log({
      tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'tenant_setup',
      recordId: company.id,
      newValue: { step: 'company_profile', companyName: dto.companyName.trim() },
    });

    return this.getStatus(user);
  }

  async saveLocationsDepartments(
    user: AuthenticatedUser,
    dto: SetupLocationsDepartmentsDto,
  ): Promise<TenantSetupStatusView> {
    const tenantId = this.assertTenantId(user);
    const { tenant, company } = await this.getPrimaryTenantAndCompany(tenantId);

    const cleanedDepartments = Array.from(
      new Set(
        dto.departments
          .map((d) => d.trim())
          .filter((d) => d.length > 0),
      ),
    );
    if (cleanedDepartments.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'At least one department name is required.',
      });
    }

    const nextState = this.buildUpdatedState(
      tenant.setupState,
      'locations_departments',
      null,
      'work_schedule',
    );

    await this.prisma.unscoped.$transaction(async (tx) => {
      const existingLoc = await tx.location.findFirst({
        where: { companyId: company.id },
        orderBy: { createdAt: 'asc' },
      });

      if (existingLoc) {
        await tx.location.update({
          where: { id: existingLoc.id },
          data: {
            name: dto.locationName.trim(),
            address: dto.locationAddress?.trim() || existingLoc.address,
            timezone: dto.locationTimezone?.trim() || company.timezone || existingLoc.timezone,
          },
        });
      } else {
        await tx.location.create({
          data: {
            companyId: company.id,
            name: dto.locationName.trim(),
            address: dto.locationAddress?.trim() || null,
            timezone: dto.locationTimezone?.trim() || company.timezone || null,
          },
        });
      }

      const existingDepts = await tx.department.findMany({
        where: { companyId: company.id },
        select: { name: true },
      });
      const existingNames = new Set(existingDepts.map((d) => d.name.toLowerCase()));

      for (const deptName of cleanedDepartments) {
        if (!existingNames.has(deptName.toLowerCase())) {
          await tx.department.create({
            data: {
              companyId: company.id,
              name: deptName,
            },
          });
          existingNames.add(deptName.toLowerCase());
        }
      }

      await tx.tenant.update({
        where: { id: tenantId },
        data: { setupState: nextState as Prisma.InputJsonValue },
      });
    });

    await this.audit.log({
      tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'tenant_setup',
      recordId: company.id,
      newValue: {
        step: 'locations_departments',
        locationName: dto.locationName.trim(),
        departments: cleanedDepartments,
      },
    });

    return this.getStatus(user);
  }

  async saveWorkSchedule(
    user: AuthenticatedUser,
    dto: SetupWorkScheduleDto,
  ): Promise<TenantSetupStatusView> {
    const tenantId = this.assertTenantId(user);
    const { tenant, company } = await this.getPrimaryTenantAndCompany(tenantId);
    const nextState = this.buildUpdatedState(
      tenant.setupState,
      'work_schedule',
      null,
      'branding',
    );

    const workDays = Array.from(new Set(dto.workDays));
    await this.prisma.unscoped.$transaction(async (tx) => {
      const existingShift = await tx.shift.findFirst({
        where: { companyId: company.id },
        orderBy: { createdAt: 'asc' },
      });

      if (existingShift) {
        await tx.shift.update({
          where: { id: existingShift.id },
          data: {
            name: dto.shiftName.trim(),
            startTime: toDbTime(dto.startTime),
            endTime: toDbTime(dto.endTime),
            graceMinutes: dto.graceMinutes,
            weekendRule: { workDays } as Prisma.InputJsonValue,
          },
        });
      } else {
        await tx.shift.create({
          data: {
            companyId: company.id,
            name: dto.shiftName.trim(),
            startTime: toDbTime(dto.startTime),
            endTime: toDbTime(dto.endTime),
            graceMinutes: dto.graceMinutes,
            weekendRule: { workDays } as Prisma.InputJsonValue,
          },
        });
      }

      await tx.tenant.update({
        where: { id: tenantId },
        data: { setupState: nextState as Prisma.InputJsonValue },
      });
    });

    await this.audit.log({
      tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'tenant_setup',
      recordId: company.id,
      newValue: {
        step: 'work_schedule',
        shiftName: dto.shiftName.trim(),
        startTime: dto.startTime,
        endTime: dto.endTime,
        workDays,
      },
    });

    return this.getStatus(user);
  }

  async saveBranding(
    user: AuthenticatedUser,
    dto: SetupBrandingDto,
  ): Promise<TenantSetupStatusView> {
    const tenantId = this.assertTenantId(user);
    const { tenant, company } = await this.getPrimaryTenantAndCompany(tenantId);

    const skipped = Boolean(dto.skip);
    if (!skipped) {
      await this.brandingService.updateBranding(
        tenantId,
        {
          ...(dto.appTitle?.trim() ? { appTitle: dto.appTitle.trim() } : {}),
          ...(dto.primaryColor ? { primaryColor: dto.primaryColor } : {}),
          ...(dto.emailSenderName?.trim()
            ? { emailSenderName: dto.emailSenderName.trim() }
            : {}),
        },
        user.id,
      );
    }

    const nextState = this.buildUpdatedState(
      tenant.setupState,
      skipped ? null : 'branding',
      skipped ? 'branding' : null,
      'team_invite',
    );

    await this.prisma.unscoped.tenant.update({
      where: { id: tenantId },
      data: { setupState: nextState as Prisma.InputJsonValue },
    });

    await this.audit.log({
      tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'tenant_setup',
      recordId: company.id,
      newValue: { step: 'branding', skipped },
    });

    return this.getStatus(user);
  }

  async completeSetup(
    user: AuthenticatedUser,
    dto: CompleteTenantSetupDto,
  ): Promise<TenantSetupStatusView> {
    const tenantId = this.assertTenantId(user);
    const statusBefore = await this.getStatus(user);

    const completedSet = new Set(statusBefore.progress.completedSteps);
    const missingSteps = MANDATORY_STEP_KEYS.filter((k) => !completedSet.has(k));

    if (
      missingSteps.length > 0 ||
      statusBefore.counts.locations < 1 ||
      statusBefore.counts.departments < 1 ||
      statusBefore.counts.shifts < 1
    ) {
      throw new BadRequestException({
        code: 'MANDATORY_SETUP_INCOMPLETE',
        message:
          'Complete all mandatory company setup steps (Company Profile, Location & Departments, and Work Schedule) before accessing the dashboard.',
        details: {
          missingSteps,
          counts: statusBefore.counts,
        },
      });
    }

    const shouldCreateEmployee = Boolean(
      !dto.skipInvite &&
        dto.firstEmployee?.firstName?.trim() &&
        dto.firstEmployee?.lastName?.trim(),
    );

    if (shouldCreateEmployee && dto.firstEmployee) {
      const empInput = dto.firstEmployee;
      const targetDept = empInput.departmentName
        ? statusBefore.departments.find(
            (d) =>
              d.name.toLowerCase() === empInput.departmentName!.trim().toLowerCase(),
          ) ?? statusBefore.departments[0]
        : statusBefore.departments[0];
      const primaryLocation = statusBefore.locations[0];
      const nextEmpNum =
        empInput.employeeNumber?.trim() ||
        `EMP-${String(statusBefore.counts.employees + 1).padStart(4, '0')}`;

      await this.employeesService.createEmployee({
        companyId: statusBefore.company.id,
        employeeNumber: nextEmpNum,
        firstName: empInput.firstName.trim(),
        lastName: empInput.lastName.trim(),
        departmentId: targetDept?.id,
        workLocationId: primaryLocation?.id,
        hireDate: empInput.hireDate || new Date().toISOString().slice(0, 10),
        ...(empInput.workEmail?.trim()
          ? {
              personalInfo: {
                contact: { email: empInput.workEmail.trim().toLowerCase() },
              },
            }
          : {}),
      } as any);
    }

    const { tenant, company } = await this.getPrimaryTenantAndCompany(tenantId);
    const nextState = this.buildUpdatedState(
      tenant.setupState,
      shouldCreateEmployee ? 'team_invite' : null,
      shouldCreateEmployee ? null : 'team_invite',
      'team_invite',
    );
    nextState.completedAt = new Date().toISOString();

    await this.prisma.unscoped.tenant.update({
      where: { id: tenantId },
      data: {
        setupCompleted: true,
        setupState: nextState as Prisma.InputJsonValue,
      },
    });

    await this.audit.log({
      tenantId,
      userId: user.id,
      action: AuditAction.update,
      module: 'tenant_setup',
      recordId: company.id,
      newValue: {
        setupCompleted: true,
        createdFirstEmployee: shouldCreateEmployee,
      },
    });

    return this.getStatus(user);
  }
}
