import { Module } from '@nestjs/common';
import { CryptoModule } from '../../crypto/crypto.module';
import { PrismaModule } from '../../database/prisma.module';
import { SettingsModule } from '../../settings/settings.module';
import { PlatformAuditModule } from '../audit/platform-audit.module';
import { PlatformAuthModule } from '../auth/platform-auth.module';
import { PlatformIsolationController } from './platform-isolation.controller';
import { PlatformIsolationService } from './platform-isolation.service';
import { PlatformSandboxService } from './platform-sandbox.service';
import { PlatformTenantLifecycleService } from './platform-tenant-lifecycle.service';
import { PlatformTenantsController } from './platform-tenants.controller';
import { PlatformTenantsService } from './platform-tenants.service';
import { TenantLifecycleQueueService } from './tenant-lifecycle-queue.service';

import { CountriesModule } from '../countries/countries.module';

@Module({
  imports: [
    PrismaModule,
    CryptoModule,
    SettingsModule,
    PlatformAuditModule,
    PlatformAuthModule,
    CountriesModule,
  ],
  controllers: [PlatformTenantsController, PlatformIsolationController],
  providers: [
    PlatformTenantsService,
    PlatformTenantLifecycleService,
    PlatformSandboxService,
    TenantLifecycleQueueService,
    PlatformIsolationService,
  ],
  exports: [
    PlatformTenantsService,
    PlatformTenantLifecycleService,
    PlatformSandboxService,
    TenantLifecycleQueueService,
    PlatformIsolationService,
  ],
})
export class PlatformTenantsModule {}
