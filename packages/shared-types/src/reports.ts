export type ReportCategory = 'payroll' | 'attendance' | 'hr';

export type ReportExportFormat = 'csv' | 'xlsx';

export interface ReportColumn {
  key: string;
  label: string;
}

/**
 * How a report uses the from/to range: `historical` filters past activity, `upcoming`
 * looks for dates falling inside a future window, `snapshot` ignores it (current state).
 */
export type ReportPeriodMode = 'historical' | 'upcoming' | 'snapshot';

export interface ReportDefinition {
  id: string;
  category: ReportCategory;
  title: string;
  description: string;
  periodMode: ReportPeriodMode;
}

export interface ReportPeriod {
  from: string;
  to: string;
}

export interface ReportResult {
  reportId: string;
  title: string;
  category: ReportCategory;
  generatedAt: string;
  period: ReportPeriod;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | null>>;
  summary?: Record<string, string | number>;
  rowCount: number;
}

export interface ReportCatalogView {
  reports: ReportDefinition[];
}

export type ScheduledReportFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export type ScheduledReportStatus = 'active' | 'paused';

export interface ScheduledReportRecord {
  id: string;
  companyId: string;
  reportId: string;
  reportName: string;
  category: ReportCategory;
  frequency: ScheduledReportFrequency;
  format: ReportExportFormat;
  recipients: string[];
  nextRunAt: string;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  status: ScheduledReportStatus;
  createdAt: string;
}

export interface CreateScheduledReportRequest {
  reportId: string;
  frequency: ScheduledReportFrequency;
  format: ReportExportFormat;
  recipients: string[];
}

export interface UpdateScheduledReportRequest {
  frequency?: ScheduledReportFrequency;
  format?: ReportExportFormat;
  recipients?: string[];
  status?: ScheduledReportStatus;
}

export interface DataExportTemplateRecord {
  id: string;
  entity: string;
  reportId: string;
  module: 'employee' | 'payroll' | 'attendance' | 'leave';
  description: string;
  recordCount: number;
  availableFormats: ReportExportFormat[];
}

export type DataImportEntity = 'employees' | 'attendance';

export interface DataImportValidationRow {
  rowNumber: number;
  label: string;
  status: 'valid' | 'warning' | 'error';
  message: string;
}

export interface DataImportPreviewResult {
  entity: DataImportEntity;
  totalRows: number;
  validCount: number;
  warningCount: number;
  errorCount: number;
  detectedColumns: string[];
  requiredFields: string[];
  rows: DataImportValidationRow[];
}

export interface DataImportExecuteResult {
  entity: DataImportEntity;
  importedCount: number;
  skippedCount: number;
  errors: string[];
}
