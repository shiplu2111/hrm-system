import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import type {
  CompanyEmployeeTaxProfileRow,
  CompanyTaxProfilesOverviewResponse,
} from '@hrm/shared-types';
import { usePermissions } from '@hrm/portal-ui';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input, Label, Select } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Avatar } from '@/components/ui/Toggle';
import { useCompany } from '@/context/CompanyContext';
import { formatDateOnly } from '@/lib/currency-display';
import { saveBlob } from '@/lib/download';
import {
  downloadCompanyTaxProfilesCsv,
  getCompanyTaxProfilesOverview,
  updateCompanyEmployeeTaxDeclaration,
} from '@/lib/payroll-api';
import { ApiError } from '@/lib/tenant-api-client';

const TIER_COLORS = [
  'bg-success-500',
  'bg-accent-500',
  'bg-warning-500',
  'bg-purple-500',
  'bg-error-500',
] as const;

function formatMoney(amount: string | number, currency: string): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toLocaleString()}`;
  }
}

export function TaxProfilesPage() {
  const { companyId, company, loading: companyLoading } = useCompany();
  const { can } = usePermissions();
  const canEdit = can('payroll', 'edit');

  const [overview, setOverview] = useState<CompanyTaxProfilesOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Edit declaration modal
  const [selectedProfile, setSelectedProfile] = useState<CompanyEmployeeTaxProfileRow | null>(null);
  const [taxIdInput, setTaxIdInput] = useState('');
  const [taxRegime, setTaxRegime] = useState('');
  const [deductions80C, setDeductions80C] = useState('0');
  const [housingExemption, setHousingExemption] = useState('0');
  const [medicalExemption, setMedicalExemption] = useState('0');
  const [otherExemptions, setOtherExemptions] = useState('0');
  const [verificationStatus, setVerificationStatus] = useState<'verified' | 'pending'>('verified');
  const [modalError, setModalError] = useState<string | null>(null);

  // Statement / Certificate viewer modal
  const [statementRow, setStatementRow] = useState<CompanyEmployeeTaxProfileRow | null>(null);

  const loadData = useCallback(async () => {
    if (!companyId) {
      setOverview(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await getCompanyTaxProfilesOverview(companyId);
      setOverview(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to load tax profiles',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openEditModal = (row: CompanyEmployeeTaxProfileRow) => {
    setSelectedProfile(row);
    setTaxIdInput('');
    setTaxRegime(row.taxRegime);
    setDeductions80C(row.exemptionsBreakdown.deductions80COrRetirement);
    setHousingExemption(row.exemptionsBreakdown.housingExemption);
    setMedicalExemption(row.exemptionsBreakdown.medicalExemption);
    setOtherExemptions(row.exemptionsBreakdown.otherExemptions);
    setVerificationStatus(row.verificationStatus === 'pending' ? 'pending' : 'verified');
    setModalError(null);
  };

  const handleSaveDeclaration = async () => {
    if (!companyId || !selectedProfile) return;
    setSaving(true);
    setModalError(null);
    try {
      await updateCompanyEmployeeTaxDeclaration(companyId, selectedProfile.employeeId, {
        ...(taxIdInput.trim() ? { taxIdNumber: taxIdInput.trim() } : {}),
        taxRegime: taxRegime || undefined,
        deductions80COrRetirement: Math.max(0, Number(deductions80C) || 0),
        housingExemption: Math.max(0, Number(housingExemption) || 0),
        medicalExemption: Math.max(0, Number(medicalExemption) || 0),
        otherExemptions: Math.max(0, Number(otherExemptions) || 0),
        verificationStatus,
      });
      setSelectedProfile(null);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to save tax declaration');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    if (!companyId) return;
    setExporting(true);
    setError(null);
    try {
      const file = await downloadCompanyTaxProfilesCsv(companyId);
      saveBlob(file.blob, file.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export tax profiles CSV');
    } finally {
      setExporting(false);
    }
  };

  const filteredProfiles = useMemo(() => {
    const list = overview?.employees ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.employeeName.toLowerCase().includes(q) ||
        p.employeeNumber.toLowerCase().includes(q) ||
        p.maskedTaxId.toLowerCase().includes(q) ||
        (p.departmentName?.toLowerCase().includes(q) ?? false),
    );
  }, [overview, search]);

  const previewExemptTotal =
    (Number(deductions80C) || 0) +
    (Number(housingExemption) || 0) +
    (Number(medicalExemption) || 0) +
    (Number(otherExemptions) || 0);

  if (companyLoading || (loading && !overview && !error)) {
    return (
      <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  const statutory = overview?.statutory;
  const currency = overview?.currency ?? 'USD';

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary">Tax Profiles &amp; Statutory TDS Management</h1>
          <p className="text-sm text-secondary mt-0.5">
            Country statutory tax slabs and encrypted employee declarations for{' '}
            <span className="font-medium text-primary">{company?.name ?? 'your organization'}</span>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button
            variant="secondary"
            onClick={() => void handleExportCsv()}
            disabled={!companyId || exporting || (overview?.employees.length ?? 0) === 0}
          >
            <Download className="h-4 w-4" /> {exporting ? 'Exporting...' : 'Export Masked CSV'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-error-500/30 bg-error-50 dark:bg-error-950/30 px-4 py-3 text-sm text-error-700 dark:text-error-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      )}

      {/* Resolved Country Statutory Tax Brackets */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-accent-500" />
              Active Statutory Tax Brackets{' '}
              {statutory?.taxYear ? `(${statutory.countryName} · ${statutory.taxYear})` : ''}
            </span>
            {statutory && (
              <div className="flex items-center gap-2">
                <Badge tone="accent">{statutory.countryIsoCode}</Badge>
                {statutory.effectiveFrom && (
                  <Badge tone="neutral">Effective {formatDateOnly(statutory.effectiveFrom)}</Badge>
                )}
              </div>
            )}
          </CardTitle>
          {statutory?.sourceLabel && (
            <p className="text-xs text-secondary mt-1">{statutory.sourceLabel}</p>
          )}
        </CardHeader>
        <CardBody>
          {!statutory || statutory.brackets.length === 0 ? (
            <EmptyState
              icon={Shield}
              compact
              title="No published statutory tax slabs found"
              description={`Configure tax brackets for ${statutory?.countryName ?? 'this country'} in Platform Country Compliance to enable automatic progressive tax withholding.`}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {statutory.brackets.map((tier, idx) => {
                const colorClass = TIER_COLORS[idx % TIER_COLORS.length];
                return (
                  <div key={`${tier.from}-${idx}`} className="surface border border-base rounded-xl p-3">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-muted">Tier {idx + 1}</span>
                      <span className="font-bold text-primary">{tier.ratePercent}%</span>
                    </div>
                    <div className="text-xs font-semibold text-primary">
                      {formatMoney(tier.from, statutory.currency)} –{' '}
                      {tier.to === null ? 'Above' : formatMoney(tier.to, statutory.currency)}
                    </div>
                    <div className={`h-1.5 w-full rounded-full ${colorClass} mt-2`} />
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Employee Tax Profiles Table */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle>Employee Tax Profiles &amp; Withholding</CardTitle>
            <p className="text-xs text-secondary mt-0.5">
              Sensitive tax identifiers are AES-encrypted at rest and masked on display.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, emp #, masked ID..."
              className="pl-8 text-xs h-8"
            />
          </div>
        </CardHeader>
        <CardBody className="p-0">
          {filteredProfiles.length === 0 ? (
            <div className="py-10 px-6">
              <EmptyState
                icon={Users}
                title={
                  search.trim()
                    ? 'No matching employee tax profiles'
                    : 'No active employees in this company'
                }
                description={
                  search.trim()
                    ? 'Try clearing or adjusting your search query.'
                    : 'Add employees and salary structures to manage tax declarations and withholding.'
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Employee
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Tax Regime
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Projected Gross
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Exemptions
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Taxable Income
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Monthly Tax
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status
                    </th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {filteredProfiles.map((p) => (
                    <tr key={p.employeeId} className="hover:bg-[rgb(var(--bg-hover))] transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar name={p.employeeName} size="sm" />
                          <div>
                            <div className="font-semibold text-primary text-sm">{p.employeeName}</div>
                            <div className="text-xs text-muted font-mono">
                              {p.employeeNumber}
                              {p.maskedTaxId ? ` · Tax ID: ${p.maskedTaxId}` : ' · Tax ID not set'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-xs text-primary font-medium">
                        <Badge tone="accent">{p.taxRegime}</Badge>
                      </td>

                      <td className="px-5 py-3.5 text-xs font-semibold text-primary">
                        {formatMoney(p.projectedAnnualGross, p.currency)}
                      </td>

                      <td className="px-5 py-3.5 text-xs text-success-600 font-medium">
                        -{formatMoney(p.totalExemptions, p.currency)}
                      </td>

                      <td className="px-5 py-3.5 text-xs font-bold text-primary">
                        {formatMoney(p.taxableIncome, p.currency)}
                      </td>

                      <td className="px-5 py-3.5 text-xs font-bold text-error-600">
                        {formatMoney(p.monthlyWithholding, p.currency)} / mo
                      </td>

                      <td className="px-5 py-3.5">
                        <Badge
                          tone={
                            p.verificationStatus === 'verified'
                              ? 'success'
                              : p.verificationStatus === 'pending'
                                ? 'warning'
                                : 'neutral'
                          }
                          dot
                        >
                          {p.verificationStatus === 'verified'
                            ? 'Verified'
                            : p.verificationStatus === 'pending'
                              ? 'Pending Review'
                              : 'Not Configured'}
                        </Badge>
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {canEdit && (
                            <Button variant="secondary" size="sm" onClick={() => openEditModal(p)}>
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setStatementRow(p)}
                          >
                            <FileText className="h-3.5 w-3.5" /> Statement
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Edit Tax Declaration Modal */}
      <Modal
        open={Boolean(selectedProfile)}
        onClose={() => !saving && setSelectedProfile(null)}
        title={
          selectedProfile ? `Tax Declaration: ${selectedProfile.employeeName}` : 'Edit Declaration'
        }
        description="Update tax identifier (encrypted at rest), statutory regime, and annual exemption declarations."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelectedProfile(null)} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleSaveDeclaration()}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save & Recalculate'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {modalError && (
            <div className="rounded-lg border border-error-500/30 bg-error-50 dark:bg-error-950/40 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {modalError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>
                Tax ID / TIN / TFN{' '}
                {selectedProfile?.maskedTaxId ? `(Current: ${selectedProfile.maskedTaxId})` : ''}
              </Label>
              <Input
                value={taxIdInput}
                onChange={(e) => setTaxIdInput(e.target.value)}
                placeholder="Leave blank to keep existing"
                autoComplete="off"
              />
            </div>

            <div>
              <Label>Tax Regime / Filing Status</Label>
              <Select value={taxRegime} onChange={(e) => setTaxRegime(e.target.value)}>
                {(statutory?.regimes ?? []).map((r) => (
                  <option key={r.key} value={r.label}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <Label>Retirement / 80C ({currency})</Label>
              <Input
                type="number"
                min={0}
                value={deductions80C}
                onChange={(e) => setDeductions80C(e.target.value)}
              />
            </div>
            <div>
              <Label>Housing / HRA ({currency})</Label>
              <Input
                type="number"
                min={0}
                value={housingExemption}
                onChange={(e) => setHousingExemption(e.target.value)}
              />
            </div>
            <div>
              <Label>Medical ({currency})</Label>
              <Input
                type="number"
                min={0}
                value={medicalExemption}
                onChange={(e) => setMedicalExemption(e.target.value)}
              />
            </div>
            <div>
              <Label>Other ({currency})</Label>
              <Input
                type="number"
                min={0}
                value={otherExemptions}
                onChange={(e) => setOtherExemptions(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label>Verification Status</Label>
            <Select
              value={verificationStatus}
              onChange={(e) => setVerificationStatus(e.target.value as 'verified' | 'pending')}
            >
              <option value="verified">Verified</option>
              <option value="pending">Pending Review</option>
            </Select>
          </div>

          <div className="surface border border-base rounded-xl p-3 bg-accent-50/20 dark:bg-accent-950/20 text-xs space-y-1">
            <div className="font-semibold text-primary">Declaration Exemption Total</div>
            <div className="flex items-center justify-between text-secondary">
              <span>Projected Annual Gross:</span>
              <strong className="text-primary">
                {selectedProfile
                  ? formatMoney(selectedProfile.projectedAnnualGross, selectedProfile.currency)
                  : '—'}
              </strong>
            </div>
            <div className="flex items-center justify-between text-secondary">
              <span>Total Declared Exemptions:</span>
              <strong className="text-success-600">
                {formatMoney(previewExemptTotal, currency)}
              </strong>
            </div>
          </div>
        </div>
      </Modal>

      {/* Employee Tax Withholding Statement Modal */}
      <Modal
        open={Boolean(statementRow)}
        onClose={() => setStatementRow(null)}
        title="Annual Tax Withholding Statement"
        description={
          statementRow
            ? `${statementRow.employeeName} (${statementRow.employeeNumber}) · ${statutory?.countryName ?? ''}`
            : ''
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatementRow(null)}>
              Close
            </Button>
            <Button variant="primary" onClick={() => window.print()}>
              Print Statement
            </Button>
          </>
        }
      >
        {statementRow && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 surface border border-base rounded-xl p-3">
              <div>
                <span className="text-muted block">Employee</span>
                <span className="font-semibold text-primary">{statementRow.employeeName}</span>
              </div>
              <div>
                <span className="text-muted block">Masked Tax ID</span>
                <span className="font-mono font-semibold text-primary">
                  {statementRow.maskedTaxId || 'Not Provided'}
                </span>
              </div>
              <div>
                <span className="text-muted block">Jurisdiction / Year</span>
                <span className="font-semibold text-primary">
                  {statutory?.countryName} ({statutory?.taxYear ?? 'Active'})
                </span>
              </div>
              <div>
                <span className="text-muted block">Tax Regime</span>
                <span className="font-semibold text-primary">{statementRow.taxRegime}</span>
              </div>
            </div>

            <div className="surface border border-base rounded-xl p-3 space-y-2">
              <div className="flex justify-between">
                <span className="text-secondary">Projected Annual Gross</span>
                <span className="font-semibold text-primary">
                  {formatMoney(statementRow.projectedAnnualGross, statementRow.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">Less Total Exemptions</span>
                <span className="font-semibold text-success-600">
                  -{formatMoney(statementRow.totalExemptions, statementRow.currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-base pt-2">
                <span className="font-semibold text-primary">Projected Taxable Income</span>
                <span className="font-bold text-primary">
                  {formatMoney(statementRow.taxableIncome, statementRow.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-secondary">Estimated Annual Tax Liability</span>
                <span className="font-bold text-error-600">
                  {formatMoney(statementRow.annualTaxLiability, statementRow.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-secondary">Estimated Monthly TDS</span>
                <span className="font-bold text-error-600">
                  {formatMoney(statementRow.monthlyWithholding, statementRow.currency)} / mo
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
