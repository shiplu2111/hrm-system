import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import type {
  PaymentBatchItemRecord,
  PaymentBatchItemStatus,
  PaymentBatchRecord,
  PaymentBatchStatus,
  PayrollPeriodRecord,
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
  createPaymentBatch,
  downloadPaymentBatchCsv,
  downloadPaymentBatchRail,
  listPaymentBatches,
  markPaymentBatchFailed,
  markPaymentBatchPaid,
  reconcilePaymentBatch,
  submitPaymentBatch,
  type BankTransferRail,
} from '@/lib/payroll-api';
import { listPayrollPeriods } from '@/lib/payroll-runs-api';
import { ApiError } from '@/lib/tenant-api-client';

const BATCH_STATUS_META: Record<
  PaymentBatchStatus,
  { label: string; tone: 'neutral' | 'warning' | 'success' | 'error' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  pending: { label: 'Pending', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'error' },
};

const ITEM_STATUS_META: Record<
  PaymentBatchItemStatus,
  { label: string; tone: 'warning' | 'success' | 'error' }
> = {
  pending: { label: 'Pending', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'error' },
};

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

function formatPeriodLabel(period: PayrollPeriodRecord): string {
  if (period.name) return period.name;
  return `${formatDateOnly(period.startDate)} – ${formatDateOnly(period.endDate)}`;
}

type FlatBatchItem = PaymentBatchItemRecord & {
  batchId: string;
  batchReference: string;
  currency: string;
};

export function PaymentBatchPage() {
  const { companyId, company, loading: companyLoading } = useCompany();
  const { can } = usePermissions();
  const canCreate = can('payroll', 'create');
  const canEdit = can('payroll', 'edit');
  const canFinalize = can('payroll', 'finalize');

  const [batches, setBatches] = useState<PaymentBatchRecord[]>([]);
  const [periods, setPeriods] = useState<PayrollPeriodRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedBatchId, setSelectedBatchId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentBatchItemStatus>('all');

  // Create batch modal
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedPeriodId, setSelectedPeriodId] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Mark paid / failed modals
  const [payingBatch, setPayingBatch] = useState<PaymentBatchRecord | null>(null);
  const [txReferenceInput, setTxReferenceInput] = useState('');
  const [failingBatch, setFailingBatch] = useState<PaymentBatchRecord | null>(null);
  const [failureReasonInput, setFailureReasonInput] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!companyId) {
      setBatches([]);
      setPeriods([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [batchList, periodList] = await Promise.all([
        listPaymentBatches(companyId),
        listPayrollPeriods(companyId),
      ]);
      setBatches(batchList);
      setPeriods(periodList);
      if (periodList.length > 0 && !selectedPeriodId) {
        setSelectedPeriodId(periodList[0].id);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to load payment batches',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId, selectedPeriodId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const defaultCurrency = batches[0]?.currency ?? 'USD';

  const allItems: FlatBatchItem[] = useMemo(() => {
    const out: FlatBatchItem[] = [];
    for (const batch of batches) {
      if (selectedBatchId !== 'ALL' && batch.id !== selectedBatchId) continue;
      for (const item of batch.items ?? []) {
        out.push({
          ...item,
          batchId: batch.id,
          batchReference: batch.referenceNumber,
          currency: batch.currency ?? defaultCurrency,
        });
      }
    }
    return out;
  }, [batches, selectedBatchId, defaultCurrency]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (item.employeeName?.toLowerCase().includes(q) ?? false) ||
        (item.employeeNumber?.toLowerCase().includes(q) ?? false) ||
        (item.maskedBankAccount?.toLowerCase().includes(q) ?? false) ||
        item.batchReference.toLowerCase().includes(q) ||
        (item.transactionReference?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allItems, search, statusFilter]);

  const kpis = useMemo(() => {
    const totalAmount = batches.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
    let paid = 0;
    let pending = 0;
    let failed = 0;
    for (const b of batches) {
      for (const item of b.items ?? []) {
        if (item.status === 'paid') paid += 1;
        else if (item.status === 'pending') pending += 1;
        else if (item.status === 'failed') failed += 1;
      }
    }
    return { totalAmount, paid, pending, failed };
  }, [batches]);

  const handleCreateBatch = async () => {
    if (!companyId || !selectedPeriodId) {
      setCreateError('Select a payroll period first.');
      return;
    }
    setBusyId('create');
    setCreateError(null);
    try {
      const created = await createPaymentBatch(companyId, { payrollPeriodId: selectedPeriodId });
      setCreateOpen(false);
      setSelectedBatchId(created.id);
      setNotice(`Created draft payment batch ${created.referenceNumber}.`);
      await loadData();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create payment batch');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitBatch = async (batch: PaymentBatchRecord) => {
    if (!companyId) return;
    setBusyId(batch.id);
    setError(null);
    setNotice(null);
    try {
      await submitPaymentBatch(companyId, batch.id);
      setNotice(`Batch ${batch.referenceNumber} submitted for disbursement.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit batch');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async () => {
    if (!companyId || !payingBatch) return;
    setBusyId(payingBatch.id);
    setActionError(null);
    try {
      await markPaymentBatchPaid(companyId, payingBatch.id, txReferenceInput);
      setNotice(`Batch ${payingBatch.referenceNumber} marked as Paid.`);
      setPayingBatch(null);
      setTxReferenceInput('');
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mark batch paid');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkFailed = async () => {
    if (!companyId || !failingBatch || !failureReasonInput.trim()) {
      setActionError('Failure reason is required.');
      return;
    }
    setBusyId(failingBatch.id);
    setActionError(null);
    try {
      await markPaymentBatchFailed(companyId, failingBatch.id, failureReasonInput);
      setNotice(`Batch ${failingBatch.referenceNumber} marked as Failed.`);
      setFailingBatch(null);
      setFailureReasonInput('');
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update batch status');
    } finally {
      setBusyId(null);
    }
  };

  const [exportingRail, setExportingRail] = useState<BankTransferRail>('beftn');
  const [reconcilingBatch, setReconcilingBatch] = useState<PaymentBatchRecord | null>(null);
  const [reconcileOutcome, setReconcileOutcome] = useState<'paid' | 'failed'>('paid');
  const [reconcileRef, setReconcileRef] = useState('');
  const [reconcileReason, setReconcileReason] = useState('');

  const handleExportCsv = async (batch: PaymentBatchRecord) => {
    if (!companyId) return;
    setBusyId(`export-${batch.id}`);
    setError(null);
    try {
      const file = await downloadPaymentBatchCsv(companyId, batch.id, batch.referenceNumber);
      saveBlob(file.blob, file.filename);
      setNotice(`Exported CSV for ${batch.referenceNumber} (masked bank accounts + SHA-256 audited).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export payment batch CSV');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportRail = async (batch: PaymentBatchRecord, rail: BankTransferRail) => {
    if (!companyId) return;
    setBusyId(`rail-${batch.id}`);
    setError(null);
    try {
      const file = await downloadPaymentBatchRail(companyId, batch.id, rail, batch.referenceNumber);
      saveBlob(file.blob, file.filename);
      setNotice(`Exported ${rail.toUpperCase()} bank file (${file.filename}) with SHA-256 checksum.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${rail.toUpperCase()} file`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReconcile = async () => {
    if (!companyId || !reconcilingBatch) return;
    setBusyId(reconcilingBatch.id);
    setActionError(null);
    try {
      await reconcilePaymentBatch(companyId, reconcilingBatch.id, {
        batchStatus: reconcileOutcome,
        transactionReference: reconcileRef.trim() || undefined,
        failureReason: reconcileOutcome === 'failed' ? reconcileReason.trim() || undefined : undefined,
      });
      setReconcilingBatch(null);
      setNotice(
        `Reconciled ${reconcilingBatch.referenceNumber} as ${reconcileOutcome.toUpperCase()}.`,
      );
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reconcile payment batch');
    } finally {
      setBusyId(null);
    }
  };

  if (companyLoading || (loading && batches.length === 0 && !error)) {
    return (
      <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
        <Skeleton className="h-10 w-80" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary">Payment Batches &amp; Bank Disbursals</h1>
          <p className="text-sm text-secondary mt-0.5">
            Create disbursement batches from finalized payroll runs for{' '}
            <span className="font-medium text-primary">{company?.name ?? 'your organization'}</span>{' '}
            and export audited transfer files.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          {canCreate && (
            <Button
              variant="primary"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              disabled={!companyId || periods.length === 0}
            >
              <Plus className="h-4 w-4" /> Create Payment Batch
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-success-500/30 bg-success-50 dark:bg-success-950/30 px-4 py-3 text-sm text-success-700 dark:text-success-300">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-error-500/30 bg-error-50 dark:bg-error-950/30 px-4 py-3 text-sm text-error-700 dark:text-error-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      )}

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-accent-50 dark:bg-accent-950/40 text-accent-600 dark:text-accent-400 flex items-center justify-center shrink-0">
            <Building className="h-5 w-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-primary">
              {formatMoney(kpis.totalAmount, defaultCurrency)}
            </div>
            <div className="text-xs text-secondary">Total Batched Disbursal</div>
          </div>
        </div>

        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-success-50 dark:bg-success-950/40 text-success-600 dark:text-success-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-primary">{kpis.paid}</div>
            <div className="text-xs text-secondary">Paid Payout Items</div>
          </div>
        </div>

        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-warning-50 dark:bg-warning-950/40 text-warning-600 dark:text-warning-400 flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-primary">{kpis.pending}</div>
            <div className="text-xs text-secondary">Pending Disbursement</div>
          </div>
        </div>

        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-error-50 dark:bg-error-950/40 text-error-600 dark:text-error-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-error-600">{kpis.failed}</div>
            <div className="text-xs text-secondary">Failed Disbursements</div>
          </div>
        </div>
      </div>

      {/* Disbursal Batches List */}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Disbursal Batches</CardTitle>
            <p className="text-xs text-secondary mt-0.5">
              Generated directly from finalized unbatched payroll runs ({batches.length} total).
            </p>
          </div>
          {selectedBatchId !== 'ALL' && (
            <Button variant="secondary" size="sm" onClick={() => setSelectedBatchId('ALL')}>
              Show Items From All Batches
            </Button>
          )}
        </CardHeader>
        <CardBody className="p-0">
          {batches.length === 0 ? (
            <div className="py-10 px-6">
              <EmptyState
                icon={Building}
                title="No payment batches created yet"
                description="Once a payroll period has finalized payroll runs, create a payment batch here to submit and export salary disbursements."
                action={
                  canCreate && periods.length > 0
                    ? { label: 'Create Payment Batch', onClick: () => setCreateOpen(true), icon: Plus }
                    : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Batch Reference
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Payroll Period
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Total Amount
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Bank / Tx Ref
                    </th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {batches.map((batch) => {
                    const meta = BATCH_STATUS_META[batch.status];
                    const isSelected = selectedBatchId === batch.id;
                    return (
                      <tr
                        key={batch.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-accent-50/40 dark:bg-accent-950/20' : 'hover:bg-[rgb(var(--bg-hover))]'
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedBatchId((prev) => (prev === batch.id ? 'ALL' : batch.id))
                            }
                            className="font-mono text-xs font-semibold text-accent-600 hover:underline text-left"
                          >
                            {batch.referenceNumber}
                          </button>
                          <div className="text-[11px] text-muted">
                            Created {formatDateOnly(batch.createdAt.slice(0, 10))}
                          </div>
                        </td>

                        <td className="px-5 py-3.5 text-xs text-primary">
                          <div className="font-medium">
                            {batch.periodName ??
                              (batch.periodStartDate
                                ? `${formatDateOnly(batch.periodStartDate)} – ${formatDateOnly(batch.periodEndDate)}`
                                : batch.payrollPeriodId)}
                          </div>
                        </td>

                        <td className="px-5 py-3.5 text-xs font-bold text-primary">
                          {formatMoney(batch.totalAmount, batch.currency ?? defaultCurrency)} (
                          {batch.itemCount} staff)
                        </td>

                        <td className="px-5 py-3.5">
                          <Badge tone={meta.tone} dot>
                            {meta.label}
                          </Badge>
                          {batch.failureReason && (
                            <div className="text-[11px] text-error-600 mt-1">{batch.failureReason}</div>
                          )}
                        </td>

                        <td className="px-5 py-3.5 font-mono text-xs text-secondary">
                          {batch.transactionReference ?? '—'}
                        </td>

                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-2 flex-wrap">
                            {batch.status === 'draft' && canEdit && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => void handleSubmitBatch(batch)}
                                disabled={busyId === batch.id}
                              >
                                <Send className="h-3.5 w-3.5" /> Submit
                              </Button>
                            )}
                            {batch.status === 'pending' && canFinalize && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => {
                                  setActionError(null);
                                  setTxReferenceInput('');
                                  setPayingBatch(batch);
                                }}
                                disabled={busyId === batch.id}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                              </Button>
                            )}
                            {batch.status === 'pending' && canEdit && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setActionError(null);
                                  setFailureReasonInput('');
                                  setFailingBatch(batch);
                                }}
                                disabled={busyId === batch.id}
                              >
                                <XCircle className="h-3.5 w-3.5 text-error-600" /> Mark Failed
                              </Button>
                            )}
                            {batch.status === 'pending' && canFinalize && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setActionError(null);
                                  setReconcileOutcome('paid');
                                  setReconcileRef('');
                                  setReconcileReason('');
                                  setReconcilingBatch(batch);
                                }}
                                disabled={busyId === batch.id}
                              >
                                Reconcile
                              </Button>
                            )}
                            <div className="inline-flex items-center gap-1">
                              <select
                                aria-label={`Bank rail format for ${batch.referenceNumber}`}
                                value={exportingRail}
                                onChange={(e) => setExportingRail(e.target.value as BankTransferRail)}
                                className="h-8 rounded-lg border border-base bg-surface px-2 text-xs text-primary"
                              >
                                <option value="beftn">BEFTN (BD)</option>
                                <option value="nacha">NACHA ACH</option>
                                <option value="sepa">SEPA XML</option>
                                <option value="bacs">UK BACS</option>
                              </select>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void handleExportRail(batch, exportingRail)}
                                disabled={busyId === `rail-${batch.id}`}
                              >
                                <Download className="h-3.5 w-3.5" /> Bank File
                              </Button>
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleExportCsv(batch)}
                              disabled={busyId === `export-${batch.id}`}
                            >
                              <Download className="h-3.5 w-3.5" /> CSV
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Itemized Disbursal Status Table */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle>Itemized Disbursal Status</CardTitle>
            <p className="text-xs text-secondary mt-0.5">
              Individual employee payouts, masked bank accounts, and settlement references.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff, emp #, ref..."
                className="pl-8 text-xs h-8"
              />
            </div>

            <div className="flex items-center gap-1">
              {(['all', 'paid', 'pending', 'failed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors capitalize ${
                    statusFilter === st
                      ? 'bg-accent-600 text-white'
                      : 'surface border border-base text-secondary hover:text-primary'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardBody className="p-0">
          {filteredItems.length === 0 ? (
            <div className="py-10 px-6">
              <EmptyState
                icon={Clock}
                compact
                title="No disbursement items to display"
                description={
                  batches.length === 0
                    ? 'Create a payment batch from finalized payroll runs to populate employee disbursement lines.'
                    : 'No items match the current batch or status filter.'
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
                      Masked Bank Account
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Amount
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Batch / Tx Reference
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status / Note
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {filteredItems.map((item) => {
                    const meta = ITEM_STATUS_META[item.status];
                    return (
                      <tr key={item.id} className="hover:bg-[rgb(var(--bg-hover))] transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar name={item.employeeName ?? 'Employee'} size="sm" />
                            <div>
                              <div className="font-semibold text-primary text-sm">
                                {item.employeeName ?? 'Employee'}
                              </div>
                              <div className="text-xs text-muted font-mono">
                                {item.employeeNumber ?? item.employeeId.slice(0, 8)}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-3.5 font-mono text-xs text-secondary">
                          {item.maskedBankAccount || 'Bank account not set'}
                        </td>

                        <td className="px-5 py-3.5 font-bold text-primary text-sm">
                          {formatMoney(item.amount, item.currency)}
                        </td>

                        <td className="px-5 py-3.5 text-xs">
                          <div className="font-mono text-primary">{item.batchReference}</div>
                          {item.transactionReference && (
                            <div className="font-mono text-muted">{item.transactionReference}</div>
                          )}
                        </td>

                        <td className="px-5 py-3.5">
                          <Badge tone={meta.tone} dot>
                            {meta.label}
                          </Badge>
                          {item.failureReason && (
                            <div className="text-[11px] text-error-600 font-medium mt-1">
                              {item.failureReason}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Create Batch Modal */}
      <Modal
        open={createOpen}
        onClose={() => busyId !== 'create' && setCreateOpen(false)}
        title="Create Payment Batch"
        description="Group unbatched finalized payroll runs from a payroll period into a draft disbursement batch."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              disabled={busyId === 'create'}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleCreateBatch()}
              disabled={busyId === 'create' || !selectedPeriodId}
            >
              {busyId === 'create' ? 'Creating...' : 'Create Draft Batch'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {createError && (
            <div className="rounded-lg border border-error-500/30 bg-error-50 dark:bg-error-950/40 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {createError}
            </div>
          )}

          <div>
            <Label>Payroll Period</Label>
            <Select
              value={selectedPeriodId}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {formatPeriodLabel(p)} ({p.status})
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Modal>

      {/* Mark Paid Modal */}
      <Modal
        open={Boolean(payingBatch)}
        onClose={() => !busyId && setPayingBatch(null)}
        title={`Confirm Settlement: ${payingBatch?.referenceNumber ?? ''}`}
        description="Transition this payment batch from Pending to Paid and record the bank settlement reference."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayingBatch(null)} disabled={Boolean(busyId)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleMarkPaid()} disabled={Boolean(busyId)}>
              {busyId ? 'Saving...' : 'Confirm Mark Paid'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError && (
            <div className="rounded-lg border border-error-500/30 bg-error-50 dark:bg-error-950/40 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {actionError}
            </div>
          )}
          <div>
            <Label>Bank Transaction Reference (Optional)</Label>
            <Input
              value={txReferenceInput}
              onChange={(e) => setTxReferenceInput(e.target.value)}
              placeholder="e.g. TXN-202612-001"
            />
          </div>
        </div>
      </Modal>

      {/* Mark Failed Modal */}
      <Modal
        open={Boolean(failingBatch)}
        onClose={() => !busyId && setFailingBatch(null)}
        title={`Mark Failed: ${failingBatch?.referenceNumber ?? ''}`}
        description="Record the bank rejection reason for audit compliance."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setFailingBatch(null)}
              disabled={Boolean(busyId)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleMarkFailed()}
              disabled={Boolean(busyId)}
            >
              {busyId ? 'Saving...' : 'Mark Failed'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError && (
            <div className="rounded-lg border border-error-500/30 bg-error-50 dark:bg-error-950/40 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {actionError}
            </div>
          )}
          <div>
            <Label>Failure Reason</Label>
            <Input
              value={failureReasonInput}
              onChange={(e) => setFailureReasonInput(e.target.value)}
              placeholder="e.g. Bank account closed / routing mismatch"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(reconcilingBatch)}
        onClose={() => !busyId && setReconcilingBatch(null)}
        title={`Reconcile Bank Settlement: ${reconcilingBatch?.referenceNumber ?? ''}`}
        description="Record the bank settlement outcome and clearing reference for this payment batch."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setReconcilingBatch(null)}
              disabled={Boolean(busyId)}
            >
              Cancel
            </Button>
            <Button
              variant={reconcileOutcome === 'failed' ? 'danger' : 'primary'}
              onClick={() => void handleReconcile()}
              disabled={Boolean(busyId)}
            >
              {busyId ? 'Reconciling...' : 'Confirm Reconciliation'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError && (
            <div className="rounded-lg border border-error-500/30 bg-error-50 dark:bg-error-950/40 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {actionError}
            </div>
          )}
          <div>
            <Label>Settlement Outcome</Label>
            <Select
              value={reconcileOutcome}
              onChange={(e) => setReconcileOutcome(e.target.value as 'paid' | 'failed')}
            >
              <option value="paid">Settled (Paid)</option>
              <option value="failed">Returned / Failed</option>
            </Select>
          </div>
          <div>
            <Label>Bank Clearing / Transaction Reference</Label>
            <Input
              value={reconcileRef}
              onChange={(e) => setReconcileRef(e.target.value)}
              placeholder="e.g. BEFTN-20261216-9941 or ACH-TRACE-001"
            />
          </div>
          {reconcileOutcome === 'failed' && (
            <div>
              <Label>Return / Failure Reason</Label>
              <Input
                value={reconcileReason}
                onChange={(e) => setReconcileReason(e.target.value)}
                placeholder="e.g. Invalid IBAN / closed account"
              />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
