import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DataScopeService } from '../rbac/data-scope.service';
import { ORG_LOOKUP_READERS } from '../rbac/lookup-permissions';
import { RequirePermission, SelfService } from '../rbac/require-permission.decorator';
import { CompanyScopeService } from './company-scope.service';
import { OrgChartService } from './org-chart.service';
import {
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
  UpdateTenantDto,
} from './dto/organization.dto';
import { OrganizationService } from './organization.service';

@ApiTags('organization')
@ApiBearerAuth('access-token')
@Controller('organization')
export class OrganizationController {
  constructor(
    private readonly organizationService: OrganizationService,
    private readonly companyScope: CompanyScopeService,
    private readonly orgChartService: OrgChartService,
    private readonly dataScope: DataScopeService,
  ) {}

  @SelfService()
  @Get('companies')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  @ApiOperation({
    summary: 'List companies for the authenticated tenant (own-scoped roles see only their own)',
  })
  async listCompanies(@CurrentUser() user: AuthenticatedUser) {
    const ownOnly = await this.dataScope.isOwnOnly(user);
    return {
      data: await this.companyScope.listCompanies(
        ownOnly ? { onlyEmployeeId: user.employeeId ?? null } : {},
      ),
    };
  }

  @Get('companies/:companyId/profile')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  @ApiOperation({ summary: 'Get full company profile and logo metadata' })
  async getCompanyProfile(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return {
      data: await this.organizationService.getCompanyProfile(companyId),
    };
  }

  @Patch('companies/:companyId')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Update company settings and profile' })
  async updateCompany(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: UpdateCompanyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.organizationService.updateCompany(companyId, dto, user),
    };
  }

  @Post('companies/:companyId/logo')
  @RequirePermission('settings', 'edit')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload company logo via FileStorage (PNG/JPEG/WebP, max 1MB)' })
  async uploadCompanyLogo(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.organizationService.uploadCompanyLogo(companyId, file, user),
    };
  }

  @Get('companies/:companyId/logo')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  @ApiOperation({ summary: 'Download authenticated company logo' })
  async getCompanyLogo(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, mimeType } = await this.organizationService.readCompanyLogo(companyId);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buffer);
  }

  @Get('companies/:companyId/locations')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  @ApiOperation({ summary: 'List company branches and physical locations' })
  async listLocations(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return {
      data: await this.organizationService.listLocations(companyId),
    };
  }

  @Post('companies/:companyId/locations')
  @RequirePermission('settings', 'create')
  @ApiOperation({ summary: 'Create a company branch or office location' })
  async createLocation(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateLocationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.organizationService.createLocation(companyId, dto, user),
    };
  }

  @Patch('companies/:companyId/locations/:locationId')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Update a company branch or assign HQ status' })
  async updateLocation(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Body() dto: UpdateLocationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.organizationService.updateLocation(
        companyId,
        locationId,
        dto,
        user,
      ),
    };
  }

  @Delete('companies/:companyId/locations/:locationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  @ApiOperation({ summary: 'Delete a non-HQ branch without assigned employees' })
  async deleteLocation(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.organizationService.deleteLocation(companyId, locationId, user);
  }

  @Patch('tenant')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Update current tenant name / system identity' })
  async updateCurrentTenant(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateTenantDto,
  ) {
    return {
      data: await this.organizationService.updateCurrentTenant(user.tenantId!, dto),
    };
  }

  @Get('companies/:companyId/org-chart')
  @RequirePermission('settings', 'view')
  @ApiOperation({
    summary: 'Reporting structure with vacated seats and open requisition openings',
  })
  async getOrgChart(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { data: await this.orgChartService.getOrgChart(companyId, user) };
  }

  // Departments
  @Get('companies/:companyId/departments')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async listDepartments(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return { data: await this.organizationService.listDepartments(companyId) };
  }

  @Get('companies/:companyId/departments/tree')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async getDepartmentTree(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return {
      data: await this.organizationService.getDepartmentTree(companyId),
    };
  }

  @Post('companies/:companyId/departments')
  @RequirePermission('settings', 'create')
  async createDepartment(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateDepartmentDto,
  ) {
    return {
      data: await this.organizationService.createDepartment(companyId, dto),
    };
  }

  @Patch('companies/:companyId/departments/:id')
  @RequirePermission('settings', 'edit')
  async updateDepartment(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return {
      data: await this.organizationService.updateDepartment(companyId, id, dto),
    };
  }

  @Delete('companies/:companyId/departments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  async deleteDepartment(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.organizationService.deleteDepartment(companyId, id);
  }

  // Job levels
  @Get('companies/:companyId/job-levels')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async listJobLevels(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return { data: await this.organizationService.listJobLevels(companyId) };
  }

  @Post('companies/:companyId/job-levels')
  @RequirePermission('settings', 'create')
  async createJobLevel(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateJobLevelDto,
  ) {
    return { data: await this.organizationService.createJobLevel(companyId, dto) };
  }

  @Patch('companies/:companyId/job-levels/:id')
  @RequirePermission('settings', 'edit')
  async updateJobLevel(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateJobLevelDto,
  ) {
    return {
      data: await this.organizationService.updateJobLevel(companyId, id, dto),
    };
  }

  @Delete('companies/:companyId/job-levels/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  async deleteJobLevel(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.organizationService.deleteJobLevel(companyId, id);
  }

  // Designations
  @Get('companies/:companyId/designations')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async listDesignations(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return { data: await this.organizationService.listDesignations(companyId) };
  }

  @Post('companies/:companyId/designations')
  @RequirePermission('settings', 'create')
  async createDesignation(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateDesignationDto,
  ) {
    return {
      data: await this.organizationService.createDesignation(companyId, dto),
    };
  }

  @Patch('companies/:companyId/designations/:id')
  @RequirePermission('settings', 'edit')
  async updateDesignation(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDesignationDto,
  ) {
    return {
      data: await this.organizationService.updateDesignation(companyId, id, dto),
    };
  }

  @Delete('companies/:companyId/designations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  async deleteDesignation(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.organizationService.deleteDesignation(companyId, id);
  }

  // Employment types
  @Get('companies/:companyId/employment-types')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async listEmploymentTypes(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return {
      data: await this.organizationService.listEmploymentTypes(companyId),
    };
  }

  @Post('companies/:companyId/employment-types')
  @RequirePermission('settings', 'create')
  async createEmploymentType(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateNamedEntityDto,
  ) {
    return {
      data: await this.organizationService.createEmploymentType(companyId, dto),
    };
  }

  @Patch('companies/:companyId/employment-types/:id')
  @RequirePermission('settings', 'edit')
  async updateEmploymentType(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateNamedEntityDto,
  ) {
    return {
      data: await this.organizationService.updateEmploymentType(
        companyId,
        id,
        dto,
      ),
    };
  }

  @Delete('companies/:companyId/employment-types/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  async deleteEmploymentType(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.organizationService.deleteEmploymentType(companyId, id);
  }

  // Teams
  @Get('companies/:companyId/teams')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async listTeams(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return { data: await this.organizationService.listTeams(companyId) };
  }

  @Post('companies/:companyId/teams')
  @RequirePermission('settings', 'create')
  async createTeam(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateNamedEntityDto,
  ) {
    return { data: await this.organizationService.createTeam(companyId, dto) };
  }

  @Patch('companies/:companyId/teams/:id')
  @RequirePermission('settings', 'edit')
  async updateTeam(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateNamedEntityDto,
  ) {
    return { data: await this.organizationService.updateTeam(companyId, id, dto) };
  }

  @Delete('companies/:companyId/teams/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  async deleteTeam(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.organizationService.deleteTeam(companyId, id);
  }

  // Cost centres
  @Get('companies/:companyId/cost-centres')
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  async listCostCentres(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return { data: await this.organizationService.listCostCentres(companyId) };
  }

  @Post('companies/:companyId/cost-centres')
  @RequirePermission('settings', 'create')
  async createCostCentre(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateCostCentreDto,
  ) {
    return {
      data: await this.organizationService.createCostCentre(companyId, dto),
    };
  }

  @Patch('companies/:companyId/cost-centres/:id')
  @RequirePermission('settings', 'edit')
  async updateCostCentre(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCostCentreDto,
  ) {
    return {
      data: await this.organizationService.updateCostCentre(companyId, id, dto),
    };
  }

  @Delete('companies/:companyId/cost-centres/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings', 'delete')
  async deleteCostCentre(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.organizationService.deleteCostCentre(companyId, id);
  }
}
