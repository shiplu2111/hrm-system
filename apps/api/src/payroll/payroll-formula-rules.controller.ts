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
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../rbac/require-permission.decorator';
import {
  CreatePayrollFormulaRuleDto,
  EvaluatePayrollFormulaDto,
  UpdatePayrollFormulaRuleDto,
} from './dto/payroll-formula-rules.dto';
import { PayrollFormulaRulesService } from './payroll-formula-rules.service';

@ApiTags('payroll-rules')
@ApiBearerAuth('access-token')
@Controller('companies/:companyId/payroll-rules')
export class PayrollFormulaRulesController {
  constructor(private readonly formulaRulesService: PayrollFormulaRulesService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  @ApiOperation({ summary: 'List company and country-inherited payroll formula rules' })
  async list(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return {
      data: await this.formulaRulesService.list(companyId),
    };
  }

  @Post('evaluate')
  @RequirePermission('payroll', 'view')
  @ApiOperation({ summary: 'Evaluate a payroll formula expression in sandbox Decimal mode' })
  async evaluate(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: EvaluatePayrollFormulaDto,
  ) {
    return {
      data: await this.formulaRulesService.evaluate(companyId, dto),
    };
  }

  @Post()
  @RequirePermission('payroll', 'create')
  @ApiOperation({ summary: 'Create an effective-dated company payroll formula rule' })
  async create(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body() dto: CreatePayrollFormulaRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.formulaRulesService.create(companyId, dto, user),
    };
  }

  @Patch(':ruleId')
  @RequirePermission('payroll', 'edit')
  @ApiOperation({ summary: 'Update a company payroll formula rule and increment version' })
  async update(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @Body() dto: UpdatePayrollFormulaRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.formulaRulesService.update(companyId, ruleId, dto, user),
    };
  }

  @Delete(':ruleId')
  @RequirePermission('payroll', 'delete')
  @ApiOperation({ summary: 'Delete a company payroll formula rule' })
  async remove(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('ruleId', ParseUUIDPipe) ruleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.formulaRulesService.remove(companyId, ruleId, user),
    };
  }
}
