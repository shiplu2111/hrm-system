import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiResponse as ApiEnvelope,
  WfhRequestRecord,
  WfhRequestStatus,
} from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  RequirePermission,
  SelfService,
} from '../rbac/require-permission.decorator';
import {
  CreateWfhRequestDto,
  ReviewWfhRequestDto,
} from './dto/wfh-request.dto';
import { WfhRequestsService } from './wfh-requests.service';

@ApiTags('attendance-wfh')
@ApiBearerAuth('access-token')
@RequireFeature('attendance')
@Controller()
export class WfhRequestsController {
  constructor(private readonly wfhRequestsService: WfhRequestsService) {}

  @Get('employees/:employeeId/wfh-requests')
  @SelfService()
  @RequirePermission('attendance', 'view')
  @ApiOperation({ summary: 'List WFH / Remote Work requests for an employee' })
  async listForEmployee(
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
  ): Promise<ApiEnvelope<WfhRequestRecord[]>> {
    return {
      data: await this.wfhRequestsService.listForEmployee(employeeId),
    };
  }

  @Post('employees/:employeeId/wfh-requests')
  @SelfService()
  @RequirePermission('attendance', 'create')
  @ApiOperation({ summary: 'Submit a WFH / Remote Work request' })
  async createForEmployee(
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Body() dto: CreateWfhRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<WfhRequestRecord>> {
    return {
      data: await this.wfhRequestsService.createForEmployee(
        employeeId,
        dto,
        user,
      ),
    };
  }

  @Patch('employees/:employeeId/wfh-requests/:requestId/cancel')
  @SelfService()
  @RequirePermission('attendance', 'edit')
  @ApiOperation({ summary: 'Cancel a pending WFH / Remote Work request' })
  async cancelForEmployee(
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<WfhRequestRecord>> {
    return {
      data: await this.wfhRequestsService.cancelForEmployee(
        employeeId,
        requestId,
        user,
      ),
    };
  }

  @Get('companies/:companyId/wfh-requests')
  @RequirePermission('attendance', 'view')
  @ApiOperation({ summary: 'List WFH / Remote Work requests for a company' })
  async listForCompany(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('status') status?: WfhRequestStatus,
  ): Promise<ApiEnvelope<WfhRequestRecord[]>> {
    return {
      data: await this.wfhRequestsService.listForCompany(companyId, status),
    };
  }

  @Patch('companies/:companyId/wfh-requests/:requestId/review')
  @RequirePermission('attendance', 'edit')
  @ApiOperation({ summary: 'Approve or reject a WFH / Remote Work request' })
  async review(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ReviewWfhRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<WfhRequestRecord>> {
    return {
      data: await this.wfhRequestsService.review(
        companyId,
        requestId,
        dto,
        user,
      ),
    };
  }
}
