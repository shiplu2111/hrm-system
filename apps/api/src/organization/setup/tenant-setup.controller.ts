import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ApiResponse as ApiEnvelope, TenantSetupStatusView } from '@hrm/shared-types';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ORG_LOOKUP_READERS } from '../../rbac/lookup-permissions';
import { RequirePermission, SelfService } from '../../rbac/require-permission.decorator';
import {
  CompleteTenantSetupDto,
  SetupBrandingDto,
  SetupCompanyProfileDto,
  SetupLocationsDepartmentsDto,
  SetupWorkScheduleDto,
} from './dto/tenant-setup.dto';
import { TenantSetupService } from './tenant-setup.service';

@ApiTags('organization-setup')
@ApiBearerAuth('access-token')
@Controller('organization/setup')
export class TenantSetupController {
  constructor(private readonly setupService: TenantSetupService) {}

  @SelfService()
  @Get()
  @RequirePermission('settings', 'view', { orAnyOf: ORG_LOOKUP_READERS })
  @ApiOperation({ summary: 'Get first-time tenant setup wizard status and current company defaults' })
  async getStatus(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<TenantSetupStatusView>> {
    return { data: await this.setupService.getStatus(user) };
  }

  @Put('steps/company-profile')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Save mandatory Step 1: Company profile & fiscal year settings' })
  async saveCompanyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetupCompanyProfileDto,
  ): Promise<ApiEnvelope<TenantSetupStatusView>> {
    return { data: await this.setupService.saveCompanyProfile(user, dto) };
  }

  @Put('steps/locations-departments')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Save mandatory Step 2: Primary office location & initial departments' })
  async saveLocationsDepartments(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetupLocationsDepartmentsDto,
  ): Promise<ApiEnvelope<TenantSetupStatusView>> {
    return { data: await this.setupService.saveLocationsDepartments(user, dto) };
  }

  @Put('steps/work-schedule')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Save mandatory Step 3: Default shift & work days schedule' })
  async saveWorkSchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetupWorkScheduleDto,
  ): Promise<ApiEnvelope<TenantSetupStatusView>> {
    return { data: await this.setupService.saveWorkSchedule(user, dto) };
  }

  @Put('steps/branding')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Save or skip optional Step 4: Workspace branding customization' })
  async saveBranding(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetupBrandingDto,
  ): Promise<ApiEnvelope<TenantSetupStatusView>> {
    return { data: await this.setupService.saveBranding(user, dto) };
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('settings', 'edit')
  @ApiOperation({
    summary: 'Complete first-time tenant setup (optionally adding first employee) and unlock dashboard',
  })
  async completeSetup(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CompleteTenantSetupDto,
  ): Promise<ApiEnvelope<TenantSetupStatusView>> {
    return { data: await this.setupService.completeSetup(user, dto) };
  }
}
