import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import type {
  DataExportTemplateRecord,
  DataImportEntity,
  DataImportExecuteResult,
  DataImportPreviewResult,
  ReportDefinition,
  ReportExportFormat,
  ScheduledReportFrequency,
  ScheduledReportRecord,
} from '@hrm/shared-types';
import {
  Upload,
  CheckCircle2,
  FileSpreadsheet,
  ArrowRight,
  ArrowLeft,
  Plus,
  Download,
  Check,
  Trash2,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Label, Select } from '@/components/ui/Form';
import { Toggle } from '@/components/ui/Toggle';
import { ReportsHubNav } from '@/components/reports/ReportsHubNav';
import { useCompany } from '@/context/CompanyContext';
import { useNav } from '@/context/NavContext';
import {
  createScheduledReport,
  deleteScheduledReport,
  executeDataImport,
  fetchReportExport,
  getReportCatalog,
  listExportTemplates,
  listScheduledReports,
  previewDataImport,
  updateScheduledReport,
} from '@/lib/reports-api';
import { reportsCopy } from '@/lib/reports-copy';

function parseCsvRows(text: string): Array<Record<string, unknown>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitCsvLine(lines[0]!);
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) row[h] = values[idx] ?? '';
    });
    return row;
  });
}

export function ReportsHubPage() {
  const { companyId } = useCompany();
  const { current } = useNav();
  const activeTab: 'scheduled' | 'import' | 'export' =
    current === 'data-import' ? 'import' : current === 'data-export' ? 'export' : 'scheduled';
  const [catalog, setCatalog] = useState<ReportDefinition[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string>('');

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [schedList, setSchedList] = useState<ScheduledReportRecord[]>([]);
  const [schedLoading, setSchedLoading] = useState(true);
  const [schedSaving, setSchedSaving] = useState(false);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [schedFrequency, setSchedFrequency] = useState<ScheduledReportFrequency>('monthly');
  const [schedFormat, setSchedFormat] = useState<ReportExportFormat>('csv');
  const [schedRecipients, setSchedRecipients] = useState('');

  const [importStep, setImportStep] = useState(1);
  const [importEntity, setImportEntity] = useState<DataImportEntity>('employees');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<Array<Record<string, unknown>>>([]);
  const [importPreview, setImportPreview] = useState<DataImportPreviewResult | null>(null);
  const [importResult, setImportResult] = useState<DataImportExecuteResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [exportTemplates, setExportTemplates] = useState<DataExportTemplateRecord[]>([]);
  const [exportLoading, setExportLoading] = useState(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    if (!companyId) return;
    try {
      const data = await getReportCatalog(companyId);
      setCatalog(data.reports);
      if (data.reports.length > 0) {
        setSelectedReportId((prev) => prev || data.reports[0]!.id);
      }
    } catch {
      setCatalog([]);
    }
  }, [companyId]);

  const loadSchedules = useCallback(async () => {
    if (!companyId) return;
    setSchedLoading(true);
    setSchedError(null);
    try {
      const rows = await listScheduledReports(companyId);
      setSchedList(rows);
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Failed to load scheduled reports.');
    } finally {
      setSchedLoading(false);
    }
  }, [companyId]);

  const loadExportTemplates = useCallback(async () => {
    if (!companyId) return;
    setExportLoading(true);
    setExportError(null);
    try {
      const rows = await listExportTemplates(companyId);
      setExportTemplates(rows);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to load export templates.');
    } finally {
      setExportLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadCatalog();
    void loadSchedules();
    void loadExportTemplates();
  }, [loadCatalog, loadSchedules, loadExportTemplates]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportPreview(null);
    setImportResult(null);
    try {
      const text = await file.text();
      let rows: Array<Record<string, unknown>> = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text) as unknown;
        if (!Array.isArray(parsed)) {
          throw new Error('JSON file must contain an array of row objects.');
        }
        rows = parsed as Array<Record<string, unknown>>;
      } else {
        rows = parseCsvRows(text);
      }
      if (rows.length === 0) {
        throw new Error('No data rows detected in the selected file.');
      }
      setUploadedFileName(file.name);
      setParsedRows(rows);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not parse file.');
      setUploadedFileName(null);
      setParsedRows([]);
    }
  };

  const handleAdvanceImport = async () => {
    if (!companyId) return;
    if (importStep === 2) {
      setImportBusy(true);
      setImportError(null);
      try {
        const preview = await previewDataImport(companyId, importEntity, parsedRows);
        setImportPreview(preview);
        setImportStep(3);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Validation failed.');
      } finally {
        setImportBusy(false);
      }
      return;
    }
    setImportStep((s) => Math.min(4, s + 1));
  };

  const handleExecuteImport = async () => {
    if (!companyId || parsedRows.length === 0) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const result = await executeDataImport(companyId, importEntity, parsedRows);
      setImportResult(result);
      void loadExportTemplates();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleDownloadExport = async (tpl: DataExportTemplateRecord, format: ReportExportFormat) => {
    if (!companyId) return;
    const key = `${tpl.id}:${format}`;
    setExportingKey(key);
    setExportError(null);
    try {
      const { blob, filename } = await fetchReportExport(companyId, tpl.reportId, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export download failed.');
    } finally {
      setExportingKey(null);
    }
  };

  const openScheduleModal = (report?: ReportDefinition) => {
    if (report) {
      setSelectedReportId(report.id);
    } else if (catalog[0]) {
      setSelectedReportId(catalog[0].id);
    }
    setSchedError(null);
    setScheduleModalOpen(true);
  };

  const handleSaveSchedule = async () => {
    if (!companyId || !selectedReportId) return;
    const recipients = schedRecipients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (recipients.length === 0) {
      setSchedError('Please enter at least one recipient email address.');
      return;
    }

    setSchedSaving(true);
    setSchedError(null);
    try {
      const created = await createScheduledReport(companyId, {
        reportId: selectedReportId,
        frequency: schedFrequency,
        format: schedFormat,
        recipients,
      });
      setSchedList((prev) => [created, ...prev]);
      setSchedRecipients('');
      setScheduleModalOpen(false);
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Failed to create scheduled report.');
    } finally {
      setSchedSaving(false);
    }
  };

  const toggleScheduleStatus = async (sched: ScheduledReportRecord) => {
    if (!companyId) return;
    const nextStatus = sched.status === 'active' ? 'paused' : 'active';
    try {
      const updated = await updateScheduledReport(companyId, sched.id, { status: nextStatus });
      setSchedList((prev) => prev.map((s) => (s.id === sched.id ? updated : s)));
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Failed to update schedule status.');
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!companyId) return;
    try {
      await deleteScheduledReport(companyId, id);
      setSchedList((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Failed to delete schedule.');
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div>
        <p className="text-xs font-medium text-muted uppercase tracking-wide">{reportsCopy.eyebrow}</p>
        <h1 className="text-xl font-bold text-primary">Reports & Analytics Hub</h1>
        <p className="text-sm text-secondary mt-0.5">
          Automated scheduled deliveries, and bulk CSV/Excel data import & export.
        </p>
      </div>

      <ReportsHubNav />

      {/* SCHEDULED SUBSCRIPTIONS */}
      {activeTab === 'scheduled' && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>Automated Scheduled Deliveries</CardTitle>
              <p className="text-xs text-secondary mt-0.5">
                Recurring executive digests delivered via email on schedule.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => openScheduleModal(catalog[0]!)} disabled={!catalog.length}>
              <Plus className="h-3.5 w-3.5" /> New Schedule
            </Button>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Report Name
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Frequency
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Recipient List
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Next Scheduled Run
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Format
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status
                    </th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Active
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {schedLoading && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-xs text-muted">
                        Loading scheduled reports...
                      </td>
                    </tr>
                  )}
                  {!schedLoading && schedList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-xs text-muted">
                        No scheduled report deliveries configured yet. Click "New Schedule" to add one.
                      </td>
                    </tr>
                  )}
                  {!schedLoading && schedList.map((sched) => (
                    <tr key={sched.id} className="hover:bg-[rgb(var(--bg-hover))] transition-colors">
                      <td className="px-5 py-3.5 font-semibold text-primary">
                        {sched.reportName}
                        <div className="text-xs text-muted font-normal">
                          {reportsCopy.categories[sched.category] ?? sched.category}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-xs text-primary font-medium">
                        <Badge tone="accent" className="capitalize">{sched.frequency}</Badge>
                      </td>

                      <td className="px-5 py-3.5 text-xs text-secondary">
                        <div className="flex flex-wrap gap-1">
                          {sched.recipients.map((r) => (
                            <span key={r} className="px-1.5 py-0.5 rounded bg-[rgb(var(--bg-muted))] text-[11px]">
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-xs font-mono text-secondary">
                        {new Date(sched.nextRunAt).toLocaleString()}
                      </td>

                      <td className="px-5 py-3.5 text-xs font-semibold text-primary uppercase">
                        {sched.format}
                      </td>

                      <td className="px-5 py-3.5">
                        <Badge tone={sched.status === 'active' ? 'success' : 'neutral'} dot className="capitalize">
                          {sched.status}
                        </Badge>
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Toggle
                            checked={sched.status === 'active'}
                            onChange={() => void toggleScheduleStatus(sched)}
                            size="sm"
                          />
                          <button
                            type="button"
                            onClick={() => void handleDeleteSchedule(sched.id)}
                            className="p-1 text-muted hover:text-error-600 transition-colors"
                            aria-label={`Delete ${sched.reportName} schedule`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* TAB 3: DATA IMPORT WIZARD (4-STEP STEPPER) */}
      {activeTab === 'import' && (
        <div className="space-y-6 max-w-3xl mx-auto">
          {/* Stepper Steps */}
          <Card>
            <CardBody className="p-4">
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { step: 1, title: '1. Upload File', desc: 'CSV or Excel' },
                  { step: 2, title: '2. Map Columns', desc: 'Field matching' },
                  { step: 3, title: '3. Validate', desc: 'Syntax & errors' },
                  { step: 4, title: '4. Confirm', desc: 'Execute batch' },
                ].map((s) => (
                  <div
                    key={s.step}
                    onClick={() => setImportStep(s.step)}
                    className={`cursor-pointer p-2 rounded-xl flex flex-col items-center transition-all ${
                      importStep === s.step
                        ? 'bg-accent-50 dark:bg-accent-950/40 border border-accent-500/40 text-accent-700 dark:text-accent-300 font-bold'
                        : importStep > s.step
                        ? 'text-success-600 dark:text-success-400'
                        : 'text-muted'
                    }`}
                  >
                    <div
                      className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold mb-1 ${
                        importStep === s.step
                          ? 'bg-accent-600 text-white'
                          : importStep > s.step
                          ? 'bg-success-600 text-white'
                          : 'bg-[rgb(var(--bg-muted))] text-muted'
                      }`}
                    >
                      {importStep > s.step ? <Check className="h-4 w-4" /> : s.step}
                    </div>
                    <span className="text-xs line-clamp-1">{s.title}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          {/* Stepper Body Cards */}
          <Card>
            <CardBody className="p-6">
              {/* STEP 1: Upload */}
              {importStep === 1 && (
                <div className="space-y-4">
                  <div className="text-center mb-6">
                    <h3 className="text-base font-bold text-primary">Select Target Entity & Upload Spreadsheet</h3>
                    <p className="text-xs text-secondary mt-1">Upload a CSV or JSON file containing bulk records.</p>
                  </div>

                  {importError && (
                    <div className="rounded-lg border border-error-300 bg-error-50 dark:bg-error-950/30 px-3 py-2 text-xs text-error-700 dark:text-error-300">
                      {importError}
                    </div>
                  )}

                  <div>
                    <Label>Target Data Entity</Label>
                    <Select
                      value={importEntity}
                      onChange={(e) => {
                        setImportEntity(e.target.value as DataImportEntity);
                        setImportPreview(null);
                        setImportResult(null);
                      }}
                    >
                      <option value="employees">Employee Master Records</option>
                      <option value="attendance">Time & Attendance Clock Logs</option>
                    </Select>
                  </div>

                  <label className="block border-2 border-dashed border-base rounded-2xl p-8 text-center space-y-3 hover:border-accent-500/50 transition-colors cursor-pointer">
                    <input
                      type="file"
                      accept=".csv,.json,text/csv,application/json"
                      className="sr-only"
                      onChange={(e) => void handleFileChange(e)}
                    />
                    <Upload className="h-10 w-10 text-accent-500 mx-auto" />
                    <div>
                      <div className="text-sm font-semibold text-primary">Click to select a CSV or JSON file</div>
                      <div className="text-xs text-muted mt-0.5">
                        {importEntity === 'employees'
                          ? 'Expected columns: firstName, lastName, email, employeeNumber (optional), hireDate (optional)'
                          : 'Expected columns: employeeNumber, date (YYYY-MM-DD), clockIn (optional), clockOut (optional)'}
                      </div>
                    </div>
                    {uploadedFileName && (
                      <div className="text-xs font-mono text-accent-600 bg-accent-50 dark:bg-accent-950/40 px-3 py-1.5 rounded-lg inline-block border border-accent-500/30">
                        Loaded: {uploadedFileName} ({parsedRows.length} rows detected)
                      </div>
                    )}
                  </label>
                </div>
              )}

              {/* STEP 2: Map Columns */}
              {importStep === 2 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-primary">Step 2: Detected File Columns</h3>
                      <p className="text-xs text-secondary">
                        Review detected headers and sample values from {uploadedFileName}.
                      </p>
                    </div>
                    <Badge tone="success">{Object.keys(parsedRows[0] ?? {}).length} Columns</Badge>
                  </div>

                  <div className="surface border border-base rounded-xl divide-y divide-[rgb(var(--border-base))] text-xs">
                    {Object.keys(parsedRows[0] ?? {}).map((col) => (
                      <div key={col} className="p-3 grid grid-cols-3 items-center gap-2">
                        <span className="font-mono text-primary font-semibold">{col}</span>
                        <span className="text-secondary flex items-center gap-1">
                          <ArrowRight className="h-3 w-3 text-muted" /> {importEntity}
                        </span>
                        <span className="text-muted text-right font-mono text-[11px] truncate">
                          Sample: {String(parsedRows[0]?.[col] ?? '—')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 3: Validate */}
              {importStep === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-primary">Step 3: Server Validation Preview</h3>
                      <p className="text-xs text-secondary">
                        Checked {importPreview?.totalRows ?? parsedRows.length} parsed rows against live database rules.
                      </p>
                    </div>
                    {importPreview && (
                      <Badge tone={importPreview.errorCount > 0 ? 'warning' : 'success'}>
                        {importPreview.validCount} Valid · {importPreview.warningCount} Warnings · {importPreview.errorCount} Errors
                      </Badge>
                    )}
                  </div>

                  <div className="surface border border-base rounded-xl overflow-hidden text-xs max-h-80 overflow-y-auto">
                    <table className="w-full">
                      <thead className="bg-[rgb(var(--bg-muted))] border-b border-base">
                        <tr>
                          <th className="text-left px-4 py-2 font-semibold text-secondary">Row #</th>
                          <th className="text-left px-4 py-2 font-semibold text-secondary">Record</th>
                          <th className="text-left px-4 py-2 font-semibold text-secondary">Status</th>
                          <th className="text-left px-4 py-2 font-semibold text-secondary">Validation Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[rgb(var(--border-base))]">
                        {(importPreview?.rows ?? []).map((row) => (
                          <tr key={row.rowNumber}>
                            <td className="px-4 py-2.5 font-mono text-primary">Row #{row.rowNumber}</td>
                            <td className="px-4 py-2.5 font-medium">{row.label}</td>
                            <td className="px-4 py-2.5">
                              <Badge
                                tone={
                                  row.status === 'valid'
                                    ? 'success'
                                    : row.status === 'warning'
                                    ? 'warning'
                                    : 'error'
                                }
                                className="capitalize"
                              >
                                {row.status}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 text-muted">{row.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* STEP 4: Confirm */}
              {importStep === 4 && (
                <div className="space-y-6 text-center py-4 max-w-md mx-auto">
                  <div className="h-14 w-14 rounded-2xl bg-success-50 dark:bg-success-950/40 text-success-600 dark:text-success-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-primary">
                      {importResult ? 'Import Complete' : 'Ready to Execute Import'}
                    </h3>
                    <p className="text-xs text-secondary mt-1">
                      {importResult
                        ? `Imported ${importResult.importedCount} record(s), skipped ${importResult.skippedCount}. Audit log recorded.`
                        : `${importPreview?.validCount ?? parsedRows.length} valid record(s) ready to import into ${importEntity}.`}
                    </p>
                  </div>

                  {importError && (
                    <div className="rounded-lg border border-error-300 bg-error-50 dark:bg-error-950/30 px-3 py-2 text-xs text-error-700 dark:text-error-300">
                      {importError}
                    </div>
                  )}

                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={importBusy || Boolean(importResult)}
                    onClick={() => void handleExecuteImport()}
                  >
                    {importResult
                      ? `✓ Completed (${importResult.importedCount} Imported)`
                      : importBusy
                      ? 'Importing...'
                      : 'Confirm & Start Import'}
                  </Button>
                </div>
              )}

              {/* Stepper Buttons */}
              <div className="flex items-center justify-between pt-6 mt-6 border-t border-base">
                <Button
                  variant="secondary"
                  disabled={importStep === 1 || importBusy}
                  onClick={() => setImportStep((s) => Math.max(1, s - 1))}
                >
                  <ArrowLeft className="h-4 w-4" /> Previous
                </Button>

                {importStep < 4 && (
                  <Button
                    variant="primary"
                    disabled={parsedRows.length === 0 || importBusy}
                    onClick={() => void handleAdvanceImport()}
                  >
                    {importBusy ? 'Validating...' : 'Next Step'} <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* TAB 4: EXPORT TEMPLATES */}
      {activeTab === 'export' && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div>
              <CardTitle>Data Export Templates</CardTitle>
              <p className="text-xs text-secondary mt-0.5">
                Download structured dataset snapshots in CSV, Excel, or JSON formats.
              </p>
            </div>
            <Badge tone="accent">Encrypted Data Export</Badge>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Entity / Dataset
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Scope Description
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Total Records
                    </th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Export Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {exportLoading && (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-xs text-muted">
                        Loading live export templates...
                      </td>
                    </tr>
                  )}
                  {exportError && !exportLoading && (
                    <tr>
                      <td colSpan={4} className="px-5 py-6 text-center text-xs text-error-600">
                        {exportError}
                      </td>
                    </tr>
                  )}
                  {!exportLoading && exportTemplates.map((tpl) => (
                    <tr key={tpl.id} className="hover:bg-[rgb(var(--bg-hover))] transition-colors">
                      <td className="px-5 py-3.5 font-semibold text-primary">
                        {tpl.entity}
                      </td>

                      <td className="px-5 py-3.5 text-xs text-secondary max-w-md">
                        {tpl.description}
                      </td>

                      <td className="px-5 py-3.5 text-xs font-bold text-primary">
                        {tpl.recordCount.toLocaleString()} rows
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={exportingKey === `${tpl.id}:csv`}
                            onClick={() => void handleDownloadExport(tpl, 'csv')}
                          >
                            <Download className="h-3.5 w-3.5" /> CSV
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={exportingKey === `${tpl.id}:xlsx`}
                            onClick={() => void handleDownloadExport(tpl, 'xlsx')}
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Schedule Modal */}
      <Modal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Schedule Automated Report"
        description="Configure recurring email delivery from your report catalog."
        footer={
          <>
            <Button variant="secondary" onClick={() => setScheduleModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleSaveSchedule()} disabled={schedSaving}>
              {schedSaving ? 'Saving...' : 'Save Subscription'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {schedError && (
            <div className="rounded-lg border border-error-300 bg-error-50 dark:bg-error-950/30 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {schedError}
            </div>
          )}

          <div>
            <Label>Report</Label>
            <Select
              value={selectedReportId}
              onChange={(e) => setSelectedReportId(e.target.value)}
            >
              {catalog.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({reportsCopy.categories[r.category]})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Delivery Frequency</Label>
              <Select
                value={schedFrequency}
                onChange={(e) => setSchedFrequency(e.target.value as ScheduledReportFrequency)}
              >
                <option value="daily">Daily (08:00 UTC)</option>
                <option value="weekly">Weekly (Monday 08:00 UTC)</option>
                <option value="monthly">Monthly (1st of month)</option>
                <option value="quarterly">Quarterly</option>
              </Select>
            </div>
            <div>
              <Label>Export Format</Label>
              <Select
                value={schedFormat}
                onChange={(e) => setSchedFormat(e.target.value as ReportExportFormat)}
              >
                <option value="csv">CSV</option>
                <option value="xlsx">Excel (.xlsx)</option>
              </Select>
            </div>
          </div>

          <div>
            <Label>Recipient Email Addresses (Comma Separated)</Label>
            <Input
              value={schedRecipients}
              onChange={(e) => setSchedRecipients(e.target.value)}
              placeholder="e.g. finance@company.com, hr@company.com"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

