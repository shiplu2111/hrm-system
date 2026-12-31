import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type {
  ApiResponse as ApiEnvelope,
  ApproveEarlyAccessResult,
  PlatformEarlyAccessListResponse,
  PlatformEarlyAccessRequestView,
} from '@hrm/shared-types';
import { SkipTenantScope } from '../../common/decorators/skip-tenant-scope.decorator';
import { RequirePlatformPermission } from '../auth/decorators/require-platform-permission.decorator';
import { PlatformAuthGuard } from '../auth/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../auth/guards/platform-permissions.guard';
import { ApproveEarlyAccessDto, RejectEarlyAccessDto } from './dto/early-access.dto';
import { PublicSignupService } from './public-signup.service';

@ApiTags('platform-early-access')
@ApiBearerAuth('platform-access-token')
@SkipTenantScope()
@UseGuards(PlatformAuthGuard, PlatformPermissionsGuard)
@Controller('platform/early-access')
export class PlatformEarlyAccessController {
  constructor(private readonly signupService: PublicSignupService) {}

  @Get()
  @RequirePlatformPermission('tenant', 'view')
  @ApiOperation({
    summary: 'List Early Access applications for platform admin approval queue',
  })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  async listApplications(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') pageStr?: string,
    @Query('pageSize') pageSizeStr?: string,
  ): Promise<ApiEnvelope<PlatformEarlyAccessListResponse>> {
    const page = pageStr ? parseInt(pageStr, 10) : undefined;
    const pageSize = pageSizeStr ? parseInt(pageSizeStr, 10) : undefined;

    const data = await this.signupService.listEarlyAccessRequests({
      status,
      search,
      page: Number.isFinite(page) ? page : undefined,
      pageSize: Number.isFinite(pageSize) ? pageSize : undefined,
    });

    return { data };
  }

  @Post(':id/approve')
  @RequirePlatformPermission('tenant', 'create')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Approve verified Early Access request, provision workspace with 90-day pilot, and email login link',
  })
  async approveApplication(
    @Param('id') id: string,
    @Body() dto: ApproveEarlyAccessDto,
    @Req() req: any,
  ): Promise<ApiEnvelope<ApproveEarlyAccessResult>> {
    const actorUserId = (req.platformUser?.id || req.user?.id) as string;
    const data = await this.signupService.approveEarlyAccessRequest(
      id,
      dto,
      actorUserId,
      {
        ipAddress: (req.headers?.['x-forwarded-for'] as string) || req.ip,
        userAgent: req.headers?.['user-agent'],
      },
    );
    return { data };
  }

  @Post(':id/reject')
  @RequirePlatformPermission('tenant', 'edit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Reject Early Access request with reason, audit log, and applicant notification email',
  })
  async rejectApplication(
    @Param('id') id: string,
    @Body() dto: RejectEarlyAccessDto,
    @Req() req: any,
  ): Promise<ApiEnvelope<PlatformEarlyAccessRequestView>> {
    const actorUserId = (req.platformUser?.id || req.user?.id) as string;
    const data = await this.signupService.rejectEarlyAccessRequest(
      id,
      dto,
      actorUserId,
      {
        ipAddress: (req.headers?.['x-forwarded-for'] as string) || req.ip,
        userAgent: req.headers?.['user-agent'],
      },
    );
    return { data };
  }
}
