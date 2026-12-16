import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ApiResponse as ApiEnvelope } from '@hrm/shared-types';
import { SkipTenantScope } from '../../common/decorators/skip-tenant-scope.decorator';
import { RequirePlatformPermission } from '../auth/decorators/require-platform-permission.decorator';
import { PlatformAuthGuard } from '../auth/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../auth/guards/platform-permissions.guard';
import { UpdatePlatformProvisioningDefaultsDto } from './dto/platform-isolation.dto';
import { PlatformIsolationService } from './platform-isolation.service';

const SYSTEM_ACTOR_ID = '00000000-0000-0000-0000-000000000000';

@ApiTags('platform-isolation')
@ApiBearerAuth('platform-access-token')
@SkipTenantScope()
@UseGuards(PlatformAuthGuard, PlatformPermissionsGuard)
@Controller('platform/isolation')
export class PlatformIsolationController {
  constructor(private readonly isolationService: PlatformIsolationService) {}

  @Get()
  @RequirePlatformPermission('tenant', 'view')
  @ApiOperation({
    summary:
      'Get tenant isolation metrics, live tenant boundaries, and provisioning defaults',
  })
  async getOverview(): Promise<
    ApiEnvelope<Awaited<ReturnType<PlatformIsolationService['getOverview']>>>
  > {
    return {
      data: await this.isolationService.getOverview(),
    };
  }

  @Put('defaults')
  @RequirePlatformPermission('tenant', 'edit')
  @ApiOperation({
    summary: 'Save default workspace provisioning country, region, trial, and modules',
  })
  async updateDefaults(
    @Body() dto: UpdatePlatformProvisioningDefaultsDto,
    @Req() req: { user?: { id?: string } },
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<PlatformIsolationService['updateDefaults']>>>
  > {
    const actorId = req.user?.id ?? SYSTEM_ACTOR_ID;
    return {
      data: await this.isolationService.updateDefaults(dto, actorId),
    };
  }

  @Post(':tenantId/verify')
  @RequirePlatformPermission('tenant', 'view')
  @ApiOperation({
    summary: 'Run live tenant isolation boundary verification checks',
  })
  async verifyTenant(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() req: { user?: { id?: string } },
  ): Promise<
    ApiEnvelope<
      Awaited<ReturnType<PlatformIsolationService['verifyTenantIsolation']>>
    >
  > {
    const actorId = req.user?.id ?? SYSTEM_ACTOR_ID;
    return {
      data: await this.isolationService.verifyTenantIsolation(tenantId, actorId),
    };
  }
}
