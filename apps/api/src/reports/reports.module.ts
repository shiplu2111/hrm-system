import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { OrganizationModule } from '../organization/organization.module';
import { SettingsModule } from '../settings/settings.module';
import { AttendanceReportsService } from './attendance-reports.service';
import { DataTransferController } from './data-transfer.controller';
import { DataTransferService } from './data-transfer.service';
import { HrReportsService } from './hr-reports.service';
import { PayrollReportsService } from './payroll-reports.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ScheduledReportsController } from './scheduled-reports.controller';
import { ScheduledReportsService } from './scheduled-reports.service';

@Module({
  imports: [BillingModule, OrganizationModule, SettingsModule],
  controllers: [
    ScheduledReportsController,
    DataTransferController,
    ReportsController,
  ],
  providers: [
    ReportsService,
    PayrollReportsService,
    AttendanceReportsService,
    HrReportsService,
    ScheduledReportsService,
    DataTransferService,
  ],
})
export class ReportsModule {}
