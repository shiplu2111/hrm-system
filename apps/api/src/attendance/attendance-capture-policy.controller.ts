import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ApiResponse as ApiEnvelope } from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { AttendanceCapturePolicyService } from './attendance-capture-policy.service';
import { UpdateAttendanceCapturePolicyDto } from './dto/attendance-capture-policy.dto';

@ApiTags('attendance-capture-policy')
@ApiBearerAuth('access-token')
@RequireFeature('attendance')
@Controller('companies/:companyId/attendance-capture-policy')
export class AttendanceCapturePolicyController {
  constructor(
    private readonly capturePolicyService: AttendanceCapturePolicyService,
  ) {}

  @Get()
  @RequirePermission('attendance', 'view')
  @ApiOperation({
    summary: 'Get attendance clock-in channels and security policy for a company',
  })
  async get(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<AttendanceCapturePolicyService['get']>>>
  > {
    return {
      data: await this.capturePolicyService.get(companyId),
    };
  }

  @Put()
  @RequirePermission('attendance', 'edit')
  @ApiOperation({
    summary: 'Save attendance clock-in channels and anti-fraud security policy',
  })
  async update(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: UpdateAttendanceCapturePolicyDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<
    ApiEnvelope<Awaited<ReturnType<AttendanceCapturePolicyService['update']>>>
  > {
    return {
      data: await this.capturePolicyService.update(companyId, dto, user),
    };
  }
}
