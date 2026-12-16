import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ApiResponse as ApiEnvelope } from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { AttendanceDevicesService } from './attendance-devices.service';
import {
  BiometricGatewayService,
  type NormalizedBiometricPunch,
} from './biometric-gateway.service';
import {
  CreateAttendanceDeviceDto,
  ListAttendanceDevicesQueryDto,
  UpdateAttendanceDeviceDto,
} from './dto/attendance-devices.dto';

@ApiTags('attendance-devices')
@ApiBearerAuth('access-token')
@RequireFeature('attendance')
@Controller('companies/:companyId/attendance-devices')
export class AttendanceDevicesController {
  constructor(
    private readonly devicesService: AttendanceDevicesService,
    private readonly biometricGateway: BiometricGatewayService,
  ) {}

  @Get()
  @RequirePermission('attendance', 'view')
  @ApiOperation({ summary: 'List registered attendance and biometric devices for a company' })
  async list(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query() query: ListAttendanceDevicesQueryDto,
  ): Promise<ApiEnvelope<Awaited<ReturnType<AttendanceDevicesService['list']>>>> {
    return {
      data: await this.devicesService.list(companyId, query),
    };
  }

  @Post()
  @RequirePermission('attendance', 'create')
  @ApiOperation({ summary: 'Register an employee or terminal attendance device' })
  async create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateAttendanceDeviceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<Awaited<ReturnType<AttendanceDevicesService['create']>>>> {
    return {
      data: await this.devicesService.create(companyId, dto, user),
    };
  }

  @Patch(':deviceId')
  @RequirePermission('attendance', 'edit')
  @ApiOperation({ summary: 'Update attendance device authorization, details, or suspicious flag' })
  async update(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() dto: UpdateAttendanceDeviceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<Awaited<ReturnType<AttendanceDevicesService['update']>>>> {
    return {
      data: await this.devicesService.update(companyId, deviceId, dto, user),
    };
  }

  @Post(':deviceId/heartbeat')
  @RequirePermission('attendance', 'edit')
  @ApiOperation({ summary: 'Record a manual heartbeat / sync ping for a device' })
  async heartbeat(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<Awaited<ReturnType<AttendanceDevicesService['heartbeat']>>>> {
    return {
      data: await this.devicesService.heartbeat(companyId, deviceId, user),
    };
  }

  @Post(':deviceId/ingest-punches')
  @RequirePermission('attendance', 'edit')
  @ApiOperation({
    summary: 'Ingest normalized JSON or ZKTeco ATTLOG punches for a registered terminal',
  })
  async ingestPunches(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: { punches?: NormalizedBiometricPunch[]; zktecoRaw?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.biometricGateway.ingestFromAdmin(
        companyId,
        deviceId,
        body,
        user,
      ),
    };
  }

  @Delete(':deviceId')
  @RequirePermission('attendance', 'delete')
  @ApiOperation({ summary: 'Soft-delete an attendance device' })
  async remove(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<Awaited<ReturnType<AttendanceDevicesService['remove']>>>> {
    return {
      data: await this.devicesService.remove(companyId, deviceId, user),
    };
  }
}
