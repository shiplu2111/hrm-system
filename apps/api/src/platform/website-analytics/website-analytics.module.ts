import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { PlatformAuthModule } from '../auth/platform-auth.module';
import { PlatformWebsiteAnalyticsController } from './platform-website-analytics.controller';
import { PublicWebsiteAnalyticsController } from './public-website-analytics.controller';
import { WebsiteAnalyticsService } from './website-analytics.service';

@Module({
  imports: [PrismaModule, PlatformAuthModule],
  controllers: [
    PublicWebsiteAnalyticsController,
    PlatformWebsiteAnalyticsController,
  ],
  providers: [WebsiteAnalyticsService],
  exports: [WebsiteAnalyticsService],
})
export class WebsiteAnalyticsModule {}
