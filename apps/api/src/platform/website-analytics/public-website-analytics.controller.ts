import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { ApiResponse as ApiEnvelope } from '@hrm/shared-types';
import { Public } from '../../common/decorators/public.decorator';
import { SkipTenantScope } from '../../common/decorators/skip-tenant-scope.decorator';
import { TrackWebsiteVisitDto } from './dto/website-analytics.dto';
import { WebsiteAnalyticsService } from './website-analytics.service';

@ApiTags('public-analytics')
@SkipTenantScope()
@Public()
@Controller('public/analytics')
export class PublicWebsiteAnalyticsController {
  constructor(private readonly analyticsService: WebsiteAnalyticsService) {}

  @Post('track')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 180, ttl: 60000 } })
  @ApiOperation({ summary: 'Track cookieless website pageview or active duration' })
  async track(
    @Body() dto: TrackWebsiteVisitDto,
    @Req() req: any,
  ): Promise<ApiEnvelope<{ tracked: boolean }>> {
    const headers = req?.headers ?? {};
    const ip =
      (headers['cf-connecting-ip'] as string) ||
      (headers['x-real-ip'] as string) ||
      (headers['x-forwarded-for'] as string) ||
      req?.ip ||
      '0.0.0.0';
    const countryCode =
      (headers['x-geo-country'] as string) ||
      (headers['cf-ipcountry'] as string) ||
      (headers['x-vercel-ip-country'] as string) ||
      undefined;
    const city =
      (headers['x-geo-city'] as string) ||
      (headers['cf-ipcity'] as string) ||
      undefined;
    const userAgent = (headers['user-agent'] as string) || undefined;

    const data = await this.analyticsService.trackEvent(dto, {
      ip,
      userAgent,
      countryCode,
      city,
    });
    return { data };
  }
}
