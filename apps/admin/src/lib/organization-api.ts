import type {
  CompanyBranchRecord,
  CompanyProfileRecord,
  CompanySummary,
  CostCentreRecord,
  CreateCompanyBranchRequest,
  DepartmentRecord,
  DepartmentTreeNode,
  DesignationRecord,
  JobLevelRecord,
  NamedOrgEntity,
  OrgChartData,
  TenantSetupStatusView,
  SaveSetupCompanyProfileInput,
  SaveSetupLocationsDepartmentsInput,
  SaveSetupWorkScheduleInput,
  SaveSetupBrandingInput,
  CompleteTenantSetupInput,
  UpdateCompanyBranchRequest,
  UpdateCompanyProfileRequest,
} from '@hrm/shared-types';
import {
  ApiError,
  getTenantAccessToken,
  tenantApiRequest,
} from './tenant-api-client';

function companyPath(companyId: string, resource: string): string {
  return `/organization/companies/${companyId}/${resource}`;
}

export function listCompanies(): Promise<CompanySummary[]> {
  return tenantApiRequest<CompanySummary[]>('/organization/companies');
}

export function getOrgChart(companyId: string): Promise<OrgChartData> {
  return tenantApiRequest<OrgChartData>(companyPath(companyId, 'org-chart'));
}

// Departments
export function listDepartments(companyId: string): Promise<DepartmentRecord[]> {
  return tenantApiRequest<DepartmentRecord[]>(
    companyPath(companyId, 'departments'),
  );
}

export function getDepartmentTree(
  companyId: string,
): Promise<DepartmentTreeNode[]> {
  return tenantApiRequest<DepartmentTreeNode[]>(
    companyPath(companyId, 'departments/tree'),
  );
}

export function createDepartment(
  companyId: string,
  input: { name: string; parentDepartmentId?: string | null },
): Promise<DepartmentRecord> {
  return tenantApiRequest<DepartmentRecord>(
    companyPath(companyId, 'departments'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateDepartment(
  companyId: string,
  id: string,
  input: { name?: string; parentDepartmentId?: string | null },
): Promise<DepartmentRecord> {
  return tenantApiRequest<DepartmentRecord>(
    `${companyPath(companyId, 'departments')}/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteDepartment(companyId: string, id: string): Promise<void> {
  return tenantApiRequest<void>(
    `${companyPath(companyId, 'departments')}/${id}`,
    { method: 'DELETE' },
  );
}

// Job levels
export function listJobLevels(companyId: string): Promise<JobLevelRecord[]> {
  return tenantApiRequest<JobLevelRecord[]>(
    companyPath(companyId, 'job-levels'),
  );
}

export function createJobLevel(
  companyId: string,
  input: { code: string; name: string; rank: number },
): Promise<JobLevelRecord> {
  return tenantApiRequest<JobLevelRecord>(
    companyPath(companyId, 'job-levels'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateJobLevel(
  companyId: string,
  id: string,
  input: Partial<{ code: string; name: string; rank: number }>,
): Promise<JobLevelRecord> {
  return tenantApiRequest<JobLevelRecord>(
    `${companyPath(companyId, 'job-levels')}/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteJobLevel(companyId: string, id: string): Promise<void> {
  return tenantApiRequest<void>(
    `${companyPath(companyId, 'job-levels')}/${id}`,
    { method: 'DELETE' },
  );
}

// Designations
export function listDesignations(
  companyId: string,
): Promise<DesignationRecord[]> {
  return tenantApiRequest<DesignationRecord[]>(
    companyPath(companyId, 'designations'),
  );
}

export function createDesignation(
  companyId: string,
  input: {
    name: string;
    departmentId?: string | null;
    jobLevelId?: string | null;
    salaryGrade?: string | null;
  },
): Promise<DesignationRecord> {
  return tenantApiRequest<DesignationRecord>(
    companyPath(companyId, 'designations'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateDesignation(
  companyId: string,
  id: string,
  input: Partial<{
    name: string;
    departmentId: string | null;
    jobLevelId: string | null;
    salaryGrade: string | null;
  }>,
): Promise<DesignationRecord> {
  return tenantApiRequest<DesignationRecord>(
    `${companyPath(companyId, 'designations')}/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteDesignation(companyId: string, id: string): Promise<void> {
  return tenantApiRequest<void>(
    `${companyPath(companyId, 'designations')}/${id}`,
    { method: 'DELETE' },
  );
}

// Employment types
export function listEmploymentTypes(
  companyId: string,
): Promise<NamedOrgEntity[]> {
  return tenantApiRequest<NamedOrgEntity[]>(
    companyPath(companyId, 'employment-types'),
  );
}

export function createEmploymentType(
  companyId: string,
  input: { name: string },
): Promise<NamedOrgEntity> {
  return tenantApiRequest<NamedOrgEntity>(
    companyPath(companyId, 'employment-types'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateEmploymentType(
  companyId: string,
  id: string,
  input: { name: string },
): Promise<NamedOrgEntity> {
  return tenantApiRequest<NamedOrgEntity>(
    `${companyPath(companyId, 'employment-types')}/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteEmploymentType(
  companyId: string,
  id: string,
): Promise<void> {
  return tenantApiRequest<void>(
    `${companyPath(companyId, 'employment-types')}/${id}`,
    { method: 'DELETE' },
  );
}

// Teams
export function listTeams(companyId: string): Promise<NamedOrgEntity[]> {
  return tenantApiRequest<NamedOrgEntity[]>(companyPath(companyId, 'teams'));
}

export function createTeam(
  companyId: string,
  input: { name: string },
): Promise<NamedOrgEntity> {
  return tenantApiRequest<NamedOrgEntity>(companyPath(companyId, 'teams'), {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTeam(
  companyId: string,
  id: string,
  input: { name: string },
): Promise<NamedOrgEntity> {
  return tenantApiRequest<NamedOrgEntity>(
    `${companyPath(companyId, 'teams')}/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteTeam(companyId: string, id: string): Promise<void> {
  return tenantApiRequest<void>(`${companyPath(companyId, 'teams')}/${id}`, {
    method: 'DELETE',
  });
}

// Cost centres
export function listCostCentres(
  companyId: string,
): Promise<CostCentreRecord[]> {
  return tenantApiRequest<CostCentreRecord[]>(
    companyPath(companyId, 'cost-centres'),
  );
}

export function createCostCentre(
  companyId: string,
  input: { name: string; code: string },
): Promise<CostCentreRecord> {
  return tenantApiRequest<CostCentreRecord>(
    companyPath(companyId, 'cost-centres'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateCostCentre(
  companyId: string,
  id: string,
  input: Partial<{ name: string; code: string }>,
): Promise<CostCentreRecord> {
  return tenantApiRequest<CostCentreRecord>(
    `${companyPath(companyId, 'cost-centres')}/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteCostCentre(companyId: string, id: string): Promise<void> {
  return tenantApiRequest<void>(
    `${companyPath(companyId, 'cost-centres')}/${id}`,
    { method: 'DELETE' },
  );
}

export function getCompanyProfile(companyId: string): Promise<CompanyProfileRecord> {
  return tenantApiRequest<CompanyProfileRecord>(
    `/organization/companies/${companyId}/profile`,
  );
}

export function updateCompany(
  companyId: string,
  input: UpdateCompanyProfileRequest & {
    timezone?: string;
    dateFormat?: string;
    numberFormat?: string;
  },
): Promise<CompanyProfileRecord> {
  return tenantApiRequest<CompanyProfileRecord>(
    `/organization/companies/${companyId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export async function uploadCompanyLogo(
  companyId: string,
  file: File,
): Promise<CompanyProfileRecord> {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
  const token = getTenantAccessToken();
  const form = new FormData();
  form.append('file', file);

  const response = await fetch(`${apiBase}/organization/companies/${companyId}/logo`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    data?: CompanyProfileRecord;
    error?: { code?: string; message?: string };
  };

  if (!response.ok || !payload.data) {
    throw new ApiError(
      payload.error?.message ?? `Logo upload failed (${response.status})`,
      response.status,
      payload.error?.code,
    );
  }

  return payload.data;
}

export async function fetchCompanyLogoObjectUrl(
  companyId: string,
): Promise<string | null> {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
  const token = getTenantAccessToken();
  const response = await fetch(`${apiBase}/organization/companies/${companyId}/logo`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) return null;
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export function listCompanyBranches(
  companyId: string,
): Promise<CompanyBranchRecord[]> {
  return tenantApiRequest<CompanyBranchRecord[]>(
    companyPath(companyId, 'locations'),
  );
}

export function createCompanyBranch(
  companyId: string,
  input: CreateCompanyBranchRequest,
): Promise<CompanyBranchRecord> {
  return tenantApiRequest<CompanyBranchRecord>(
    companyPath(companyId, 'locations'),
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateCompanyBranch(
  companyId: string,
  locationId: string,
  input: UpdateCompanyBranchRequest,
): Promise<CompanyBranchRecord> {
  return tenantApiRequest<CompanyBranchRecord>(
    `${companyPath(companyId, 'locations')}/${locationId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteCompanyBranch(
  companyId: string,
  locationId: string,
): Promise<void> {
  return tenantApiRequest<void>(
    `${companyPath(companyId, 'locations')}/${locationId}`,
    { method: 'DELETE' },
  );
}

export function updateCurrentTenant(
  input: { name?: string },
): Promise<{ id: string; name: string }> {
  return tenantApiRequest<{ id: string; name: string }>(
    '/organization/tenant',
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

// --- First-Time Tenant Setup Wizard ---

export function getTenantSetupStatus(): Promise<TenantSetupStatusView> {
  return tenantApiRequest<TenantSetupStatusView>('/organization/setup');
}

export function saveSetupCompanyProfile(
  input: SaveSetupCompanyProfileInput,
): Promise<TenantSetupStatusView> {
  return tenantApiRequest<TenantSetupStatusView>(
    '/organization/setup/steps/company-profile',
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function saveSetupLocationsDepartments(
  input: SaveSetupLocationsDepartmentsInput,
): Promise<TenantSetupStatusView> {
  return tenantApiRequest<TenantSetupStatusView>(
    '/organization/setup/steps/locations-departments',
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function saveSetupWorkSchedule(
  input: SaveSetupWorkScheduleInput,
): Promise<TenantSetupStatusView> {
  return tenantApiRequest<TenantSetupStatusView>(
    '/organization/setup/steps/work-schedule',
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function saveSetupBranding(
  input: SaveSetupBrandingInput,
): Promise<TenantSetupStatusView> {
  return tenantApiRequest<TenantSetupStatusView>(
    '/organization/setup/steps/branding',
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function completeTenantSetup(
  input: CompleteTenantSetupInput,
): Promise<TenantSetupStatusView> {
  return tenantApiRequest<TenantSetupStatusView>('/organization/setup/complete', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
