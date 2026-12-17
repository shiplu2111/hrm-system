import { useCallback, useEffect, useState } from 'react';
import {
  Save,
  Clock,
  Moon,
  CalendarDays,
  PartyPopper,
  RotateCcw,
  Layers,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type {
  CompanyOvertimePolicyRecord,
  OvertimeCapBreachAction,
  RuleLayer,
} from '@hrm/shared-types';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/Form';
import { useCompany } from '@/context/CompanyContext';
import {
  getCompanyOvertimePolicy,
  resetCompanyOvertimePolicy,
  updateCompanyOvertimePolicy,
} from '@/lib/attendance-api';

const LAYER_LABELS: Record<RuleLayer, string> = {
  global: 'Global Default',
  country: 'Country Rules',
  state: 'State / Province',
  company: 'Company Policy',
  employee_contract: 'Employee Contract',
};

interface FormState {
  weekdayMultiplier: string;
  weekendMultiplier: string;
  holidayMultiplier: string;
  nightMultiplier: string;
  nightShiftWindowStart: string;
  nightShiftWindowEnd: string;
  maxDailyOvertimeHours: string;
  maxWeeklyOvertimeHours: string;
  maxMonthlyOvertimeHours: string;
  autoApprovalThresholdHours: string;
  actionOnCapBreach: OvertimeCapBreachAction;
  requireManagerApproval: boolean;
  timeOffInLieuAllowed: boolean;
  effectiveFrom: string;
}

function recordToForm(record: CompanyOvertimePolicyRecord): FormState {
  const c = record.config;
  return {
    weekdayMultiplier: String(c.weekdayMultiplier ?? 1.5),
    weekendMultiplier: String(c.weekendMultiplier ?? 2.0),
    holidayMultiplier: String(c.holidayMultiplier ?? 2.5),
    nightMultiplier: String(c.nightMultiplier ?? 1.15),
    nightShiftWindowStart: c.nightShiftWindowStart || '22:00',
    nightShiftWindowEnd: c.nightShiftWindowEnd || '06:00',
    maxDailyOvertimeHours:
      c.maxDailyOvertimeHours != null ? String(c.maxDailyOvertimeHours) : '',
    maxWeeklyOvertimeHours:
      c.maxWeeklyOvertimeHours != null ? String(c.maxWeeklyOvertimeHours) : '',
    maxMonthlyOvertimeHours:
      c.maxMonthlyOvertimeHours != null ? String(c.maxMonthlyOvertimeHours) : '',
    autoApprovalThresholdHours: String(record.autoApprovalThresholdHours ?? 2),
    actionOnCapBreach: c.actionOnCapBreach ?? 'flag',
    requireManagerApproval: c.requireManagerApproval ?? true,
    timeOffInLieuAllowed: c.timeOffInLieuAllowed ?? false,
    effectiveFrom:
      record.effectiveFrom ?? new Date().toISOString().slice(0, 10),
  };
}

function parseOptionalNumber(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function OTRulesPage() {
  const { companyId } = useCompany();
  const [policy, setPolicy] = useState<CompanyOvertimePolicyRecord | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadPolicy = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getCompanyOvertimePolicy(companyId);
      setPolicy(data);
      setForm(recordToForm(data));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load overtime rules.',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadPolicy();
  }, [loadPolicy]);

  const handleSave = async () => {
    if (!companyId || !form) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    const weekday = Number(form.weekdayMultiplier);
    const weekend = Number(form.weekendMultiplier);
    const holiday = Number(form.holidayMultiplier);
    const night = Number(form.nightMultiplier);

    if (
      [weekday, weekend, holiday, night].some(
        (n) => !Number.isFinite(n) || n < 1 || n > 10,
      )
    ) {
      setError('All overtime multipliers must be numbers between 1.0 and 10.0.');
      setSaving(false);
      return;
    }

    try {
      const updated = await updateCompanyOvertimePolicy(companyId, {
        weekdayMultiplier: weekday,
        weekendMultiplier: weekend,
        holidayMultiplier: holiday,
        nightMultiplier: night,
        nightShiftWindowStart: form.nightShiftWindowStart,
        nightShiftWindowEnd: form.nightShiftWindowEnd,
        maxDailyOvertimeHours: parseOptionalNumber(form.maxDailyOvertimeHours),
        maxWeeklyOvertimeHours: parseOptionalNumber(form.maxWeeklyOvertimeHours),
        maxMonthlyOvertimeHours: parseOptionalNumber(form.maxMonthlyOvertimeHours),
        autoApprovalThresholdHours: parseOptionalNumber(
          form.autoApprovalThresholdHours,
        ),
        actionOnCapBreach: form.actionOnCapBreach,
        requireManagerApproval: form.requireManagerApproval,
        timeOffInLieuAllowed: form.timeOffInLieuAllowed,
        effectiveFrom: form.effectiveFrom || undefined,
      });
      setPolicy(updated);
      setForm(recordToForm(updated));
      setSuccessMsg('Company overtime policy saved and audit logged.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save overtime rules.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!companyId) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await resetCompanyOvertimePolicy(companyId);
      setPolicy(updated);
      setForm(recordToForm(updated));
      setSuccessMsg('Reverted to inherited statutory overtime rules.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to reset overtime rules.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) {
    return (
      <div className="p-4 lg:p-6 max-w-[1000px] mx-auto">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-56 bg-surface-alt rounded" />
          <div className="h-24 bg-surface-alt rounded-xl" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-36 bg-surface-alt rounded-xl" />
            <div className="h-36 bg-surface-alt rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1000px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary">Overtime Rules</h1>
          <p className="text-sm text-secondary mt-0.5">
            Configure rate multipliers and maximum caps resolved through the
            statutory rule chain
          </p>
        </div>
        <div className="flex items-center gap-2">
          {policy?.hasCompanyOverride && (
            <Button
              variant="secondary"
              onClick={handleReset}
              disabled={saving}
            >
              <RotateCcw className="h-4 w-4" /> Reset to Statutory Default
            </Button>
          )}
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-error-300 bg-error-50 dark:bg-error-950/30 dark:border-error-800 px-4 py-3 text-sm text-error-700 dark:text-error-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-success-300 bg-success-50 dark:bg-success-950/30 dark:border-success-800 px-4 py-3 text-sm text-success-700 dark:text-success-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Rule Resolver Chain Banner */}
      {policy && (
        <Card>
          <CardBody className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-2 text-xs text-secondary flex-wrap">
              <Layers className="h-4 w-4 text-accent-600 shrink-0" />
              <span className="font-medium text-primary">Rule Chain:</span>
              {policy.layers
                .filter((l) => l.layer !== 'employee_contract')
                .map((layer, idx) => (
                  <span key={layer.layer} className="inline-flex items-center gap-1.5">
                    {idx > 0 && <span className="text-muted">→</span>}
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        layer.applied
                          ? 'bg-accent-100 text-accent-700 dark:bg-accent-950/40 dark:text-accent-300'
                          : 'bg-surface-alt text-muted'
                      }`}
                    >
                      {LAYER_LABELS[layer.layer]}
                      {layer.applied ? ' ✓' : ''}
                    </span>
                  </span>
                ))}
            </div>
            <div className="text-xs text-secondary shrink-0">
              {policy.hasCompanyOverride ? (
                <span className="font-medium text-accent-600 dark:text-accent-400">
                  Company Override Active (from {policy.effectiveFrom})
                </span>
              ) : (
                <span>Using Inherited Statutory Defaults</span>
              )}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Weekday OT */}
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-accent-100 text-accent-700 dark:bg-accent-950/40 dark:text-accent-300 flex items-center justify-center">
                <Clock className="h-[18px] w-[18px]" />
              </div>
              <CardTitle>Weekday OT</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="grid grid-cols-2 gap-4">
            <div>
              <Label>Rate Multiplier (×)</Label>
              <Input
                type="number"
                step="0.05"
                min="1"
                max="10"
                value={form.weekdayMultiplier}
                onChange={(e) =>
                  setForm((f) => f && { ...f, weekdayMultiplier: e.target.value })
                }
              />
            </div>
            <div>
              <Label>Max Daily OT (hrs)</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                max="24"
                placeholder="No cap"
                value={form.maxDailyOvertimeHours}
                onChange={(e) =>
                  setForm(
                    (f) => f && { ...f, maxDailyOvertimeHours: e.target.value },
                  )
                }
              />
            </div>
          </CardBody>
        </Card>

        {/* Weekend OT */}
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-warning-100 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300 flex items-center justify-center">
                <CalendarDays className="h-[18px] w-[18px]" />
              </div>
              <CardTitle>Weekend OT</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="grid grid-cols-2 gap-4">
            <div>
              <Label>Rate Multiplier (×)</Label>
              <Input
                type="number"
                step="0.05"
                min="1"
                max="10"
                value={form.weekendMultiplier}
                onChange={(e) =>
                  setForm((f) => f && { ...f, weekendMultiplier: e.target.value })
                }
              />
            </div>
            <div>
              <Label>Standard Daily Hrs</Label>
              <Input
                disabled
                value={String(policy?.config.standardDailyHours ?? 8)}
              />
            </div>
          </CardBody>
        </Card>

        {/* Holiday OT */}
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-error-100 text-error-700 dark:bg-error-950/40 dark:text-error-300 flex items-center justify-center">
                <PartyPopper className="h-[18px] w-[18px]" />
              </div>
              <CardTitle>Public Holiday OT</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="grid grid-cols-2 gap-4">
            <div>
              <Label>Rate Multiplier (×)</Label>
              <Input
                type="number"
                step="0.05"
                min="1"
                max="10"
                value={form.holidayMultiplier}
                onChange={(e) =>
                  setForm((f) => f && { ...f, holidayMultiplier: e.target.value })
                }
              />
            </div>
            <div>
              <Label>Standard Weekly Hrs</Label>
              <Input
                disabled
                value={String(policy?.config.standardWeeklyHours ?? 40)}
              />
            </div>
          </CardBody>
        </Card>

        {/* Night OT */}
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 flex items-center justify-center">
                <Moon className="h-[18px] w-[18px]" />
              </div>
              <CardTitle>Night OT</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="grid grid-cols-3 gap-3">
            <div>
              <Label>Multiplier (×)</Label>
              <Input
                type="number"
                step="0.05"
                min="1"
                max="10"
                value={form.nightMultiplier}
                onChange={(e) =>
                  setForm((f) => f && { ...f, nightMultiplier: e.target.value })
                }
              />
            </div>
            <div>
              <Label>Window Start</Label>
              <Input
                type="time"
                value={form.nightShiftWindowStart}
                onChange={(e) =>
                  setForm(
                    (f) => f && { ...f, nightShiftWindowStart: e.target.value },
                  )
                }
              />
            </div>
            <div>
              <Label>Window End</Label>
              <Input
                type="time"
                value={form.nightShiftWindowEnd}
                onChange={(e) =>
                  setForm(
                    (f) => f && { ...f, nightShiftWindowEnd: e.target.value },
                  )
                }
              />
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Global Overtime Cap & Governance */}
      <Card>
        <CardHeader>
          <CardTitle>Global Overtime Cap & Governance</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <Label>Max OT Hours / Week</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                max="168"
                placeholder="No cap"
                value={form.maxWeeklyOvertimeHours}
                onChange={(e) =>
                  setForm(
                    (f) =>
                      f && { ...f, maxWeeklyOvertimeHours: e.target.value },
                  )
                }
              />
            </div>
            <div>
              <Label>Max OT Hours / Month</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                max="744"
                placeholder="No cap"
                value={form.maxMonthlyOvertimeHours}
                onChange={(e) =>
                  setForm(
                    (f) =>
                      f && { ...f, maxMonthlyOvertimeHours: e.target.value },
                  )
                }
              />
            </div>
            <div>
              <Label>Auto-Approval Threshold (hrs)</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                max="24"
                value={form.autoApprovalThresholdHours}
                onChange={(e) =>
                  setForm(
                    (f) =>
                      f && {
                        ...f,
                        autoApprovalThresholdHours: e.target.value,
                      },
                  )
                }
              />
            </div>
            <div>
              <Label>Cap Breach Action</Label>
              <Select
                value={form.actionOnCapBreach}
                onChange={(e) =>
                  setForm(
                    (f) =>
                      f && {
                        ...f,
                        actionOnCapBreach: e.target
                          .value as OvertimeCapBreachAction,
                      },
                  )
                }
              >
                <option value="flag">Flag for Review</option>
                <option value="auto_cap">Auto-Cap Payable Hours</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border">
            <div>
              <Label>Effective From</Label>
              <Input
                type="date"
                value={form.effectiveFrom}
                onChange={(e) =>
                  setForm((f) => f && { ...f, effectiveFrom: e.target.value })
                }
              />
            </div>
            <label className="flex items-center gap-2.5 pt-5 text-sm text-primary cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-border accent-accent-600"
                checked={form.requireManagerApproval}
                onChange={(e) =>
                  setForm(
                    (f) =>
                      f && { ...f, requireManagerApproval: e.target.checked },
                  )
                }
              />
              <span>Require manager approval for OT</span>
            </label>
            <label className="flex items-center gap-2.5 pt-5 text-sm text-primary cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-border accent-accent-600"
                checked={form.timeOffInLieuAllowed}
                onChange={(e) =>
                  setForm(
                    (f) =>
                      f && { ...f, timeOffInLieuAllowed: e.target.checked },
                  )
                }
              />
              <span>Allow Time Off in Lieu (TOIL)</span>
            </label>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
