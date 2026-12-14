import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { PrismaModule } from '../../database/prisma.module';
import { EmployeesModule } from '../../employees/employees.module';
import { SettingsModule } from '../../settings/settings.module';
import { TenantSetupController } from './tenant-setup.controller';
import { TenantSetupService } from './tenant-setup.service';

@Module({
  imports: [PrismaModule, SettingsModule, EmployeesModule, AuditModule],
  controllers: [TenantSetupController],
  providers: [TenantSetupService],
  exports: [TenantSetupService],
})
export class TenantSetupModule {}
