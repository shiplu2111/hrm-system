import type {
  CompanyEmployeeTaxProfileRow,
  CompanyTaxProfilesOverviewResponse,
  CreatePayComponentRequest,
  CreatePayScheduleRequest,
  CreatePaymentBatchRequest,
  CreatePayrollFormulaRuleRequest,
  CreateSalaryStructureRequest,
  EvaluatePayrollFormulaRequest,
  EvaluatePayrollFormulaResult,
  PayComponentImpactRequest,
  PayComponentImpactResult,
  PayComponentRecord,
  PayScheduleRecord,
  PaySchedulesListResponse,
  PaymentBatchRecord,
  PaymentBatchTransitionResult,
  PayrollCalculationPreview,
  PayrollFormulaRuleRecord,
  PayrollFormulaRulesListResponse,
  PayrollSimulationRequest,
  PayrollSimulationResult,
  ReviseSalaryStructureRequest,
  ReviseSalaryStructureResult,
  SalaryStructurePayrollLock,
  SalaryStructureRecord,
  UpdateCompanyEmployeeTaxDeclarationRequest,
  UpdatePayComponentRequest,
  UpdatePayScheduleRequest,
  UpdatePayrollFormulaRuleRequest,
  UpdateSalaryStructureRequest,
} from '@hrm/shared-types';
import { fetchTenantFile, type DownloadedFile } from './download';
import { tenantApiRequest } from './tenant-api-client';

export function listPayComponents(companyId: string): Promise<PayComponentRecord[]> {
  return tenantApiRequest<PayComponentRecord[]>(`/companies/${companyId}/pay-components`);
}

/** Company-wide what-if for a component rule change; nothing is saved. */
export function previewPayComponentImpact(
  companyId: string,
  componentId: string,
  input: PayComponentImpactRequest,
): Promise<PayComponentImpactResult> {
  return tenantApiRequest<PayComponentImpactResult>(
    `/companies/${companyId}/pay-components/${componentId}/impact`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function createPayComponent(
  companyId: string,
  input: CreatePayComponentRequest,
): Promise<PayComponentRecord> {
  return tenantApiRequest<PayComponentRecord>(`/companies/${companyId}/pay-components`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updatePayComponent(
  companyId: string,
  componentId: string,
  input: UpdatePayComponentRequest,
): Promise<PayComponentRecord> {
  return tenantApiRequest<PayComponentRecord>(
    `/companies/${companyId}/pay-components/${componentId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deletePayComponent(companyId: string, componentId: string): Promise<void> {
  return tenantApiRequest<void>(`/companies/${companyId}/pay-components/${componentId}`, {
    method: 'DELETE',
  });
}

export function listSalaryStructures(employeeId: string): Promise<SalaryStructureRecord[]> {
  return tenantApiRequest<SalaryStructureRecord[]>(`/employees/${employeeId}/salary-structures`);
}

export function getSalaryStructurePayrollLock(
  employeeId: string,
): Promise<SalaryStructurePayrollLock> {
  return tenantApiRequest<SalaryStructurePayrollLock>(
    `/employees/${employeeId}/salary-structures/payroll-lock`,
  );
}

export function createSalaryStructure(
  employeeId: string,
  input: CreateSalaryStructureRequest,
): Promise<SalaryStructureRecord> {
  return tenantApiRequest<SalaryStructureRecord>(`/employees/${employeeId}/salary-structures`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateSalaryStructure(
  employeeId: string,
  structureId: string,
  input: UpdateSalaryStructureRequest,
): Promise<SalaryStructureRecord> {
  return tenantApiRequest<SalaryStructureRecord>(
    `/employees/${employeeId}/salary-structures/${structureId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function reviseSalaryStructure(
  employeeId: string,
  structureId: string,
  input: ReviseSalaryStructureRequest,
): Promise<ReviseSalaryStructureResult> {
  return tenantApiRequest<ReviseSalaryStructureResult>(
    `/employees/${employeeId}/salary-structures/${structureId}/revise`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function deleteSalaryStructure(employeeId: string, structureId: string): Promise<void> {
  return tenantApiRequest<void>(`/employees/${employeeId}/salary-structures/${structureId}`, {
    method: 'DELETE',
  });
}

export function previewPayroll(
  employeeId: string,
  asOf?: string,
): Promise<PayrollCalculationPreview> {
  const qs = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
  return tenantApiRequest<PayrollCalculationPreview>(`/employees/${employeeId}/payroll/preview${qs}`);
}

/** What-if calculation; nothing is saved (PAYROLL_LOGIC.md §8). */
export function simulatePayroll(
  employeeId: string,
  input: PayrollSimulationRequest,
): Promise<PayrollSimulationResult> {
  return tenantApiRequest<PayrollSimulationResult>(`/employees/${employeeId}/payroll/simulate`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function listPaySchedules(companyId: string): Promise<PaySchedulesListResponse> {
  return tenantApiRequest<PaySchedulesListResponse>(`/companies/${companyId}/pay-schedules`);
}

export function createPaySchedule(
  companyId: string,
  input: CreatePayScheduleRequest,
): Promise<PayScheduleRecord> {
  return tenantApiRequest<PayScheduleRecord>(`/companies/${companyId}/pay-schedules`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updatePaySchedule(
  companyId: string,
  scheduleId: string,
  input: UpdatePayScheduleRequest,
): Promise<PayScheduleRecord> {
  return tenantApiRequest<PayScheduleRecord>(
    `/companies/${companyId}/pay-schedules/${scheduleId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function deletePaySchedule(
  companyId: string,
  scheduleId: string,
): Promise<{ deleted: true; id: string }> {
  return tenantApiRequest<{ deleted: true; id: string }>(
    `/companies/${companyId}/pay-schedules/${scheduleId}`,
    { method: 'DELETE' },
  );
}

export function listPayrollFormulaRules(companyId: string): Promise<PayrollFormulaRulesListResponse> {
  return tenantApiRequest<PayrollFormulaRulesListResponse>(
    `/companies/${companyId}/payroll-rules`,
  );
}

export function createPayrollFormulaRule(
  companyId: string,
  input: CreatePayrollFormulaRuleRequest,
): Promise<PayrollFormulaRuleRecord> {
  return tenantApiRequest<PayrollFormulaRuleRecord>(`/companies/${companyId}/payroll-rules`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updatePayrollFormulaRule(
  companyId: string,
  ruleId: string,
  input: UpdatePayrollFormulaRuleRequest,
): Promise<PayrollFormulaRuleRecord> {
  return tenantApiRequest<PayrollFormulaRuleRecord>(
    `/companies/${companyId}/payroll-rules/${ruleId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function deletePayrollFormulaRule(
  companyId: string,
  ruleId: string,
): Promise<{ deleted: true; id: string }> {
  return tenantApiRequest<{ deleted: true; id: string }>(
    `/companies/${companyId}/payroll-rules/${ruleId}`,
    { method: 'DELETE' },
  );
}

export function evaluatePayrollFormula(
  companyId: string,
  input: EvaluatePayrollFormulaRequest,
): Promise<EvaluatePayrollFormulaResult> {
  return tenantApiRequest<EvaluatePayrollFormulaResult>(
    `/companies/${companyId}/payroll-rules/evaluate`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function getCompanyTaxProfilesOverview(
  companyId: string,
): Promise<CompanyTaxProfilesOverviewResponse> {
  return tenantApiRequest<CompanyTaxProfilesOverviewResponse>(
    `/companies/${companyId}/tax-profiles`,
  );
}

export function updateCompanyEmployeeTaxDeclaration(
  companyId: string,
  employeeId: string,
  input: UpdateCompanyEmployeeTaxDeclarationRequest,
): Promise<CompanyEmployeeTaxProfileRow> {
  return tenantApiRequest<CompanyEmployeeTaxProfileRow>(
    `/companies/${companyId}/tax-profiles/${employeeId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function downloadCompanyTaxProfilesCsv(companyId: string): Promise<DownloadedFile> {
  return fetchTenantFile(`/companies/${companyId}/tax-profiles/export.csv`, {
    filename: 'company-tax-profiles.csv',
    errorMessage: (status) => `Failed to export tax profiles (${status})`,
  });
}

export function listPaymentBatches(companyId: string): Promise<PaymentBatchRecord[]> {
  return tenantApiRequest<PaymentBatchRecord[]>(`/companies/${companyId}/payment-batches`);
}

export function createPaymentBatch(
  companyId: string,
  input: CreatePaymentBatchRequest,
): Promise<PaymentBatchRecord> {
  return tenantApiRequest<PaymentBatchRecord>(`/companies/${companyId}/payment-batches`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function submitPaymentBatch(
  companyId: string,
  batchId: string,
): Promise<PaymentBatchTransitionResult> {
  return tenantApiRequest<PaymentBatchTransitionResult>(
    `/companies/${companyId}/payment-batches/${batchId}/submit`,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function markPaymentBatchPaid(
  companyId: string,
  batchId: string,
  transactionReference?: string,
): Promise<PaymentBatchTransitionResult> {
  return tenantApiRequest<PaymentBatchTransitionResult>(
    `/companies/${companyId}/payment-batches/${batchId}/mark-paid`,
    {
      method: 'POST',
      body: JSON.stringify(
        transactionReference?.trim()
          ? { transactionReference: transactionReference.trim() }
          : {},
      ),
    },
  );
}

export function markPaymentBatchFailed(
  companyId: string,
  batchId: string,
  failureReason: string,
): Promise<PaymentBatchTransitionResult> {
  return tenantApiRequest<PaymentBatchTransitionResult>(
    `/companies/${companyId}/payment-batches/${batchId}/mark-failed`,
    {
      method: 'POST',
      body: JSON.stringify({ failureReason: failureReason.trim() }),
    },
  );
}

export function downloadPaymentBatchCsv(
  companyId: string,
  batchId: string,
  fallbackRef = 'payment-batch',
): Promise<DownloadedFile> {
  return fetchTenantFile(`/companies/${companyId}/payment-batches/${batchId}/export.csv`, {
    filename: `${fallbackRef.toLowerCase()}.csv`,
    errorMessage: (status) => `Failed to export payment batch (${status})`,
  });
}

export type BankTransferRail = 'nacha' | 'sepa' | 'bacs' | 'beftn';

export function downloadPaymentBatchRail(
  companyId: string,
  batchId: string,
  rail: BankTransferRail,
  fallbackRef = 'payment-batch',
): Promise<DownloadedFile> {
  const ext = rail === 'nacha' ? 'ach' : rail === 'sepa' ? 'xml' : 'csv';
  return fetchTenantFile(
    `/companies/${companyId}/payment-batches/${batchId}/export-rail?rail=${encodeURIComponent(rail)}`,
    {
      filename: `${fallbackRef.toLowerCase()}-${rail}.${ext}`,
      errorMessage: (status) => `Failed to export ${rail.toUpperCase()} file (${status})`,
    },
  );
}

export function reconcilePaymentBatch(
  companyId: string,
  batchId: string,
  payload: {
    batchStatus?: 'paid' | 'failed';
    transactionReference?: string;
    failureReason?: string;
    items?: Array<{
      itemId: string;
      status: 'paid' | 'failed';
      transactionReference?: string;
      failureReason?: string;
    }>;
  },
): Promise<PaymentBatchTransitionResult> {
  return tenantApiRequest<PaymentBatchTransitionResult>(
    `/companies/${companyId}/payment-batches/${batchId}/reconcile`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}
