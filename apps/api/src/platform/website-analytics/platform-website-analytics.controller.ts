import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type {
  ApiResponse as ApiEnvelope,
  WebsiteAnalyticsOverviewResponse,
} from '@hrm/shared-types';
import { SkipTenantScope } from '../../common/decorators/skip-tenant-scope.decorator';
import { RequirePlatformPermission } from '../auth/decorators/require-platform-permission.decorator';
import { PlatformAuthGuard } from '../auth/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../auth/guards/platform-permissions.guard';
import { WebsiteAnalyticsService } from './website-analytics.service';

@ApiTags('platform-analytics')
@ApiBearerAuth('platform-access-token')
@SkipTenantScope()
@UseGuards(PlatformAuthGuard, PlatformPermissionsGuard)
@Controller('platform/analytics')
export class PlatformWebsiteAnalyticsController {
  constructor(private readonly analyticsService: WebsiteAnalyticsService) {}

  @Get('overview')
  @RequirePlatformPermission('cms', 'view')
  @ApiOperation({ summary: 'Get website visitor analytics overview (unique visitors, countries, duration, top pages)' })
  @ApiQuery({ name: 'range', required: false, enum: ['24h', '7d', '30d', '90d'] })
  async getOverview(
    @Query('range') range?: string,
  ): Promise<ApiEnvelope<WebsiteAnalyticsOverviewResponse>> {
    const data = await this.analyticsService.getOverview(range);
    return { data };
  }
}
