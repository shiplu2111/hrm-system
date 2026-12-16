import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import {
  COMMON_CURRENCIES,
  type EmployeeRecord,
  type PayScheduleFrequency,
  type PayScheduleOverview,
  type PayScheduleRecord,
  type PayScheduleStatus,
  type PayrollPeriodRecord,
  type PayrollPeriodStatus,
} from '@hrm/shared-types';
import { usePermissions } from '@hrm/portal-ui';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input, Label, Select } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Toggle } from '@/components/ui/Toggle';
import { useCompany } from '@/context/CompanyContext';
import { formatDateOnly } from '@/lib/currency-display';
import { listEmployees } from '@/lib/employees-api';
import {
  createPaySchedule,
  deletePaySchedule,
  listPaySchedules,
  updatePaySchedule,
} from '@/lib/payroll-api';
import { createPayrollPeriod, listPayrollPeriods } from '@/lib/payroll-runs-api';
import { ApiError } from '@/lib/tenant-api-client';

const FREQUENCY_LABELS: Record<PayScheduleFrequency, string> = {
  monthly: 'Monthly',
  bi_weekly: 'Bi-Weekly',
  weekly: 'Weekly',
  semi_monthly: 'Semi-Monthly',
};

const CUT_OFF_OPTIONS: Record<PayScheduleFrequency, string[]> = {
  monthly: ['20th of month', '25th of month', 'Last day of month', '15th of month'],
  bi_weekly: ['Alternate Thursdays', 'Alternate Fridays'],
  weekly: ['Every Sunday', 'Every Thursday', 'Every Friday'],
  semi_monthly: ['15th and Last day of month'],
};

const PAYMENT_DAY_OPTIONS: Record<PayScheduleFrequency, string[]> = {
  monthly: ['Last working day', '28th of month', '1st of next month', '5th of next month'],
  bi_weekly: ['Following Friday', 'Following Tuesday'],
  weekly: ['Every Tuesday', 'Every Friday'],
  semi_monthly: ['15th & Last working day'],
};

const PERIOD_STATUS_META: Record<
  PayrollPeriodStatus,
  { label: string; tone: 'neutral' | 'accent' | 'warning' | 'success' }
> = {
  draft: { label: 'Draft', tone: 'warning' },
  open: { label: 'Open', tone: 'accent' },
  processing: { label: 'Processing', tone: 'accent' },
  closed: { label: 'Closed', tone: 'success' },
};

function deriveCutOffDay(rule: string): number | null {
  const m = rule.match(/^(\d{1,2})(?:st|nd|rd|th)/i);
  return m ? Number(m[1]) : null;
}

function formatMoneyAmount(value: string | number | undefined, currency: string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || !currency) return '—';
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

function formatPeriodTitle(period: PayrollPeriodRecord): string {
  if (period.name) return period.name;
  const [year, month] = period.startDate.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, 1));
  return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function PaySchedulePage() {
  const { companyId, company, loading: companyLoading } = useCompany();
  const { can } = usePermissions();
  const canCreate = can('payroll', 'create');
  const canEdit = can('payroll', 'edit');
  const canDelete = can('payroll', 'delete');

  const [schedules, setSchedules] = useState<PayScheduleRecord[]>([]);
  const [overview, setOverview] = useState<PayScheduleOverview | null>(null);
  const [periods, setPeriods] = useState<PayrollPeriodRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Schedule create/edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<PayScheduleRecord | null>(null);
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<PayScheduleFrequency>('monthly');
  const [cutOffRule, setCutOffRule] = useState('25th of month');
  const [paymentDayRule, setPaymentDayRule] = useState('Last working day');
  const [currency, setCurrency] = useState('');
  const [autoProcess, setAutoProcess] = useState(true);
  const [isDefault, setIsDefault] = useState(false);
  const [status, setStatus] = useState<PayScheduleStatus>('active');
  const [assignAllActive, setAssignAllActive] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deletingTarget, setDeletingTarget] = useState<PayScheduleRecord | null>(null);

  // Create period modal
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [periodScheduleId, setPeriodScheduleId] = useState('');
  const [periodName, setPeriodName] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [periodCutOff, setPeriodCutOff] = useState('');
  const [periodPayment, setPeriodPayment] = useState('');
  const [periodError, setPeriodError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!companyId) {
      setSchedules([]);
      setOverview(null);
      setPeriods([]);
      setEmployees([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [scheduleRes, periodRes, employeeRes] = await Promise.all([
        listPaySchedules(companyId),
        listPayrollPeriods(companyId),
        listEmployees(companyId).catch(() => [] as EmployeeRecord[]),
      ]);
      setSchedules(scheduleRes.schedules);
      setOverview(scheduleRes.overview);
      setPeriods(periodRes);
      setEmployees(employeeRes);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to load pay schedules',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeEmployeeCount = useMemo(
    () =>
      overview?.totalActiveEmployeesCount ??
      employees.filter((e) => e.employmentStatus === 'active').length,
    [overview, employees],
  );

  const defaultCurrency = overview?.defaultCurrency ?? 'USD';

  const openCreateModal = () => {
    setEditingSchedule(null);
    setName('');
    setFrequency('monthly');
    setCutOffRule(CUT_OFF_OPTIONS.monthly[1]);
    setPaymentDayRule(PAYMENT_DAY_OPTIONS.monthly[0]);
    setCurrency(defaultCurrency);
    setAutoProcess(true);
    setIsDefault(schedules.length === 0);
    setStatus('active');
    setAssignAllActive(schedules.length === 0 && activeEmployeeCount > 0);
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (sch: PayScheduleRecord) => {
    setEditingSchedule(sch);
    setName(sch.name);
    setFrequency(sch.frequency);
    setCutOffRule(sch.cutOffRule);
    setPaymentDayRule(sch.paymentDayRule);
    setCurrency(sch.currency);
    setAutoProcess(sch.autoProcess);
    setIsDefault(sch.isDefault);
    setStatus(sch.status);
    setAssignAllActive(false);
    setModalError(null);
    setModalOpen(true);
  };

  const handleFrequencyChange = (nextFreq: PayScheduleFrequency) => {
    setFrequency(nextFreq);
    const cutChoices = CUT_OFF_OPTIONS[nextFreq];
    if (!cutChoices.includes(cutOffRule)) {
      setCutOffRule(cutChoices[0]);
    }
    const payChoices = PAYMENT_DAY_OPTIONS[nextFreq];
    if (!payChoices.includes(paymentDayRule)) {
      setPaymentDayRule(payChoices[0]);
    }
  };

  const handleSaveSchedule = async () => {
    if (!companyId || !name.trim()) {
      setModalError('Schedule name is required');
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const cutOffDay = deriveCutOffDay(cutOffRule);
      const paymentDay = deriveCutOffDay(paymentDayRule);
      if (editingSchedule) {
        await updatePaySchedule(companyId, editingSchedule.id, {
          name: name.trim(),
          frequency,
          cutOffRule,
          cutOffDay,
          paymentDayRule,
          paymentDay,
          currency: currency || defaultCurrency,
          autoProcess,
          isDefault,
          status,
          ...(assignAllActive ? { assignAllActiveEmployees: true } : {}),
        });
      } else {
        await createPaySchedule(companyId, {
          name: name.trim(),
          frequency,
          cutOffRule,
          cutOffDay,
          paymentDayRule,
          paymentDay,
          currency: currency || defaultCurrency,
          autoProcess,
          isDefault,
          status,
          assignAllActiveEmployees: assignAllActive,
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to save pay schedule');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoProcess = async (sch: PayScheduleRecord) => {
    if (!companyId || !canEdit) return;
    try {
      await updatePaySchedule(companyId, sch.id, { autoProcess: !sch.autoProcess });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update schedule');
    }
  };

  const handleToggleStatus = async (sch: PayScheduleRecord) => {
    if (!companyId || !canEdit) return;
    try {
      await updatePaySchedule(companyId, sch.id, {
        status: sch.status === 'active' ? 'inactive' : 'active',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update schedule status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deletingTarget) return;
    setSaving(true);
    try {
      await deletePaySchedule(companyId, deletingTarget.id);
      setDeletingTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete schedule');
    } finally {
      setSaving(false);
    }
  };

  const openPeriodModal = () => {
    const today = new Date();
    const y = today.getUTCFullYear();
    const m = today.getUTCMonth();
    const start = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const cutOff = new Date(Date.UTC(y, m, 25)).toISOString().slice(0, 10);
    const defaultLabel = today.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

    setPeriodScheduleId(schedules.find((s) => s.status === 'active')?.id ?? '');
    setPeriodName(`${defaultLabel} Payroll`);
    setPeriodStart(start);
    setPeriodEnd(end);
    setPeriodCutOff(cutOff);
    setPeriodPayment(end);
    setPeriodError(null);
    setPeriodModalOpen(true);
  };

  const handleCreatePeriod = async () => {
    if (!companyId || !periodStart || !periodEnd || !periodPayment) {
      setPeriodError('Start, end, and payment dates are required');
      return;
    }
    setSaving(true);
    setPeriodError(null);
    try {
      await createPayrollPeriod(companyId, {
        ...(periodScheduleId ? { payScheduleId: periodScheduleId } : {}),
        ...(periodName.trim() ? { name: periodName.trim() } : {}),
        startDate: periodStart,
        endDate: periodEnd,
        ...(periodCutOff ? { cutOffDate: periodCutOff } : {}),
        paymentDate: periodPayment,
      });
      setPeriodModalOpen(false);
      await loadData();
    } catch (err) {
      setPeriodError(err instanceof Error ? err.message : 'Failed to create payroll period');
    } finally {
      setSaving(false);
    }
  };

  if (companyLoading || (loading && schedules.length === 0 && periods.length === 0 && !error)) {
    return (
      <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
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
          <h1 className="text-xl font-bold text-primary">Pay Schedules & Payroll Calendar</h1>
          <p className="text-sm text-secondary mt-0.5">
            Configure pay frequencies, cut-off milestones, and disbursement cycles for{' '}
            <span className="font-medium text-primary">{company?.name ?? 'your organization'}</span>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {canCreate && (
            <Button variant="primary" onClick={openCreateModal} disabled={!companyId}>
              <Plus className="h-4 w-4" /> Create Pay Schedule
            </Button>
          )}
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

      {/* KPI Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-accent-50 dark:bg-accent-950/40 text-accent-600 dark:text-accent-400 flex items-center justify-center shrink-0">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-primary">
              {overview?.activeSchedulesCount ?? 0}
            </div>
            <div className="text-xs text-secondary">
              Active Pay Schedules
              {overview && overview.totalSchedulesCount > overview.activeSchedulesCount
                ? ` (${overview.totalSchedulesCount} total)`
                : ''}
            </div>
          </div>
        </div>

        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-success-50 dark:bg-success-950/40 text-success-600 dark:text-success-400 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-primary">
              {overview?.coveredEmployeesCount ?? 0}
            </div>
            <div className="text-xs text-secondary">
              Covered Employees ({activeEmployeeCount} active total)
            </div>
          </div>
        </div>

        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-bold text-primary truncate">
              {overview?.nextCutOffDate ? formatDateOnly(overview.nextCutOffDate) : 'Not scheduled'}
            </div>
            <div className="text-xs text-secondary truncate">
              {overview?.nextCutOffScheduleName
                ? `Next Cut-off · ${overview.nextCutOffScheduleName}`
                : 'Next Cut-off Milestone'}
            </div>
          </div>
        </div>

        <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center gap-4">
          <div className="h-11 w-11 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-bold text-primary truncate">
              {overview?.nextPayDate ? formatDateOnly(overview.nextPayDate) : 'Not scheduled'}
            </div>
            <div className="text-xs text-secondary truncate">
              {overview?.nextPayScheduleName
                ? `Next Disbursement · ${overview.nextPayScheduleName}`
                : 'Next Pay Disbursement'}
            </div>
          </div>
        </div>
      </div>

      {/* Pay Schedules Cards or Honest Empty State */}
      {schedules.length === 0 ? (
        <Card>
          <CardBody className="py-10">
            <EmptyState
              icon={CalendarDays}
              title="No pay schedules configured yet"
              description="Create your first pay schedule to define salary frequencies, attendance cut-off dates, and disbursement rules for your staff."
              action={
                canCreate && companyId
                  ? { label: 'Create Pay Schedule', onClick: openCreateModal, icon: Plus }
                  : undefined
              }
            />
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((sch) => (
            <Card key={sch.id} className="hover:shadow-card-hover transition-shadow">
              <CardHeader className="flex items-start justify-between pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-base font-bold">{sch.name}</CardTitle>
                    <button
                      type="button"
                      onClick={() => void handleToggleStatus(sch)}
                      disabled={!canEdit}
                      title={canEdit ? 'Click to toggle Active/Inactive' : undefined}
                      className={canEdit ? 'cursor-pointer' : 'cursor-default'}
                    >
                      <Badge tone={sch.status === 'active' ? 'success' : 'neutral'} dot>
                        {sch.status === 'active' ? 'Active' : 'Inactive'}
                      </Badge>
                    </button>
                    {sch.isDefault && <Badge tone="accent">Default</Badge>}
                  </div>
                  <div className="text-xs text-secondary mt-1 flex items-center gap-2 flex-wrap">
                    <span>
                      Currency: <strong className="text-primary font-medium">{sch.currency}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Frequency:{' '}
                      <strong className="text-primary font-medium">
                        {FREQUENCY_LABELS[sch.frequency]}
                      </strong>
                    </span>
                  </div>
                </div>

                {(canEdit || canDelete) && (
                  <div className="flex items-center gap-1">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(sch)}
                        className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-[rgb(var(--bg-hover))] transition-colors"
                        title="Edit Schedule"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeletingTarget(sch)}
                        className="p-1.5 rounded-lg text-secondary hover:text-error-600 hover:bg-error-50 dark:hover:bg-error-950/40 transition-colors"
                        title="Delete Schedule"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </CardHeader>

              <CardBody className="space-y-4 pt-0">
                {/* Timeline Milestones */}
                <div className="surface border border-base rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-semibold text-muted uppercase tracking-wider">
                    Cycle Milestones
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-secondary block">Attendance &amp; Leave Cut-Off:</span>
                      <span className="font-semibold text-primary">{sch.cutOffRule}</span>
                      {sch.nextCutOffDate && (
                        <span className="block text-[11px] text-muted mt-0.5">
                          Next: {formatDateOnly(sch.nextCutOffDate)}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-secondary block">Salary Pay Date:</span>
                      <span className="font-semibold text-success-600 dark:text-success-400">
                        {sch.paymentDayRule}
                      </span>
                      {sch.nextPayDate && (
                        <span className="block text-[11px] text-muted mt-0.5">
                          Next: {formatDateOnly(sch.nextPayDate)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-base text-xs">
                  <div className="flex items-center gap-2 text-secondary">
                    <Users className="h-4 w-4 text-muted" />
                    <span>
                      Enrolled Staff:{' '}
                      <strong className="text-primary font-medium">{sch.employeesCount}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-muted">Auto-Calculate:</span>
                    <Toggle
                      checked={sch.autoProcess}
                      onChange={() => void handleToggleAutoProcess(sch)}
                      disabled={!canEdit}
                      size="sm"
                    />
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {/* Payroll Period Calendar & History */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle>Payroll Periods &amp; Cut-off Calendar</CardTitle>
            <p className="text-xs text-secondary mt-0.5">
              Live database pay periods and calculation totals for this company.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="neutral">{periods.length} cycles recorded</Badge>
            {canCreate && (
              <Button variant="secondary" size="sm" onClick={openPeriodModal} disabled={!companyId}>
                <Plus className="h-3.5 w-3.5" /> Add Period
              </Button>
            )}
          </div>
        </CardHeader>
        <CardBody className="p-0">
          {periods.length === 0 ? (
            <div className="py-10 px-6">
              <EmptyState
                icon={Calendar}
                title="No payroll periods recorded yet"
                description="Create a payroll period here or from Pay Runs to start tracking cut-off dates and salary disbursements."
                compact
                action={
                  canCreate && companyId
                    ? {
                        label: 'Add Payroll Period',
                        onClick: openPeriodModal,
                        variant: 'secondary',
                        icon: Plus,
                      }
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
                      Period Name
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Period Span
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Cut-off Date
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Disbursal Date
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Employees
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Net Payout
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {periods.map((period) => {
                    const statusMeta = PERIOD_STATUS_META[period.status] ?? {
                      label: period.status,
                      tone: 'neutral' as const,
                    };
                    const netAmount = period.summary?.netPay;
                    const displayCurrency = period.summary?.baseCurrency ?? defaultCurrency;
                    return (
                      <tr key={period.id} className="hover:bg-[rgb(var(--bg-hover))] transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-primary">{formatPeriodTitle(period)}</div>
                          {period.payScheduleName && (
                            <div className="text-[11px] text-muted">{period.payScheduleName}</div>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-secondary">
                          {formatDateOnly(period.startDate)} – {formatDateOnly(period.endDate)}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-primary font-medium">
                          {period.cutOffDate ? formatDateOnly(period.cutOffDate) : '—'}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-success-600 dark:text-success-400 font-medium">
                          {formatDateOnly(period.paymentDate)}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-secondary">
                          {period.summary?.employeeCount ?? 0} staff
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-primary text-xs">
                          {netAmount ? formatMoneyAmount(netAmount, displayCurrency) : '—'}
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={statusMeta.tone} dot>
                            {statusMeta.label}
                          </Badge>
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

      {/* Create / Edit Pay Schedule Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingSchedule ? 'Edit Pay Schedule' : 'Create Pay Schedule'}
        description="Set up recurring salary periods, frequency, and disbursement milestones."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleSaveSchedule()} disabled={saving}>
              {saving ? 'Saving...' : editingSchedule ? 'Save Changes' : 'Create Schedule'}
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

          <div>
            <Label>Schedule Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Monthly Salaried Payroll"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Pay Frequency</Label>
              <Select
                value={frequency}
                onChange={(e) => handleFrequencyChange(e.target.value as PayScheduleFrequency)}
              >
                <option value="monthly">Monthly</option>
                <option value="bi_weekly">Bi-Weekly</option>
                <option value="weekly">Weekly</option>
                <option value="semi_monthly">Semi-Monthly</option>
              </Select>
            </div>
            <div>
              <Label>Currency</Label>
              <Select value={currency || defaultCurrency} onChange={(e) => setCurrency(e.target.value)}>
                {COMMON_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Attendance / Leave Cut-Off</Label>
              <Select value={cutOffRule} onChange={(e) => setCutOffRule(e.target.value)}>
                {CUT_OFF_OPTIONS[frequency].map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Payment / Disbursal Day</Label>
              <Select value={paymentDayRule} onChange={(e) => setPaymentDayRule(e.target.value)}>
                {PAYMENT_DAY_OPTIONS[frequency].map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="surface border border-base rounded-lg p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-primary">Enroll All Active Employees</div>
              <div className="text-[11px] text-secondary">
                Assign all {activeEmployeeCount} active employees in this company to this schedule.
              </div>
            </div>
            <Toggle
              checked={assignAllActive}
              onChange={() => setAssignAllActive((v) => !v)}
              size="sm"
            />
          </div>

          <div className="surface border border-base rounded-lg p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-primary">Default Company Schedule</div>
              <div className="text-[11px] text-secondary">
                Mark this as the primary schedule when generating payroll cycles.
              </div>
            </div>
            <Toggle checked={isDefault} onChange={() => setIsDefault((v) => !v)} size="sm" />
          </div>

          <div className="surface border border-base rounded-lg p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-primary">Automatic Computation Engine</div>
              <div className="text-[11px] text-secondary">
                Auto-sync attendance and calculate gross-to-net on the cut-off milestone.
              </div>
            </div>
            <Toggle checked={autoProcess} onChange={() => setAutoProcess((v) => !v)} size="sm" />
          </div>
        </div>
      </Modal>

      {/* Add Payroll Period Modal */}
      <Modal
        open={periodModalOpen}
        onClose={() => !saving && setPeriodModalOpen(false)}
        title="Add Payroll Period"
        description="Schedule a new payroll cycle in the company calendar."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPeriodModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleCreatePeriod()} disabled={saving}>
              {saving ? 'Creating...' : 'Create Period'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {periodError && (
            <div className="rounded-lg border border-error-500/30 bg-error-50 dark:bg-error-950/40 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {periodError}
            </div>
          )}

          <div>
            <Label>Period Name</Label>
            <Input
              value={periodName}
              onChange={(e) => setPeriodName(e.target.value)}
              placeholder="e.g. December 2026 Monthly"
            />
          </div>

          {schedules.length > 0 && (
            <div>
              <Label>Pay Schedule (Optional)</Label>
              <Select
                value={periodScheduleId}
                onChange={(e) => setPeriodScheduleId(e.target.value)}
              >
                <option value="">None (Standalone Period)</option>
                {schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({FREQUENCY_LABELS[s.frequency]})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Start Date</Label>
              <Input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
              />
            </div>
            <div>
              <Label>End Date</Label>
              <Input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Cut-off Date</Label>
              <Input
                type="date"
                value={periodCutOff}
                onChange={(e) => setPeriodCutOff(e.target.value)}
              />
            </div>
            <div>
              <Label>Disbursal / Payment Date</Label>
              <Input
                type="date"
                value={periodPayment}
                onChange={(e) => setPeriodPayment(e.target.value)}
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete Schedule Confirmation Modal */}
      <Modal
        open={Boolean(deletingTarget)}
        onClose={() => !saving && setDeletingTarget(null)}
        title="Delete Pay Schedule"
        description={`Are you sure you want to delete "${deletingTarget?.name ?? ''}"? Enrolled employees will become unassigned from this schedule.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeletingTarget(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleConfirmDelete()} disabled={saving}>
              {saving ? 'Deleting...' : 'Delete Schedule'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-secondary">
          Existing finalized payroll runs and historical payroll periods remain intact for audit compliance.
        </p>
      </Modal>
    </div>
  );
}
