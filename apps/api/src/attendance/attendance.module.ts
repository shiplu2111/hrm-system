import { Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module';
import { LocaleModule } from '../locale/locale.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrganizationModule } from '../organization/organization.module';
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

@Module({
  imports: [PrismaModule, NotificationsModule, LocaleModule, OrganizationModule],
  controllers: [
    AttendanceController,
    CompanyAttendanceController,
    AttendanceCorrectionController,
    AttendanceDevicesController,
    AttendanceCapturePolicyController,
    BiometricGatewayController,
  ],
  providers: [
    AttendanceService,
    AttendanceDevicesService,
    AttendanceCapturePolicyService,
    BiometricGatewayService,
  ],
  exports: [
    AttendanceService,
    AttendanceDevicesService,
    AttendanceCapturePolicyService,
    BiometricGatewayService,
  ],
})
export class AttendanceModule {}
