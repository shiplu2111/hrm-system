import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiResponse as ApiEnvelope,
  ScheduledReportRecord,
} from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import {
  CreateScheduledReportDto,
  UpdateScheduledReportDto,
} from './dto/scheduled-report.dto';
import { ScheduledReportsService } from './scheduled-reports.service';

const ANY_REPORT_MODULE = {
  orAnyOf: [
    { module: 'payroll', action: 'view' as const },
    { module: 'attendance', action: 'view' as const },
  ],
};

@ApiTags('reports')
@ApiBearerAuth('access-token')
@RequireFeature('advanced_reports')
@Controller('companies/:companyId/reports/scheduled')
export class ScheduledReportsController {
  constructor(
    private readonly scheduledReportsService: ScheduledReportsService,
  ) {}

  @Get()
  @RequirePermission('employee', 'view', ANY_REPORT_MODULE)
  @ApiOperation({ summary: 'List scheduled report subscriptions for a company' })
  async list(
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ApiEnvelope<ScheduledReportRecord[]>> {
    return { data: await this.scheduledReportsService.list(companyId) };
  }

  @Post()
  @RequirePermission('employee', 'view', ANY_REPORT_MODULE)
  @ApiOperation({ summary: 'Create a scheduled report subscription' })
  async create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreateScheduledReportDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<ScheduledReportRecord>> {
    return {
      data: await this.scheduledReportsService.create(companyId, dto, user),
    };
  }

  @Patch(':scheduleId')
  @RequirePermission('employee', 'view', ANY_REPORT_MODULE)
  @ApiOperation({ summary: 'Update or pause/resume a scheduled report subscription' })
  async update(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Body() dto: UpdateScheduledReportDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<ScheduledReportRecord>> {
    return {
      data: await this.scheduledReportsService.update(
        companyId,
        scheduleId,
        dto,
        user,
      ),
    };
  }

  @Delete(':scheduleId')
  @RequirePermission('employee', 'view', ANY_REPORT_MODULE)
  @ApiOperation({ summary: 'Delete a scheduled report subscription' })
  async remove(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<{ id: string; deleted: boolean }>> {
    return {
      data: await this.scheduledReportsService.remove(
        companyId,
        scheduleId,
        user,
      ),
    };
  }
}
