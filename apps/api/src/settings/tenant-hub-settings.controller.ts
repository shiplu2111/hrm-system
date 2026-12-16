import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ApiResponse as ApiEnvelope } from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import {
  RequestTenantBackupExportDto,
  UpdateTenantConnectorDto,
  UpdateTenantSecurityPolicyDto,
} from './dto/tenant-hub-settings.dto';
import { TenantHubSettingsService } from './tenant-hub-settings.service';

@ApiTags('settings-hub')
@ApiBearerAuth('access-token')
@Controller('settings/hub')
export class TenantHubSettingsController {
  constructor(private readonly hubService: TenantHubSettingsService) {}

  @Get('security')
  @RequirePermission('settings', 'view')
  @ApiOperation({
    summary: 'Get tenant security policy and recent authentication audit events',
  })
  async getSecurity(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<TenantHubSettingsService['getSecurityOverview']>>>
  > {
    return {
      data: await this.hubService.getSecurityOverview(user),
    };
  }

  @Put('security')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Persist tenant authentication and security policy' })
  async updateSecurity(
    @Body() dto: UpdateTenantSecurityPolicyDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<TenantHubSettingsService['updateSecurityPolicy']>>>
  > {
    return {
      data: await this.hubService.updateSecurityPolicy(dto, user),
    };
  }

  @Get('integrations')
  @RequirePermission('settings', 'view')
  @ApiOperation({ summary: 'List tenant integration connectors' })
  async listConnectors(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<TenantHubSettingsService['listConnectors']>>>
  > {
    return {
      data: await this.hubService.listConnectors(user),
    };
  }

  @Put('integrations/:key')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Configure or toggle a tenant integration connector' })
  async updateConnector(
    @Param('key') key: string,
    @Body() dto: UpdateTenantConnectorDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<TenantHubSettingsService['updateConnector']>>>
  > {
    return {
      data: await this.hubService.updateConnector(key, dto, user),
    };
  }

  @Get('backups')
  @RequirePermission('settings', 'view')
  @ApiOperation({
    summary: 'List tenant data export requests and latest platform snapshot status',
  })
  async getBackups(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<TenantHubSettingsService['getBackupsOverview']>>>
  > {
    return {
      data: await this.hubService.getBackupsOverview(user),
    };
  }

  @Post('backups/export')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Request a tenant data export snapshot' })
  async requestExport(
    @Body() dto: RequestTenantBackupExportDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<TenantHubSettingsService['requestTenantExport']>>>
  > {
    return {
      data: await this.hubService.requestTenantExport(dto, user),
    };
  }
}
