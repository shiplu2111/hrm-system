import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { CryptoModule } from '../../crypto/crypto.module';
import { PushModule } from '../../push/push.module';
import { SettingsModule } from '../../settings/settings.module';
import { PlatformAuthModule } from '../auth/platform-auth.module';
import { PlatformAuditModule } from '../audit/platform-audit.module';
import {
  PlatformRegionalDefaultsPublicController,
  PlatformSettingsController,
} from './platform-settings.controller';
import { PlatformSettingsService } from './platform-settings.service';

@Module({
  imports: [
    PrismaModule,
    CryptoModule,
    PushModule,
    SettingsModule,
    PlatformAuthModule,
    PlatformAuditModule,
  ],
  controllers: [
    PlatformSettingsController,
    PlatformRegionalDefaultsPublicController,
  ],
  providers: [PlatformSettingsService],
  exports: [PlatformSettingsService],
})
export class PlatformSettingsModule {}
