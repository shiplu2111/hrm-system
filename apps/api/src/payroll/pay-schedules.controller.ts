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
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import {
  CreatePayScheduleDto,
  ListPaySchedulesQueryDto,
  UpdatePayScheduleDto,
} from './dto/pay-schedules.dto';
import { PaySchedulesService } from './pay-schedules.service';

@ApiTags('pay-schedules')
@ApiBearerAuth('access-token')
@Controller('companies/:companyId/pay-schedules')
export class PaySchedulesController {
  constructor(private readonly paySchedulesService: PaySchedulesService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  @ApiOperation({ summary: 'List pay schedules and summary metrics for a company' })
  async list(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query() query: ListPaySchedulesQueryDto,
  ) {
    return {
      data: await this.paySchedulesService.list(companyId, query),
    };
  }

  @Post()
  @RequirePermission('payroll', 'create')
  @ApiOperation({ summary: 'Create a pay schedule for a company' })
  async create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreatePayScheduleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paySchedulesService.create(companyId, dto, user),
    };
  }

  @Patch(':scheduleId')
  @RequirePermission('payroll', 'edit')
  @ApiOperation({ summary: 'Update a pay schedule' })
  async update(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Body() dto: UpdatePayScheduleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paySchedulesService.update(companyId, scheduleId, dto, user),
    };
  }

  @Delete(':scheduleId')
  @RequirePermission('payroll', 'delete')
  @ApiOperation({ summary: 'Delete a pay schedule' })
  async remove(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.paySchedulesService.remove(companyId, scheduleId, user),
    };
  }
}
