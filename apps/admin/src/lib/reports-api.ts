import type {
  CreateScheduledReportRequest,
  DataExportTemplateRecord,
  DataImportEntity,
  DataImportExecuteResult,
  DataImportPreviewResult,
  ReportCatalogView,
  ReportExportFormat,
  ReportPeriod,
  ReportResult,
  ScheduledReportRecord,
  UpdateScheduledReportRequest,
} from '@hrm/shared-types';
import { fetchTenantFile, type DownloadedFile } from './download';
import { tenantApiRequest } from './tenant-api-client';

const reportPath = (companyId: string, reportId: string) =>
  `/companies/${companyId}/reports/${encodeURIComponent(reportId)}`;

function periodQuery(period: Partial<ReportPeriod> | undefined, extra?: Record<string, string>): string {
  const search = new URLSearchParams(extra);
  if (period?.from) search.set('from', period.from);
  if (period?.to) search.set('to', period.to);
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export function getReportCatalog(companyId: string): Promise<ReportCatalogView> {
  return tenantApiRequest<ReportCatalogView>(`/companies/${companyId}/reports/catalog`);
}

export function runReport(
  companyId: string,
  reportId: string,
  period?: Partial<ReportPeriod>,
  signal?: AbortSignal,
): Promise<ReportResult> {
  return tenantApiRequest<ReportResult>(`${reportPath(companyId, reportId)}${periodQuery(period)}`, { signal });
}

export function fetchReportExport(
  companyId: string,
  reportId: string,
  format: ReportExportFormat,
  period?: Partial<ReportPeriod>,
): Promise<DownloadedFile> {
  return fetchTenantFile(`${reportPath(companyId, reportId)}/export${periodQuery(period, { format })}`, {
    filename: `${reportId}.${format}`,
    errorMessage: (status) => `Export failed (${status})`,
  });
}

export function listScheduledReports(
  companyId: string,
): Promise<ScheduledReportRecord[]> {
  return tenantApiRequest<ScheduledReportRecord[]>(
    `/companies/${companyId}/reports/scheduled`,
  );
}

export function createScheduledReport(
  companyId: string,
  input: CreateScheduledReportRequest,
): Promise<ScheduledReportRecord> {
  return tenantApiRequest<ScheduledReportRecord>(
    `/companies/${companyId}/reports/scheduled`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updateScheduledReport(
  companyId: string,
  scheduleId: string,
  input: UpdateScheduledReportRequest,
): Promise<ScheduledReportRecord> {
  return tenantApiRequest<ScheduledReportRecord>(
    `/companies/${companyId}/reports/scheduled/${scheduleId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function deleteScheduledReport(
  companyId: string,
  scheduleId: string,
): Promise<{ id: string; deleted: boolean }> {
  return tenantApiRequest<{ id: string; deleted: boolean }>(
    `/companies/${companyId}/reports/scheduled/${scheduleId}`,
    { method: 'DELETE' },
  );
}

export function listExportTemplates(
  companyId: string,
): Promise<DataExportTemplateRecord[]> {
  return tenantApiRequest<DataExportTemplateRecord[]>(
    `/companies/${companyId}/reports/export-templates`,
  );
}

export function previewDataImport(
  companyId: string,
  entity: DataImportEntity,
  rows: Array<Record<string, unknown>>,
): Promise<DataImportPreviewResult> {
  return tenantApiRequest<DataImportPreviewResult>(
    `/companies/${companyId}/reports/import/preview`,
    { method: 'POST', body: JSON.stringify({ entity, rows }) },
  );
}

export function executeDataImport(
  companyId: string,
  entity: DataImportEntity,
  rows: Array<Record<string, unknown>>,
): Promise<DataImportExecuteResult> {
  return tenantApiRequest<DataImportExecuteResult>(
    `/companies/${companyId}/reports/import/execute`,
    { method: 'POST', body: JSON.stringify({ entity, rows }) },
  );
}
