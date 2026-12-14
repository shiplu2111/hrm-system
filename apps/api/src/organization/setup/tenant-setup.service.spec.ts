import { BadRequestException } from '@nestjs/common';
import { TenantSetupService } from './tenant-setup.service';

describe('TenantSetupService', () => {
  const ownerUser = {
    id: 'user-owner-1',
    tenantId: 'tenant-1',
    roleId: 'role-owner-1',
    employeeId: null,
    permissions: [{ module: 'settings', action: 'edit' }],
  } as any;

  function buildService(overrides?: {
    setupCompleted?: boolean;
    setupState?: unknown;
    locationsCount?: number;
    departmentsCount?: number;
    shiftsCount?: number;
  }) {
    const state = {
      setupCompleted: overrides?.setupCompleted ?? false,
      setupState: overrides?.setupState ?? {
        currentStep: 'company_profile',
        completedSteps: [],
        skippedSteps: [],
      },
      locationsCount: overrides?.locationsCount ?? 0,
      departmentsCount: overrides?.departmentsCount ?? 0,
      shiftsCount: overrides?.shiftsCount ?? 0,
    };

    const tx = {
      tenant: {
        update: jest.fn(async ({ data }: any) => {
          if (data.setupCompleted !== undefined) state.setupCompleted = data.setupCompleted;
          if (data.setupState !== undefined) state.setupState = data.setupState;
          return { id: 'tenant-1', ...data };
        }),
      },
      company: {
        update: jest.fn(async () => ({ id: 'company-1' })),
      },
      location: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async () => {
          state.locationsCount += 1;
          return { id: 'loc-1', name: 'Headquarters' };
        }),
        update: jest.fn(async () => ({ id: 'loc-1' })),
      },
      department: {
        findMany: jest.fn(async () => []),
        create: jest.fn(async ({ data }: any) => {
          state.departmentsCount += 1;
          return { id: `dept-${state.departmentsCount}`, name: data.name };
        }),
      },
      shift: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async () => {
          state.shiftsCount += 1;
          return { id: 'shift-1', name: 'Standard Shift' };
        }),
        update: jest.fn(async () => ({ id: 'shift-1' })),
      },
    };

    const mockPrisma = {
      unscoped: {
        tenant: {
          findUnique: jest.fn(async () => ({
            id: 'tenant-1',
            name: 'New Corp',
            subdomain: 'newcorp',
            setupCompleted: state.setupCompleted,
            setupState: state.setupState,
          })),
          update: tx.tenant.update,
        },
        company: {
          findFirst: jest.fn(async () => ({
            id: 'company-1',
            tenantId: 'tenant-1',
            name: 'New Corp HQ',
            timezone: 'Asia/Dhaka',
          })),
          findMany: jest.fn(async () => [
            {
              id: 'company-1',
              tenantId: 'tenant-1',
              name: 'New Corp HQ',
              financialYearStart: 1,
              payrollBaseCurrency: 'BDT',
              timezone: 'Asia/Dhaka',
              dateFormat: 'DD/MM/YYYY',
              numberFormat: '1,234.56',
              defaultLanguage: 'en',
              country: {
                isoCode: 'BD',
                name: 'Bangladesh',
                currency: 'BDT',
                timezone: 'Asia/Dhaka',
                dateFormat: 'DD/MM/YYYY',
              },
              locations: state.locationsCount > 0 ? [{ id: 'loc-1', name: 'HQ', address: null, timezone: 'Asia/Dhaka' }] : [],
              departments: state.departmentsCount > 0 ? [{ id: 'dept-1', name: 'Engineering' }] : [],
              shifts: state.shiftsCount > 0 ? [{ id: 'shift-1', name: 'Standard Office Shift', startTime: new Date('1970-01-01T09:00:00Z'), endTime: new Date('1970-01-01T18:00:00Z'), graceMinutes: 15, weekendRule: { workDays: ['mon', 'tue', 'wed', 'thu', 'fri'] } }] : [],
              _count: {
                locations: state.locationsCount,
                departments: state.departmentsCount,
                shifts: state.shiftsCount,
                employees: 0,
              },
            },
          ]),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      },
    };

    const mockBranding = {
      getBranding: jest.fn(async () => ({
        appTitle: 'New Corp Portal',
        primaryColor: '#2563EB',
        emailSenderName: 'People Team',
      })),
      updateBranding: jest.fn(async () => undefined),
    };

    const mockEmployees = {
      createEmployee: jest.fn(async () => ({ id: 'emp-1' })),
    };

    const mockAudit = {
      log: jest.fn(async () => undefined),
    };

    const service = new TenantSetupService(
      mockPrisma as any,
      mockBranding as any,
      mockEmployees as any,
      mockAudit as any,
    );

    return { service, state, mockBranding, mockEmployees, mockAudit, tx };
  }

  it('blocks completing setup when mandatory steps or required DB records are missing', async () => {
    const { service } = buildService({
      setupCompleted: false,
      setupState: {
        currentStep: 'company_profile',
        completedSteps: ['company_profile'],
        skippedSteps: [],
      },
      locationsCount: 0,
      departmentsCount: 0,
      shiftsCount: 0,
    });

    await expect(service.completeSetup(ownerUser, { skipInvite: true })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('persists mandatory steps one by one, allows skipping optional steps, and unlocks setupCompleted', async () => {
    const { service, state, mockBranding } = buildService();

    await service.saveCompanyProfile(ownerUser, {
      tenantName: 'Dhaka FinTech',
      companyName: 'Dhaka FinTech Ltd',
      financialYearStart: 7,
      timezone: 'Asia/Dhaka',
      dateFormat: 'DD/MM/YYYY',
      numberFormat: '1,234.56',
      defaultLanguage: 'en',
    });

    await service.saveLocationsDepartments(ownerUser, {
      locationName: 'Gulshan HQ',
      locationAddress: 'Road 11, Dhaka',
      departments: ['Engineering', 'People Ops'],
    });

    await service.saveWorkSchedule(ownerUser, {
      shiftName: 'Regular Shift',
      startTime: '09:30',
      endTime: '18:30',
      graceMinutes: 15,
      workDays: ['sun', 'mon', 'tue', 'wed', 'thu'],
    });

    // Skip optional branding step
    const afterSkip = await service.saveBranding(ownerUser, { skip: true });
    expect(mockBranding.updateBranding).not.toHaveBeenCalled();
    expect(afterSkip.progress.skippedSteps).toContain('branding');

    // Complete setup skipping optional employee invite
    const finished = await service.completeSetup(ownerUser, { skipInvite: true });
    expect(state.setupCompleted).toBe(true);
    expect(finished.setupCompleted).toBe(true);
    expect(finished.progress.completedSteps).toEqual(
      expect.arrayContaining(['company_profile', 'locations_departments', 'work_schedule']),
    );
    expect(finished.progress.skippedSteps).toEqual(
      expect.arrayContaining(['branding', 'team_invite']),
    );
  });
});
