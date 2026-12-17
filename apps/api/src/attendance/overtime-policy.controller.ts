import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiResponse as ApiEnvelope,
  CompanyOvertimePolicyRecord,
} from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { UpdateOvertimePolicyDto } from './dto/overtime-policy.dto';
import { OvertimePolicyService } from './overtime-policy.service';

@ApiTags('attendance')
@ApiBearerAuth('access-token')
@RequireFeature('attendance')
@Controller('companies/:companyId/overtime-policy')
export class OvertimePolicyController {
  constructor(
    private readonly overtimePolicyService: OvertimePolicyService,
  ) {}

  @Get()
  @RequirePermission('attendance', 'view')
  @ApiOperation({
    summary:
      'Resolve effective company overtime policy (Global -> Country -> State -> Company)',
  })
  async get(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('asOf') asOf?: string,
  ): Promise<ApiEnvelope<CompanyOvertimePolicyRecord>> {
    return {
      data: await this.overtimePolicyService.get(companyId, asOf),
    };
  }

  @Put()
  @RequirePermission('attendance', 'edit')
  @ApiOperation({
    summary: 'Create or update company-level overtime policy override',
  })
  async update(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: UpdateOvertimePolicyDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<CompanyOvertimePolicyRecord>> {
    return {
      data: await this.overtimePolicyService.update(companyId, dto, user),
    };
  }

  @Delete()
  @RequirePermission('attendance', 'edit')
  @ApiOperation({
    summary:
      'Remove company-level overtime policy override and revert to statutory defaults',
  })
  async resetOverride(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<CompanyOvertimePolicyRecord>> {
    return {
      data: await this.overtimePolicyService.resetOverride(companyId, user),
    };
  }
}
