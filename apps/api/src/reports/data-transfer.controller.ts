import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  ApiResponse as ApiEnvelope,
  DataExportTemplateRecord,
  DataImportExecuteResult,
  DataImportPreviewResult,
} from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { DataTransferService } from './data-transfer.service';
import { DataImportBatchDto } from './dto/data-transfer.dto';

const ANY_REPORT_MODULE = {
  orAnyOf: [
    { module: 'payroll', action: 'view' as const },
    { module: 'attendance', action: 'view' as const },
  ],
};

@ApiTags('reports')
@ApiBearerAuth('access-token')
@RequireFeature('advanced_reports')
@Controller('companies/:companyId/reports')
export class DataTransferController {
  constructor(private readonly dataTransferService: DataTransferService) {}

  @Get('export-templates')
  @RequirePermission('employee', 'view', ANY_REPORT_MODULE)
  @ApiOperation({ summary: 'List live dataset export templates with record counts' })
  async listExportTemplates(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<DataExportTemplateRecord[]>> {
    return {
      data: await this.dataTransferService.listExportTemplates(companyId, user),
    };
  }

  @Post('import/preview')
  @RequirePermission('employee', 'create')
  @ApiOperation({ summary: 'Validate parsed CSV/JSON rows before bulk import' })
  async previewImport(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: DataImportBatchDto,
  ): Promise<ApiEnvelope<DataImportPreviewResult>> {
    return {
      data: await this.dataTransferService.previewImport(
        companyId,
        dto.entity,
        dto.rows,
      ),
    };
  }

  @Post('import/execute')
  @RequirePermission('employee', 'create')
  @ApiOperation({ summary: 'Execute validated bulk data import into company workspace' })
  async executeImport(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: DataImportBatchDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<DataImportExecuteResult>> {
    return {
      data: await this.dataTransferService.executeImport(
        companyId,
        dto.entity,
        dto.rows,
        user,
      ),
    };
  }
}
