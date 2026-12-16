import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { UpdateCompanyEmployeeTaxDeclarationDto } from './dto/payroll-tax-profiles.dto';
import { PayrollTaxProfilesService } from './payroll-tax-profiles.service';

@ApiTags('payroll-tax-profiles')
@ApiBearerAuth('access-token')
@Controller('companies/:companyId/tax-profiles')
export class PayrollTaxProfilesController {
  constructor(private readonly taxProfilesService: PayrollTaxProfilesService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  @ApiOperation({
    summary: 'List statutory tax brackets and masked employee tax declarations for a company',
  })
  async getOverview(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return {
      data: await this.taxProfilesService.getOverview(companyId),
    };
  }

  @Get('export.csv')
  @RequirePermission('payroll', 'view')
  @ApiOperation({
    summary: 'Export masked employee tax declarations and withholding summary CSV',
  })
  async exportCsv(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.taxProfilesService.exportCsv(companyId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="company-tax-profiles.csv"');
    res.status(200).send(csv);
  }

  @Patch(':employeeId')
  @RequirePermission('payroll', 'edit')
  @ApiOperation({
    summary: 'Update employee tax regime, declarations, and encrypted tax ID',
  })
  async updateDeclaration(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Body() dto: UpdateCompanyEmployeeTaxDeclarationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return {
      data: await this.taxProfilesService.updateDeclaration(
        companyId,
        employeeId,
        dto,
        user,
        { ipAddress: req.ip, device: req.headers['user-agent'] },
      ),
    };
  }
}
