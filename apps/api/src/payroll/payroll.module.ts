import { forwardRef, Module } from '@nestjs/common';
import { RbacModule } from '../rbac/rbac.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrganizationModule } from '../organization/organization.module';
import { LoansModule } from '../loans/loans.module';
import { RuleResolverModule } from '../rule-resolver/rule-resolver.module';
import { AccountingModule } from '../accounting/accounting.module';
import { CurrencyModule } from '../currency/currency.module';
import { EmployeeTaxProfilesController } from './employee-tax-profiles.controller';
import { EmployeeTaxProfilesService } from './employee-tax-profiles.service';
import { PayComponentsController } from './pay-components.controller';
import { PayComponentsService } from './pay-components.service';
import { PaySchedulesController } from './pay-schedules.controller';
import { PaySchedulesService } from './pay-schedules.service';
import { PayrollCalculationController } from './payroll-calculation.controller';
import { PayrollCalculationService } from './payroll-calculation.service';
import { PayrollFormulaRulesController } from './payroll-formula-rules.controller';
import { PayrollFormulaRulesService } from './payroll-formula-rules.service';
import { PayrollContextService } from './payroll-context.service';
import { PayrollAdjustmentsController } from './payroll-adjustments.controller';
import { PayrollAdjustmentsService } from './payroll-adjustments.service';
import { PaymentBatchesController } from './payment-batches.controller';
import { PaymentBatchesService } from './payment-batches.service';
import { PayslipsController } from './payslips.controller';
import { PayslipService } from './payslip.service';
import { PayrollPeriodsController } from './payroll-periods.controller';
import { PayrollPeriodsService } from './payroll-periods.service';
import { PayrollRunsController } from './payroll-runs.controller';
import { PayrollRunsService } from './payroll-runs.service';
import { PayrollTaxProfilesController } from './payroll-tax-profiles.controller';
import { PayrollTaxProfilesService } from './payroll-tax-profiles.service';
import { SalaryStructuresController } from './salary-structures.controller';
import { SalaryStructuresService } from './salary-structures.service';
import { SuperannuationPayrollService } from './superannuation-payroll.service';
import { SuperannuationController } from './superannuation.controller';
import { SuperannuationSettingsService } from './superannuation-settings.service';

@Module({
  imports: [
    OrganizationModule,
    RbacModule,
    NotificationsModule,
    LoansModule,
    RuleResolverModule,
    forwardRef(() => AccountingModule),
    CurrencyModule,
  ],
  controllers: [
    PayComponentsController,
    PaySchedulesController,
    SalaryStructuresController,
    PayrollCalculationController,
    PayrollFormulaRulesController,
    PayrollPeriodsController,
    PayrollRunsController,
    PayrollTaxProfilesController,
    PayrollAdjustmentsController,
    PayslipsController,
    PaymentBatchesController,
    EmployeeTaxProfilesController,
    SuperannuationController,
  ],
  providers: [
    PayComponentsService,
    PaySchedulesService,
    EmployeeTaxProfilesService,
    SalaryStructuresService,
    PayrollCalculationService,
    PayrollFormulaRulesService,
    PayrollContextService,
    SuperannuationPayrollService,
    SuperannuationSettingsService,
    PayrollPeriodsService,
    PayrollRunsService,
    PayrollTaxProfilesService,
    PayrollAdjustmentsService,
    PayslipService,
    PaymentBatchesService,
  ],
  exports: [
    PayComponentsService,
    PaySchedulesService,
    SalaryStructuresService,
    PayrollCalculationService,
    PayrollFormulaRulesService,
    PayrollPeriodsService,
    PayrollRunsService,
    PayrollTaxProfilesService,
    PayrollAdjustmentsService,
    PayslipService,
    PaymentBatchesService,
    EmployeeTaxProfilesService,
  ],
})
export class PayrollModule {}
