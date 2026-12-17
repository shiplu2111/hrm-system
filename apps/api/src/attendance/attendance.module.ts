import { Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module';
import { LocaleModule } from '../locale/locale.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrganizationModule } from '../organization/organization.module';
import { RuleResolverModule } from '../rule-resolver/rule-resolver.module';
import {
  AttendanceController,
  AttendanceCorrectionController,
  CompanyAttendanceController,
} from './attendance.controller';
import { AttendanceCapturePolicyController } from './attendance-capture-policy.controller';
import { AttendanceCapturePolicyService } from './attendance-capture-policy.service';
import { AttendanceDevicesController } from './attendance-devices.controller';
import { AttendanceDevicesService } from './attendance-devices.service';
import { AttendanceService } from './attendance.service';
import { BiometricGatewayController } from './biometric-gateway.controller';
import { BiometricGatewayService } from './biometric-gateway.service';
import { OvertimePolicyController } from './overtime-policy.controller';
import { OvertimePolicyService } from './overtime-policy.service';
import { WfhRequestsController } from './wfh-requests.controller';
import { WfhRequestsService } from './wfh-requests.service';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    LocaleModule,
    OrganizationModule,
    RuleResolverModule,
  ],
  controllers: [
    AttendanceController,
    CompanyAttendanceController,
    AttendanceCorrectionController,
    AttendanceDevicesController,
    AttendanceCapturePolicyController,
    BiometricGatewayController,
    OvertimePolicyController,
    WfhRequestsController,
  ],
  providers: [
    AttendanceService,
    AttendanceDevicesService,
    AttendanceCapturePolicyService,
    BiometricGatewayService,
    OvertimePolicyService,
    WfhRequestsService,
  ],
  exports: [
    AttendanceService,
    AttendanceDevicesService,
    AttendanceCapturePolicyService,
    BiometricGatewayService,
    OvertimePolicyService,
    WfhRequestsService,
  ],
})
export class AttendanceModule {}
