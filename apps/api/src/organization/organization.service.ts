import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import type {
  CompanyBranchRecord,
  CompanyProfileRecord,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { buildStorageKey } from '../storage/storage-key.util';
import { StorageService } from '../storage/storage.service';
import { CompanyScopeService } from './company-scope.service';
import type {
  CreateCostCentreDto,
  CreateDepartmentDto,
  CreateDesignationDto,
  CreateJobLevelDto,
  CreateLocationDto,
  CreateNamedEntityDto,
  UpdateCompanyDto,
  UpdateCostCentreDto,
  UpdateDepartmentDto,
  UpdateDesignationDto,
  UpdateJobLevelDto,
  UpdateLocationDto,
  UpdateNamedEntityDto,
} from './dto/organization.dto';

export interface DepartmentTreeNode {
  id: string;
  companyId: string;
  name: string;
  parentDepartmentId: string | null;
  employeeCount: number;
  children: DepartmentTreeNode[];
}

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companyScope: CompanyScopeService,
    @Optional() private readonly storageService?: StorageService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  // --- Departments (hierarchical) ---

  async listDepartments(companyId: string) {
    await this.companyScope.assertCompanyInTenant(companyId);
    const departments = await this.prisma.unscoped.department.findMany({
      where: { companyId },
      orderBy: { name: 'asc' },
      include: { _count: { select: { employees: true } } },
    });

    return departments.map((row) => ({
      id: row.id,
      companyId: row.companyId,
      name: row.name,
      parentDepartmentId: row.parentDepartmentId,
      employeeCount: row._count.employees,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getDepartmentTree(companyId: string): Promise<DepartmentTreeNode[]> {
    const flat = await this.listDepartments(companyId);
    const nodes = new Map<string, DepartmentTreeNode>();

    for (const row of flat) {
      nodes.set(row.id, {
        id: row.id,
        companyId: row.companyId,
        name: row.name,
        parentDepartmentId: row.parentDepartmentId,
        employeeCount: row.employeeCount,
        children: [],
      });
    }

    const roots: DepartmentTreeNode[] = [];
    for (const node of nodes.values()) {
      if (node.parentDepartmentId && nodes.has(node.parentDepartmentId)) {
        nodes.get(node.parentDepartmentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  async createDepartment(companyId: string, dto: CreateDepartmentDto) {
    await this.companyScope.assertCompanyInTenant(companyId);
    if (dto.parentDepartmentId) {
      await this.assertDepartmentInCompany(companyId, dto.parentDepartmentId);
    }

    const created = await this.prisma.unscoped.department.create({
      data: {
        companyId,
        name: dto.name.trim(),
        parentDepartmentId: dto.parentDepartmentId ?? null,
      },
    });

    return this.toDepartment(created, 0);
  }

  async updateDepartment(
    companyId: string,
    departmentId: string,
    dto: UpdateDepartmentDto,
  ) {
    await this.assertDepartmentInCompany(companyId, departmentId);

    if (dto.parentDepartmentId) {
      if (dto.parentDepartmentId === departmentId) {
        throw new ConflictException({
          code: 'VALIDATION_ERROR',
          message: 'Department cannot be its own parent',
        });
      }
      await this.assertDepartmentInCompany(companyId, dto.parentDepartmentId);
      await this.assertNoDepartmentCycle(
        companyId,
        departmentId,
        dto.parentDepartmentId,
      );
    }

    const updated = await this.prisma.unscoped.department.update({
      where: { id: departmentId },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(dto.parentDepartmentId !== undefined
          ? { parentDepartmentId: dto.parentDepartmentId }
          : {}),
      },
      include: { _count: { select: { employees: true } } },
    });

    return this.toDepartment(updated, updated._count.employees);
  }

  async deleteDepartment(companyId: string, departmentId: string): Promise<void> {
    await this.assertDepartmentInCompany(companyId, departmentId);

    const childCount = await this.prisma.unscoped.department.count({
      where: { companyId, parentDepartmentId: departmentId },
    });
    if (childCount > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Cannot delete department with child departments',
      });
    }

    const employeeCount = await this.prisma.unscoped.employee.count({
      where: { departmentId, deletedAt: null },
    });
    if (employeeCount > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Cannot delete department with assigned employees',
      });
    }

    const designationCount = await this.prisma.unscoped.designation.count({
      where: { departmentId },
    });
    if (designationCount > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Cannot delete department that designations belong to',
      });
    }

    await this.deleteOrConflict(
      () => this.prisma.unscoped.department.delete({ where: { id: departmentId } }),
      'Department is still referenced by job requisitions or offer letters',
    );
  }

  // --- Job levels ---

  async listJobLevels(companyId: string) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.jobLevel.findMany({
      where: { companyId },
      orderBy: [{ rank: 'asc' }, { code: 'asc' }],
    });
  }

  async createJobLevel(companyId: string, dto: CreateJobLevelDto) {
    await this.companyScope.assertCompanyInTenant(companyId);
    try {
      return await this.prisma.unscoped.jobLevel.create({
        data: {
          companyId,
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          rank: dto.rank,
        },
      });
    } catch (error) {
      this.rethrowUnique(error, 'Job level code already exists');
      throw error;
    }
  }

  async updateJobLevel(
    companyId: string,
    id: string,
    dto: UpdateJobLevelDto,
  ) {
    await this.assertJobLevelInCompany(companyId, id);
    try {
      return await this.prisma.unscoped.jobLevel.update({
        where: { id },
        data: {
          ...(dto.code != null ? { code: dto.code.trim().toUpperCase() } : {}),
          ...(dto.name != null ? { name: dto.name.trim() } : {}),
          ...(dto.rank != null ? { rank: dto.rank } : {}),
        },
      });
    } catch (error) {
      this.rethrowUnique(error, 'Job level code already exists');
      throw error;
    }
  }

  async deleteJobLevel(companyId: string, id: string): Promise<void> {
    await this.assertJobLevelInCompany(companyId, id);
    const inUse = await this.prisma.unscoped.designation.count({
      where: { jobLevelId: id },
    });
    if (inUse > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Job level is referenced by designations',
      });
    }
    await this.deleteOrConflict(
      () => this.prisma.unscoped.jobLevel.delete({ where: { id } }),
      'Job level is still referenced by job requisitions',
    );
  }

  // --- Designations ---

  async listDesignations(companyId: string) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.designation.findMany({
      where: { companyId },
      orderBy: { name: 'asc' },
      include: {
        department: { select: { id: true, name: true } },
        jobLevel: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async createDesignation(companyId: string, dto: CreateDesignationDto) {
    await this.companyScope.assertCompanyInTenant(companyId);
    if (dto.departmentId) {
      await this.assertDepartmentInCompany(companyId, dto.departmentId);
    }
    if (dto.jobLevelId) {
      await this.assertJobLevelInCompany(companyId, dto.jobLevelId);
    }

    return this.prisma.unscoped.designation.create({
      data: {
        companyId,
        name: dto.name.trim(),
        departmentId: dto.departmentId ?? null,
        jobLevelId: dto.jobLevelId ?? null,
        salaryGrade: dto.salaryGrade?.trim() ?? null,
      },
      include: {
        department: { select: { id: true, name: true } },
        jobLevel: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async updateDesignation(
    companyId: string,
    id: string,
    dto: UpdateDesignationDto,
  ) {
    await this.assertDesignationInCompany(companyId, id);
    if (dto.departmentId) {
      await this.assertDepartmentInCompany(companyId, dto.departmentId);
    }
    if (dto.jobLevelId) {
      await this.assertJobLevelInCompany(companyId, dto.jobLevelId);
    }

    return this.prisma.unscoped.designation.update({
      where: { id },
      data: {
        ...(dto.name != null ? { name: dto.name.trim() } : {}),
        ...(dto.departmentId !== undefined
          ? { departmentId: dto.departmentId }
          : {}),
        ...(dto.jobLevelId !== undefined ? { jobLevelId: dto.jobLevelId } : {}),
        ...(dto.salaryGrade !== undefined
          ? { salaryGrade: dto.salaryGrade?.trim() ?? null }
          : {}),
      },
      include: {
        department: { select: { id: true, name: true } },
        jobLevel: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async deleteDesignation(companyId: string, id: string): Promise<void> {
    await this.assertDesignationInCompany(companyId, id);
    const inUse = await this.prisma.unscoped.employee.count({
      where: { designationId: id, deletedAt: null },
    });
    if (inUse > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Designation is assigned to employees',
      });
    }
    await this.deleteOrConflict(
      () => this.prisma.unscoped.designation.delete({ where: { id } }),
      'Designation is still referenced by job requisitions, offer letters or performance reviews',
    );
  }

  // --- Employment types ---

  async listEmploymentTypes(companyId: string) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.employmentType.findMany({
      where: { companyId },
      orderBy: { name: 'asc' },
    });
  }

  async createEmploymentType(companyId: string, dto: CreateNamedEntityDto) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.employmentType.create({
      data: { companyId, name: dto.name.trim() },
    });
  }

  async updateEmploymentType(
    companyId: string,
    id: string,
    dto: UpdateNamedEntityDto,
  ) {
    await this.assertEmploymentTypeInCompany(companyId, id);
    return this.prisma.unscoped.employmentType.update({
      where: { id },
      data: { ...(dto.name != null ? { name: dto.name.trim() } : {}) },
    });
  }

  async deleteEmploymentType(companyId: string, id: string): Promise<void> {
    await this.assertEmploymentTypeInCompany(companyId, id);
    const inUse = await this.prisma.unscoped.employee.count({
      where: { employmentTypeId: id, deletedAt: null },
    });
    if (inUse > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Employment type is assigned to employees',
      });
    }
    await this.deleteOrConflict(
      () => this.prisma.unscoped.employmentType.delete({ where: { id } }),
      'Employment type is still referenced by job requisitions or offer letters',
    );
  }

  // --- Teams ---

  async listTeams(companyId: string) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.team.findMany({
      where: { companyId },
      orderBy: { name: 'asc' },
    });
  }

  async createTeam(companyId: string, dto: CreateNamedEntityDto) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.team.create({
      data: { companyId, name: dto.name.trim() },
    });
  }

  async updateTeam(companyId: string, id: string, dto: UpdateNamedEntityDto) {
    await this.assertTeamInCompany(companyId, id);
    return this.prisma.unscoped.team.update({
      where: { id },
      data: { ...(dto.name != null ? { name: dto.name.trim() } : {}) },
    });
  }

  async deleteTeam(companyId: string, id: string): Promise<void> {
    await this.assertTeamInCompany(companyId, id);
    await this.prisma.unscoped.team.delete({ where: { id } });
  }

  // --- Cost centres ---

  async listCostCentres(companyId: string) {
    await this.companyScope.assertCompanyInTenant(companyId);
    return this.prisma.unscoped.costCentre.findMany({
      where: { companyId },
      orderBy: { code: 'asc' },
    });
  }

  async createCostCentre(companyId: string, dto: CreateCostCentreDto) {
    await this.companyScope.assertCompanyInTenant(companyId);
    try {
      return await this.prisma.unscoped.costCentre.create({
        data: {
          companyId,
          name: dto.name.trim(),
          code: dto.code.trim().toUpperCase(),
        },
      });
    } catch (error) {
      this.rethrowUnique(error, 'Cost centre code already exists');
      throw error;
    }
  }

  async updateCostCentre(
    companyId: string,
    id: string,
    dto: UpdateCostCentreDto,
  ) {
    await this.assertCostCentreInCompany(companyId, id);
    try {
      return await this.prisma.unscoped.costCentre.update({
        where: { id },
        data: {
          ...(dto.name != null ? { name: dto.name.trim() } : {}),
          ...(dto.code != null ? { code: dto.code.trim().toUpperCase() } : {}),
        },
      });
    } catch (error) {
      this.rethrowUnique(error, 'Cost centre code already exists');
      throw error;
    }
  }

  async deleteCostCentre(companyId: string, id: string): Promise<void> {
    await this.assertCostCentreInCompany(companyId, id);
    const inUse = await this.prisma.unscoped.employee.count({
      where: { costCentreId: id, deletedAt: null },
    });
    if (inUse > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Cost centre is assigned to employees',
      });
    }
    await this.prisma.unscoped.costCentre.delete({ where: { id } });
  }

  // --- Helpers ---

  private toDepartment(
    row: {
      id: string;
      companyId: string;
      name: string;
      parentDepartmentId: string | null;
      createdAt: Date;
      updatedAt: Date;
    },
    employeeCount: number,
  ) {
    return {
      id: row.id,
      companyId: row.companyId,
      name: row.name,
      parentDepartmentId: row.parentDepartmentId,
      employeeCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async assertDepartmentInCompany(
    companyId: string,
    departmentId: string,
  ) {
    const row = await this.prisma.unscoped.department.findFirst({
      where: { id: departmentId, companyId },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Department not found',
      });
    }
    return row;
  }

  private async assertNoDepartmentCycle(
    companyId: string,
    departmentId: string,
    newParentId: string,
  ): Promise<void> {
    let cursor: string | null = newParentId;
    while (cursor) {
      if (cursor === departmentId) {
        throw new ConflictException({
          code: 'VALIDATION_ERROR',
          message: 'Department hierarchy cycle detected',
        });
      }
      const parent: { parentDepartmentId: string | null } | null =
        await this.prisma.unscoped.department.findFirst({
          where: { id: cursor, companyId },
          select: { parentDepartmentId: true },
        });
      cursor = parent?.parentDepartmentId ?? null;
    }
  }

  private async assertJobLevelInCompany(companyId: string, id: string) {
    const row = await this.prisma.unscoped.jobLevel.findFirst({
      where: { id, companyId },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Job level not found' });
    }
    return row;
  }

  private async assertDesignationInCompany(companyId: string, id: string) {
    const row = await this.prisma.unscoped.designation.findFirst({
      where: { id, companyId },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Designation not found' });
    }
    return row;
  }

  private async assertEmploymentTypeInCompany(companyId: string, id: string) {
    const row = await this.prisma.unscoped.employmentType.findFirst({
      where: { id, companyId },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Employment type not found',
      });
    }
    return row;
  }

  private async assertTeamInCompany(companyId: string, id: string) {
    const row = await this.prisma.unscoped.team.findFirst({
      where: { id, companyId },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Team not found' });
    }
    return row;
  }

  private async assertCostCentreInCompany(companyId: string, id: string) {
    const row = await this.prisma.unscoped.costCentre.findFirst({
      where: { id, companyId },
    });
    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Cost centre not found',
      });
    }
    return row;
  }

  private rethrowUnique(error: unknown, message: string): void {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException({ code: 'CONFLICT', message });
    }
  }

  /** Records referenced elsewhere (requisitions, offers, etc.) fail on a restricted FK. */
  private async deleteOrConflict(
    remove: () => Promise<unknown>,
    message: string,
  ): Promise<void> {
    try {
      await remove();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException({ code: 'CONFLICT', message });
      }
      throw error;
    }
  }

  // --- Organization / Company / Tenant Updates ---

  async getCompanyProfile(companyId: string): Promise<CompanyProfileRecord> {
    await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.prisma.unscoped.company.findFirst({
      where: { id: companyId },
      select: {
        id: true,
        name: true,
        legalName: true,
        industry: true,
        companySize: true,
        foundedYear: true,
        website: true,
        logoStorageKey: true,
        timezone: true,
        countryId: true,
        financialYearStart: true,
        updatedAt: true,
      },
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company not found' });
    }
    return this.toCompanyProfile(row);
  }

  async updateCompany(
    companyId: string,
    data: UpdateCompanyDto,
    user?: AuthenticatedUser,
  ) {
    const scope = await this.companyScope.assertCompanyInTenant(companyId);
    const updated = await this.prisma.unscoped.company.update({
      where: { id: companyId },
      data: {
        ...(data.name?.trim() ? { name: data.name.trim() } : {}),
        ...(data.timezone !== undefined ? { timezone: data.timezone || null } : {}),
        ...(data.dateFormat !== undefined ? { dateFormat: data.dateFormat || null } : {}),
        ...(data.numberFormat !== undefined ? { numberFormat: data.numberFormat || null } : {}),
        ...(data.legalName !== undefined ? { legalName: data.legalName?.trim() || null } : {}),
        ...(data.industry !== undefined ? { industry: data.industry?.trim() || null } : {}),
        ...(data.companySize !== undefined ? { companySize: data.companySize?.trim() || null } : {}),
        ...(data.foundedYear !== undefined ? { foundedYear: data.foundedYear } : {}),
        ...(data.website !== undefined ? { website: data.website?.trim() || null } : {}),
      },
      select: {
        id: true,
        name: true,
        legalName: true,
        industry: true,
        companySize: true,
        foundedYear: true,
        website: true,
        logoStorageKey: true,
        timezone: true,
        dateFormat: true,
        numberFormat: true,
        countryId: true,
        financialYearStart: true,
        updatedAt: true,
      },
    });

    if (user && this.auditService) {
      await this.auditService.log({
        tenantId: scope.tenantId,
        userId: user.id,
        action: AuditAction.update,
        module: 'company_profile',
        recordId: companyId,
        newValue: {
          name: updated.name,
          legalName: updated.legalName,
          industry: updated.industry,
          companySize: updated.companySize,
          foundedYear: updated.foundedYear,
          website: updated.website,
        },
      });
    }

    return {
      ...this.toCompanyProfile(updated),
      dateFormat: updated.dateFormat,
      numberFormat: updated.numberFormat,
    };
  }

  async uploadCompanyLogo(
    companyId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number } | undefined,
    user: AuthenticatedUser,
  ): Promise<CompanyProfileRecord> {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Logo file is required',
      });
    }
    if (file.size > 1024 * 1024) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Logo file must be 1MB or smaller',
      });
    }
    const detected = this.detectAllowedLogoFormat(file.buffer);
    if (!detected) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Logo must be a valid PNG, JPEG, or WebP image',
      });
    }
    if (!this.storageService) {
      throw new BadRequestException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'File storage service is not configured',
      });
    }

    const scope = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.company.findFirst({
      where: { id: companyId },
      select: { logoStorageKey: true },
    });

    const key = buildStorageKey(
      scope.tenantId,
      'company-logos',
      companyId,
      `logo.${detected.ext}`,
    );

    await this.storageService.upload(
      key,
      file.buffer,
      {
        contentType: detected.mimeType,
        size: file.buffer.byteLength,
        originalName: file.originalname || `logo.${detected.ext}`,
      },
      scope.tenantId,
    );

    const updated = await this.prisma.unscoped.company.update({
      where: { id: companyId },
      data: { logoStorageKey: key },
      select: {
        id: true,
        name: true,
        legalName: true,
        industry: true,
        companySize: true,
        foundedYear: true,
        website: true,
        logoStorageKey: true,
        timezone: true,
        countryId: true,
        financialYearStart: true,
        updatedAt: true,
      },
    });

    if (existing?.logoStorageKey && existing.logoStorageKey !== key) {
      await this.storageService.delete(existing.logoStorageKey).catch(() => undefined);
    }

    if (this.auditService) {
      await this.auditService.log({
        tenantId: scope.tenantId,
        userId: user.id,
        action: AuditAction.update,
        module: 'company_profile',
        recordId: companyId,
        newValue: { logoUpdated: true, mimeType: detected.mimeType },
      });
    }

    return this.toCompanyProfile(updated);
  }

  async readCompanyLogo(companyId: string): Promise<{ buffer: Buffer; mimeType: string }> {
    await this.companyScope.assertCompanyInTenant(companyId);
    const row = await this.prisma.unscoped.company.findFirst({
      where: { id: companyId },
      select: { logoStorageKey: true },
    });
    if (!row?.logoStorageKey || !this.storageService) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company logo not found' });
    }
    const exists = await this.storageService.exists(row.logoStorageKey);
    if (!exists) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company logo not found' });
    }
    const { buffer, meta } = await this.storageService.read(row.logoStorageKey);
    return {
      buffer,
      mimeType: meta.contentType || 'image/png',
    };
  }

  // --- Company Branches / Locations CRUD ---

  async listLocations(companyId: string): Promise<CompanyBranchRecord[]> {
    await this.companyScope.assertCompanyInTenant(companyId);
    const rows = await this.prisma.unscoped.location.findMany({
      where: { companyId },
      orderBy: [{ isHq: 'desc' }, { name: 'asc' }],
      include: {
        _count: {
          select: {
            employees: { where: { deletedAt: null } },
          },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      companyId: row.companyId,
      name: row.name,
      address: row.address ?? null,
      timezone: row.timezone ?? null,
      lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
      lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
      geofenceRadiusM: row.geofenceRadiusM ?? null,
      isHq: row.isHq,
      employeeCount: row._count.employees,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async createLocation(
    companyId: string,
    dto: CreateLocationDto,
    user?: AuthenticatedUser,
  ): Promise<CompanyBranchRecord> {
    const scope = await this.companyScope.assertCompanyInTenant(companyId);
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Branch name is required' });
    }

    const created = await this.prisma.unscoped.$transaction(async (tx) => {
      if (dto.isHq) {
        await tx.location.updateMany({
          where: { companyId, isHq: true },
          data: { isHq: false },
        });
      }
      return tx.location.create({
        data: {
          companyId,
          name,
          address: dto.address?.trim() || null,
          timezone: dto.timezone?.trim() || null,
          lat: dto.lat ?? null,
          lng: dto.lng ?? null,
          geofenceRadiusM: dto.geofenceRadiusM ?? null,
          isHq: Boolean(dto.isHq),
        },
        include: {
          _count: {
            select: {
              employees: { where: { deletedAt: null } },
            },
          },
        },
      });
    });

    if (user && this.auditService) {
      await this.auditService.log({
        tenantId: scope.tenantId,
        userId: user.id,
        action: AuditAction.create,
        module: 'company_branch',
        recordId: created.id,
        newValue: { name: created.name, address: created.address, isHq: created.isHq },
      });
    }

    return {
      id: created.id,
      companyId: created.companyId,
      name: created.name,
      address: created.address ?? null,
      timezone: created.timezone ?? null,
      lat: created.lat !== null && created.lat !== undefined ? Number(created.lat) : null,
      lng: created.lng !== null && created.lng !== undefined ? Number(created.lng) : null,
      geofenceRadiusM: created.geofenceRadiusM ?? null,
      isHq: created.isHq,
      employeeCount: created._count.employees,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async updateLocation(
    companyId: string,
    locationId: string,
    dto: UpdateLocationDto,
    user?: AuthenticatedUser,
  ): Promise<CompanyBranchRecord> {
    const scope = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.location.findFirst({
      where: { id: locationId, companyId },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Branch not found' });
    }

    const updated = await this.prisma.unscoped.$transaction(async (tx) => {
      if (dto.isHq === true) {
        await tx.location.updateMany({
          where: { companyId, isHq: true, id: { not: locationId } },
          data: { isHq: false },
        });
      }
      return tx.location.update({
        where: { id: locationId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(dto.timezone !== undefined ? { timezone: dto.timezone?.trim() || null } : {}),
          ...(dto.lat !== undefined ? { lat: dto.lat } : {}),
          ...(dto.lng !== undefined ? { lng: dto.lng } : {}),
          ...(dto.geofenceRadiusM !== undefined ? { geofenceRadiusM: dto.geofenceRadiusM } : {}),
          ...(dto.isHq !== undefined ? { isHq: dto.isHq } : {}),
        },
        include: {
          _count: {
            select: {
              employees: { where: { deletedAt: null } },
            },
          },
        },
      });
    });

    if (user && this.auditService) {
      await this.auditService.log({
        tenantId: scope.tenantId,
        userId: user.id,
        action: AuditAction.update,
        module: 'company_branch',
        recordId: updated.id,
        oldValue: { name: existing.name, address: existing.address, isHq: existing.isHq },
        newValue: { name: updated.name, address: updated.address, isHq: updated.isHq },
      });
    }

    return {
      id: updated.id,
      companyId: updated.companyId,
      name: updated.name,
      address: updated.address ?? null,
      timezone: updated.timezone ?? null,
      lat: updated.lat !== null && updated.lat !== undefined ? Number(updated.lat) : null,
      lng: updated.lng !== null && updated.lng !== undefined ? Number(updated.lng) : null,
      geofenceRadiusM: updated.geofenceRadiusM ?? null,
      isHq: updated.isHq,
      employeeCount: updated._count.employees,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async deleteLocation(
    companyId: string,
    locationId: string,
    user?: AuthenticatedUser,
  ): Promise<void> {
    const scope = await this.companyScope.assertCompanyInTenant(companyId);
    const existing = await this.prisma.unscoped.location.findFirst({
      where: { id: locationId, companyId },
      include: {
        _count: {
          select: {
            employees: { where: { deletedAt: null } },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Branch not found' });
    }
    if (existing.isHq) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Headquarters branch cannot be deleted directly. Assign another branch as HQ first.',
      });
    }
    if (existing._count.employees > 0) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Cannot delete branch while active employees are assigned to it.',
      });
    }

    await this.deleteOrConflict(
      () => this.prisma.unscoped.location.delete({ where: { id: locationId } }),
      'Branch is still referenced by attendance, roster, or recruitment records',
    );

    if (user && this.auditService) {
      await this.auditService.log({
        tenantId: scope.tenantId,
        userId: user.id,
        action: AuditAction.delete,
        module: 'company_branch',
        recordId: locationId,
        oldValue: { name: existing.name, address: existing.address },
      });
    }
  }

  private toCompanyProfile(row: {
    id: string;
    name: string;
    legalName: string | null;
    industry: string | null;
    companySize: string | null;
    foundedYear: number | null;
    website: string | null;
    logoStorageKey: string | null;
    timezone: string | null;
    countryId: string;
    financialYearStart: number;
    updatedAt: Date;
  }): CompanyProfileRecord {
    return {
      id: row.id,
      name: row.name,
      legalName: row.legalName ?? null,
      industry: row.industry ?? null,
      companySize: row.companySize ?? null,
      foundedYear: row.foundedYear ?? null,
      website: row.website ?? null,
      hasLogo: Boolean(row.logoStorageKey),
      logoVersion: row.logoStorageKey ? row.updatedAt.toISOString() : null,
      timezone: row.timezone ?? null,
      countryId: row.countryId,
      financialYearStart: row.financialYearStart,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private detectAllowedLogoFormat(
    buf: Buffer,
  ): { ext: 'png' | 'jpg' | 'webp'; mimeType: string } | null {
    if (buf.length < 12) return null;
    // PNG: 89 50 4E 47
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { ext: 'png', mimeType: 'image/png' };
    }
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { ext: 'jpg', mimeType: 'image/jpeg' };
    }
    // WebP: RIFF....WEBP
    if (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { ext: 'webp', mimeType: 'image/webp' };
    }
    return null;
  }

  async updateCurrentTenant(tenantId: string, data: { name?: string }) {
    return this.prisma.unscoped.tenant.update({
      where: { id: tenantId },
      data: {
        ...(data.name?.trim() ? { name: data.name.trim() } : {}),
      },
      select: {
        id: true,
        name: true,
        subdomain: true,
      },
    });
  }
}
