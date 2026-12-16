import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { AuditAction } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { OrganizationService } from './organization.service';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const LOCATION_ID = '44444444-4444-4444-8444-444444444444';

const mockUser: AuthenticatedUser = {
  id: USER_ID,
  tenantId: TENANT_ID,
  roleId: 'role-admin',
  roleName: 'Admin',
  employeeId: null,
  email: 'admin@example.com',
  permissions: [],
};

describe('OrganizationService (Company Profile, Logo & Branches)', () => {
  let service: OrganizationService;
  let prisma: {
    unscoped: {
      company: { findFirst: jest.Mock; update: jest.Mock };
      location: {
        findMany: jest.Mock;
        findFirst: jest.Mock;
        create: jest.Mock;
        update: jest.Mock;
        updateMany: jest.Mock;
        delete: jest.Mock;
      };
      $transaction: jest.Mock;
    };
  };
  let companyScope: { assertCompanyInTenant: jest.Mock };
  let storageService: { upload: jest.Mock; delete: jest.Mock; exists: jest.Mock; read: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      unscoped: {
        company: {
          findFirst: jest.fn(),
          update: jest.fn(),
        },
        location: {
          findMany: jest.fn(),
          findFirst: jest.fn(),
          create: jest.fn(),
          update: jest.fn(),
          updateMany: jest.fn(),
          delete: jest.fn(),
        },
        $transaction: jest.fn(async (fn) =>
          fn({
            location: prisma.unscoped.location,
          }),
        ),
      },
    };
    companyScope = {
      assertCompanyInTenant: jest.fn().mockResolvedValue({
        id: COMPANY_ID,
        tenantId: TENANT_ID,
        name: 'Demo Corp',
      }),
    };
    storageService = {
      upload: jest.fn().mockResolvedValue('stored-key'),
      delete: jest.fn().mockResolvedValue(undefined),
      exists: jest.fn().mockResolvedValue(true),
      read: jest.fn().mockResolvedValue({
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
        meta: { contentType: 'image/png', size: 12, originalName: 'logo.png' },
      }),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };

    service = new OrganizationService(
      prisma as never,
      companyScope as never,
      storageService as never,
      auditService as never,
    );
  });

  it('returns company profile fields with hasLogo flag', async () => {
    const now = new Date('2026-12-16T08:00:00.000Z');
    prisma.unscoped.company.findFirst.mockResolvedValue({
      id: COMPANY_ID,
      name: 'Demo Corp',
      legalName: 'Demo Corp Pty Ltd',
      industry: 'tech',
      companySize: '100',
      foundedYear: 2020,
      website: 'https://demo.example.com',
      logoStorageKey: 't/company-logos/c/logo.png',
      timezone: 'Asia/Dhaka',
      countryId: 'country-1',
      financialYearStart: 7,
      updatedAt: now,
    });

    const profile = await service.getCompanyProfile(COMPANY_ID);

    expect(profile.name).toBe('Demo Corp');
    expect(profile.legalName).toBe('Demo Corp Pty Ltd');
    expect(profile.hasLogo).toBe(true);
    expect(profile.foundedYear).toBe(2020);
  });

  it('rejects non-PNG/JPEG/WebP logo uploads (including SVG)', async () => {
    const svgBuffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    await expect(
      service.uploadCompanyLogo(
        COMPANY_ID,
        {
          buffer: svgBuffer,
          mimetype: 'image/svg+xml',
          originalname: 'logo.svg',
          size: svgBuffer.byteLength,
        },
        mockUser,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uploads valid PNG logo via StorageService and removes old key', async () => {
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const now = new Date('2026-12-16T09:00:00.000Z');
    prisma.unscoped.company.findFirst.mockResolvedValue({
      logoStorageKey: 'old/logo.png',
    });
    prisma.unscoped.company.update.mockResolvedValue({
      id: COMPANY_ID,
      name: 'Demo Corp',
      legalName: null,
      industry: null,
      companySize: null,
      foundedYear: null,
      website: null,
      logoStorageKey: 'new/logo.png',
      timezone: 'Asia/Dhaka',
      countryId: 'country-1',
      financialYearStart: 7,
      updatedAt: now,
    });

    const profile = await service.uploadCompanyLogo(
      COMPANY_ID,
      {
        buffer: pngBuffer,
        mimetype: 'image/png',
        originalname: 'brand.png',
        size: pngBuffer.byteLength,
      },
      mockUser,
    );

    expect(storageService.upload).toHaveBeenCalledTimes(1);
    expect(storageService.delete).toHaveBeenCalledWith('old/logo.png');
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.update,
        module: 'company_profile',
        recordId: COMPANY_ID,
      }),
    );
    expect(profile.hasLogo).toBe(true);
  });

  it('creates branch and demotes prior HQ when isHq=true', async () => {
    const now = new Date('2026-12-16T09:00:00.000Z');
    prisma.unscoped.location.create.mockResolvedValue({
      id: LOCATION_ID,
      companyId: COMPANY_ID,
      name: 'Dhaka HQ',
      address: 'Gulshan-2, Dhaka',
      timezone: 'Asia/Dhaka',
      isHq: true,
      createdAt: now,
      updatedAt: now,
      _count: { employees: 0 },
    });

    const branch = await service.createLocation(
      COMPANY_ID,
      { name: 'Dhaka HQ', address: 'Gulshan-2, Dhaka', isHq: true },
      mockUser,
    );

    expect(prisma.unscoped.location.updateMany).toHaveBeenCalledWith({
      where: { companyId: COMPANY_ID, isHq: true },
      data: { isHq: false },
    });
    expect(branch.isHq).toBe(true);
    expect(branch.address).toBe('Gulshan-2, Dhaka');
  });

  it('refuses deleting HQ branch or branch with active employees', async () => {
    prisma.unscoped.location.findFirst.mockResolvedValueOnce({
      id: LOCATION_ID,
      companyId: COMPANY_ID,
      name: 'Sydney HQ',
      isHq: true,
      _count: { employees: 0 },
    });

    await expect(
      service.deleteLocation(COMPANY_ID, LOCATION_ID, mockUser),
    ).rejects.toBeInstanceOf(ConflictException);

    prisma.unscoped.location.findFirst.mockResolvedValueOnce({
      id: LOCATION_ID,
      companyId: COMPANY_ID,
      name: 'Chattogram Office',
      isHq: false,
      _count: { employees: 3 },
    });

    await expect(
      service.deleteLocation(COMPANY_ID, LOCATION_ID, mockUser),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
