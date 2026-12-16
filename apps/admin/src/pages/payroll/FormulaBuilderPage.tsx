import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileCode,
  GitBranch,
  History,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Variable,
} from 'lucide-react';
import {
  PAY_FORMULA_REF_PATHS,
  type EvaluatePayrollFormulaResult,
  type PayrollFormulaRuleCategory,
  type PayrollFormulaRuleRecord,
  type PayrollFormulaRuleStatus,
} from '@hrm/shared-types';
import { usePermissions } from '@hrm/portal-ui';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input, Label, Select } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCompany } from '@/context/CompanyContext';
import { formatDateOnly } from '@/lib/currency-display';
import {
  createPayrollFormulaRule,
  deletePayrollFormulaRule,
  evaluatePayrollFormula,
  listPayrollFormulaRules,
  updatePayrollFormulaRule,
} from '@/lib/payroll-api';
import { ApiError } from '@/lib/tenant-api-client';

const CATEGORIES: readonly PayrollFormulaRuleCategory[] = [
  'Overtime',
  'Allowance',
  'Bonus',
  'Deduction',
  'Tax Exemption',
];

const OPERATORS = ['+', '-', '*', '/', '(', ')', '==', '!=', '>', '>=', '<', '<='] as const;

export function FormulaBuilderPage() {
  const { companyId, company, loading: companyLoading } = useCompany();
  const { can } = usePermissions();
  const canCreate = can('payroll', 'create');
  const canEdit = can('payroll', 'edit');
  const canDelete = can('payroll', 'delete');

  const [rules, setRules] = useState<PayrollFormulaRuleRecord[]>([]);
  const [defaultCurrency, setDefaultCurrency] = useState<string>('USD');
  const [allowedVariables, setAllowedVariables] = useState<readonly string[]>(PAY_FORMULA_REF_PATHS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'visual' | 'list'>('visual');
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [activeInputTarget, setActiveInputTarget] = useState<'condition' | 'action'>('action');

  // Active canvas fields
  const [conditionInput, setConditionInput] = useState('');
  const [actionInput, setActionInput] = useState('');
  const [effectiveFromInput, setEffectiveFromInput] = useState('');
  const [effectiveToInput, setEffectiveToInput] = useState('');
  const [statusInput, setStatusInput] = useState<PayrollFormulaRuleStatus>('active');

  // Sandbox inputs for Test Run
  const [sandboxWorkedHours, setSandboxWorkedHours] = useState('10');
  const [sandboxStandardHours, setSandboxStandardHours] = useState('8');
  const [sandboxHourlyRate, setSandboxHourlyRate] = useState('25');
  const [sandboxOtMultiplier, setSandboxOtMultiplier] = useState('1.5');
  const [sandboxBasicSalary, setSandboxBasicSalary] = useState('5000');
  const [testResult, setTestResult] = useState<EvaluatePayrollFormulaResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Create rule modal
  const [modalOpen, setModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<PayrollFormulaRuleCategory>('Overtime');
  const [newCondition, setNewCondition] = useState('employee.worked_hours > shift.standard_hours');
  const [newAction, setNewAction] = useState(
    '(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * shift.ot_multiplier',
  );
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [newEffectiveTo, setNewEffectiveTo] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deletingTarget, setDeletingTarget] = useState<PayrollFormulaRuleRecord | null>(null);

  const activeRule = useMemo(
    () => rules.find((r) => r.id === selectedRuleId) ?? rules[0] ?? null,
    [rules, selectedRuleId],
  );

  const syncCanvasFromRule = useCallback((rule: PayrollFormulaRuleRecord | null) => {
    if (!rule) {
      setConditionInput('');
      setActionInput('');
      setEffectiveFromInput('');
      setEffectiveToInput('');
      setStatusInput('active');
      setTestResult(null);
      setTestError(null);
      return;
    }
    setConditionInput(rule.conditionText);
    setActionInput(rule.actionText);
    setEffectiveFromInput(rule.effectiveFrom);
    setEffectiveToInput(rule.effectiveTo ?? '');
    setStatusInput(rule.status);
    setTestResult(null);
    setTestError(null);
    setCanvasNotice(null);
  }, []);

  const loadRules = useCallback(async () => {
    if (!companyId) {
      setRules([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await listPayrollFormulaRules(companyId);
      setRules(res.rules);
      setDefaultCurrency(res.defaultCurrency);
      if (res.variables.length > 0) setAllowedVariables(res.variables);
      const nextSelected =
        (selectedRuleId ? res.rules.find((r) => r.id === selectedRuleId) : null) ??
        res.rules[0] ??
        null;
      setSelectedRuleId(nextSelected?.id ?? null);
      syncCanvasFromRule(nextSelected);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to load payroll formula rules',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId, selectedRuleId, syncCanvasFromRule]);

  useEffect(() => {
    void loadRules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  const insertToken = (token: string, explicitTarget?: 'condition' | 'action') => {
    const target = explicitTarget ?? activeInputTarget;
    if (target === 'condition') {
      setConditionInput((prev) => (prev.trim() ? `${prev} ${token}` : token));
    } else {
      setActionInput((prev) => (prev.trim() ? `${prev} ${token}` : token));
    }
  };

  const handleTestEvaluation = async () => {
    if (!companyId || !actionInput.trim()) {
      setTestError('Action formula is required to run sandbox evaluation.');
      return;
    }
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      const res = await evaluatePayrollFormula(companyId, {
        conditionText: conditionInput.trim() || undefined,
        actionText: actionInput.trim(),
        inputs: {
          workedHours: Number(sandboxWorkedHours) || 0,
          standardHours: Number(sandboxStandardHours) || 8,
          hourlyRate: Number(sandboxHourlyRate) || 0,
          otMultiplier: Number(sandboxOtMultiplier) || 1.5,
          basicSalary: Number(sandboxBasicSalary) || 0,
          grossEarnings: Number(sandboxBasicSalary) || 0,
        },
      });
      setTestResult(res);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Formula evaluation failed');
    } finally {
      setTesting(false);
    }
  };

  const handleSaveActiveRule = async () => {
    if (!companyId || !activeRule) return;
    setSaving(true);
    setError(null);
    setCanvasNotice(null);
    try {
      const updated = await updatePayrollFormulaRule(companyId, activeRule.id, {
        conditionText: conditionInput.trim(),
        actionText: actionInput.trim(),
        effectiveFrom: effectiveFromInput || undefined,
        effectiveTo: effectiveToInput.trim() ? effectiveToInput.trim() : null,
        status: statusInput,
      });
      setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      syncCanvasFromRule(updated);
      setCanvasNotice(`Saved ${updated.name} (${updated.version}) to database.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save formula rule');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCreateModal = (overrideFrom?: PayrollFormulaRuleRecord) => {
    setNewName(overrideFrom ? `${overrideFrom.name} (Company Override)` : '');
    setNewCategory(overrideFrom?.category ?? 'Overtime');
    setNewCondition(overrideFrom?.conditionText ?? 'employee.worked_hours > shift.standard_hours');
    setNewAction(
      overrideFrom?.actionText ??
        '(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * shift.ot_multiplier',
    );
    setNewEffectiveFrom(new Date().toISOString().slice(0, 10));
    setNewEffectiveTo('');
    setModalError(null);
    setModalOpen(true);
  };

  const handleCreateRule = async () => {
    if (!companyId || !newName.trim() || !newAction.trim()) {
      setModalError('Rule name and action formula are required');
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const created = await createPayrollFormulaRule(companyId, {
        name: newName.trim(),
        category: newCategory,
        conditionText: newCondition.trim() || undefined,
        actionText: newAction.trim(),
        effectiveFrom: newEffectiveFrom,
        effectiveTo: newEffectiveTo.trim() ? newEffectiveTo.trim() : null,
        status: 'active',
      });
      setRules((prev) => [created, ...prev]);
      setSelectedRuleId(created.id);
      syncCanvasFromRule(created);
      setModalOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to create rule');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deletingTarget) return;
    setSaving(true);
    try {
      await deletePayrollFormulaRule(companyId, deletingTarget.id);
      const remaining = rules.filter((r) => r.id !== deletingTarget.id);
      setRules(remaining);
      const next = remaining[0] ?? null;
      setSelectedRuleId(next?.id ?? null);
      syncCanvasFromRule(next);
      setDeletingTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule');
    } finally {
      setSaving(false);
    }
  };

  if (companyLoading || (loading && rules.length === 0 && !error)) {
    return (
      <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
        <Skeleton className="h-10 w-80" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Skeleton className="lg:col-span-4 h-72 rounded-xl" />
          <Skeleton className="lg:col-span-8 h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary">Payroll Rules &amp; Visual Formula Engine</h1>
          <p className="text-sm text-secondary mt-0.5">
            Construct effective-dated calculation rules for{' '}
            <span className="font-medium text-primary">{company?.name ?? 'your organization'}</span>{' '}
            using the sandboxed Decimal formula engine.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="surface border border-base rounded-lg p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewMode('visual')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === 'visual'
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" /> Visual Canvas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === 'list'
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <FileCode className="h-3.5 w-3.5" /> List View
            </button>
          </div>
          <Button variant="secondary" onClick={() => void loadRules()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          {canCreate && (
            <Button variant="primary" onClick={() => handleOpenCreateModal()} disabled={!companyId}>
              <Plus className="h-4 w-4" /> New Rule
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-error-500/30 bg-error-50 dark:bg-error-950/30 px-4 py-3 text-sm text-error-700 dark:text-error-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadRules()}>
            Retry
          </Button>
        </div>
      )}

      {rules.length === 0 ? (
        <Card>
          <CardBody className="py-12">
            <EmptyState
              icon={GitBranch}
              title="No payroll formula rules configured yet"
              description="Create your first effective-dated calculation formula (overtime, allowance, bonus, or deduction) backed by the sandboxed AST engine."
              action={
                canCreate && companyId
                  ? { label: 'New Rule', onClick: () => handleOpenCreateModal(), icon: Plus }
                  : undefined
              }
            />
          </CardBody>
        </Card>
      ) : viewMode === 'visual' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Rule Selector & Variable Palette */}
          <div className="lg:col-span-4 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-accent-500" /> Configured Rules ({rules.length})
                </CardTitle>
              </CardHeader>
              <CardBody className="pt-0 space-y-2 max-h-[340px] overflow-y-auto">
                {rules.map((rule) => (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => {
                      setSelectedRuleId(rule.id);
                      syncCanvasFromRule(rule);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all ${
                      activeRule?.id === rule.id
                        ? 'border-accent-500/40 bg-accent-50/40 dark:bg-accent-950/30 ring-1 ring-accent-500/40'
                        : 'border-base hover:bg-[rgb(var(--bg-hover))]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary text-xs truncate">{rule.name}</span>
                      <Badge tone={rule.status === 'active' ? 'success' : 'neutral'} className="text-[10px]">
                        {rule.version}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted mt-1 truncate">
                      {rule.category} ·{' '}
                      {rule.scope === 'country'
                        ? `Country (${rule.countryIsoCode ?? 'Statutory'})`
                        : 'Company Policy'}
                    </div>
                  </button>
                ))}
              </CardBody>
            </Card>

            {/* Variable & Operator Palette */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Variable className="h-4 w-4 text-purple-500" /> Variable Palette
                </CardTitle>
              </CardHeader>
              <CardBody className="pt-0 space-y-3">
                <div>
                  <span className="text-[11px] font-semibold text-muted uppercase block mb-1.5">
                    Allowed Formula Refs (inserts into {activeInputTarget})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {allowedVariables.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertToken(v)}
                        className="px-2 py-1 rounded bg-[rgb(var(--bg-muted))] hover:bg-accent-50 dark:hover:bg-accent-950/40 text-[11px] font-mono text-secondary hover:text-accent-600 border border-base transition-colors"
                        title={`Insert ${v}`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-muted uppercase block mb-1.5">
                    Operators
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {OPERATORS.map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() => insertToken(op)}
                        className="px-2.5 py-1 rounded surface border border-base hover:bg-[rgb(var(--bg-hover))] text-xs font-mono font-bold text-primary transition-colors"
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              </CardBody>
            </Card>
          </div>

          {/* Right Canvas */}
          <div className="lg:col-span-8 space-y-4">
            {activeRule && (
              <Card className="overflow-hidden border-2 border-accent-500/20 shadow-lg">
                <div className="bg-[rgb(var(--bg-muted))] px-5 py-3 border-b border-base flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        activeRule.status === 'active' ? 'bg-success-500' : 'bg-slate-400'
                      }`}
                    />
                    <span className="text-xs font-bold text-primary">{activeRule.name}</span>
                    <Badge tone="accent">
                      {activeRule.scope === 'country'
                        ? `Country (${activeRule.countryIsoCode ?? 'Statutory'})`
                        : 'Company Override'}
                    </Badge>
                    <Badge tone="neutral">{activeRule.version}</Badge>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleTestEvaluation()}
                      disabled={testing}
                    >
                      <Play className="h-3.5 w-3.5" /> {testing ? 'Running...' : 'Test Run'}
                    </Button>
                    {activeRule.scope === 'country' ? (
                      canCreate && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleOpenCreateModal(activeRule)}
                        >
                          Override for Company
                        </Button>
                      )
                    ) : (
                      <>
                        {canEdit && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void handleSaveActiveRule()}
                            disabled={saving}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />{' '}
                            {saving ? 'Saving...' : 'Save Rule'}
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setDeletingTarget(activeRule)}
                            title="Delete Rule"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-error-600" />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <CardBody className="p-6 space-y-5">
                  {canvasNotice && (
                    <div className="rounded-lg border border-success-500/30 bg-success-50 dark:bg-success-950/30 px-3 py-2 text-xs text-success-700 dark:text-success-300">
                      {canvasNotice}
                    </div>
                  )}

                  {/* Condition Node */}
                  <div className="surface rounded-xl border-2 border-warning-500/30 p-4 bg-warning-50/10 dark:bg-warning-950/10 shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-warning-500 text-white text-[10px] font-bold uppercase tracking-wider">
                          IF (Optional Condition)
                        </span>
                        <span className="text-xs text-secondary">Single comparison trigger</span>
                      </div>
                      <span className="text-[10px] font-mono text-muted">Node #01</span>
                    </div>
                    <Input
                      value={conditionInput}
                      onFocus={() => setActiveInputTarget('condition')}
                      onChange={(e) => setConditionInput(e.target.value)}
                      disabled={activeRule.scope === 'country'}
                      className="font-mono text-xs bg-surface"
                      placeholder="e.g. employee.worked_hours > shift.standard_hours"
                    />
                  </div>

                  {/* Flow Arrow */}
                  <div className="flex items-center justify-center">
                    <div className="flex flex-col items-center">
                      <div className="h-3 w-0.5 bg-accent-500" />
                      <div className="h-6 w-6 rounded-full bg-accent-500 text-white flex items-center justify-center shadow">
                        <ArrowRight className="h-3.5 w-3.5 rotate-90" />
                      </div>
                      <div className="h-3 w-0.5 bg-accent-500" />
                    </div>
                  </div>

                  {/* Action Node */}
                  <div className="surface rounded-xl border-2 border-success-500/30 p-4 bg-success-50/10 dark:bg-success-950/10 shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-success-600 text-white text-[10px] font-bold uppercase tracking-wider">
                          THEN (Formula Expression)
                        </span>
                        <span className="text-xs text-secondary">Computed Decimal Payout</span>
                      </div>
                      <span className="text-[10px] font-mono text-muted">Node #02</span>
                    </div>
                    <Input
                      value={actionInput}
                      onFocus={() => setActiveInputTarget('action')}
                      onChange={(e) => setActionInput(e.target.value)}
                      disabled={activeRule.scope === 'country'}
                      className="font-mono text-xs bg-surface text-success-700 dark:text-success-300 font-semibold"
                      placeholder="(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * shift.ot_multiplier"
                    />
                  </div>

                  {/* Effective Dates & Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label>Effective From</Label>
                      <Input
                        type="date"
                        value={effectiveFromInput}
                        disabled={activeRule.scope === 'country'}
                        onChange={(e) => setEffectiveFromInput(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>Effective To (Optional)</Label>
                      <Input
                        type="date"
                        value={effectiveToInput}
                        disabled={activeRule.scope === 'country'}
                        onChange={(e) => setEffectiveToInput(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>Status</Label>
                      <Select
                        value={statusInput}
                        disabled={activeRule.scope === 'country'}
                        onChange={(e) => setStatusInput(e.target.value as PayrollFormulaRuleStatus)}
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                      </Select>
                    </div>
                  </div>

                  {/* Sandbox Inputs */}
                  <div className="surface rounded-xl border border-base p-4 space-y-3">
                    <div className="text-xs font-semibold text-primary">
                      Sandbox Test Values (runs on backend Decimal engine)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div>
                        <Label>worked_hours</Label>
                        <Input
                          type="number"
                          value={sandboxWorkedHours}
                          onChange={(e) => setSandboxWorkedHours(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label>standard_hours</Label>
                        <Input
                          type="number"
                          value={sandboxStandardHours}
                          onChange={(e) => setSandboxStandardHours(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label>hourly_rate</Label>
                        <Input
                          type="number"
                          value={sandboxHourlyRate}
                          onChange={(e) => setSandboxHourlyRate(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label>ot_multiplier</Label>
                        <Input
                          type="number"
                          step="0.1"
                          value={sandboxOtMultiplier}
                          onChange={(e) => setSandboxOtMultiplier(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label>basic_salary</Label>
                        <Input
                          type="number"
                          value={sandboxBasicSalary}
                          onChange={(e) => setSandboxBasicSalary(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  {testError && (
                    <div className="rounded-xl border border-error-500/30 bg-error-50 dark:bg-error-950/30 p-3 text-xs font-mono text-error-700 dark:text-error-300">
                      {testError}
                    </div>
                  )}

                  {testResult && (
                    <div className="surface border border-success-500/40 rounded-xl p-4 bg-success-50/30 dark:bg-success-950/20">
                      <div className="flex items-center gap-2 text-xs font-bold text-success-700 dark:text-success-300 mb-1">
                        <Sparkles className="h-4 w-4" /> Live Decimal Engine Output
                      </div>
                      <p className="text-xs font-mono text-primary">
                        Condition:{' '}
                        {testResult.conditionMet === null
                          ? 'UNCONDITIONAL'
                          : testResult.conditionMet
                            ? 'TRUE'
                            : 'FALSE'}{' '}
                        · Branch: {testResult.branch.toUpperCase()} → Calculated Amount ={' '}
                        {testResult.currency} {testResult.amount}
                      </p>
                    </div>
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      ) : (
        /* List View */
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Configured Formula Rules</CardTitle>
            <Badge tone="neutral">{rules.length} Rules</Badge>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Rule Name
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Category / Scope
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Condition
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Action Formula
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {rules.map((rule) => (
                    <tr
                      key={rule.id}
                      onClick={() => {
                        setSelectedRuleId(rule.id);
                        syncCanvasFromRule(rule);
                        setViewMode('visual');
                      }}
                      className="hover:bg-[rgb(var(--bg-hover))] transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-3.5 font-semibold text-primary text-sm">
                        {rule.name}
                        <div className="text-xs text-muted font-normal">
                          {rule.version} · {rule.authorName}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <Badge tone="accent">
                          {rule.category} ·{' '}
                          {rule.scope === 'country' ? rule.countryIsoCode ?? 'Country' : 'Company'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-mono text-secondary">
                        {rule.conditionText || '— (always)'}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-mono text-success-600 dark:text-success-400 font-medium">
                        {rule.actionText}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone={rule.status === 'active' ? 'success' : 'neutral'} dot>
                          {rule.status === 'active' ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Rule Versioning & History Table */}
      {rules.length > 0 && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-accent-500" />
              <CardTitle>Rule Versioning &amp; Effective Dating</CardTitle>
            </div>
            <span className="text-xs text-secondary">
              Resolved via Country → Company Policy chain ({defaultCurrency})
            </span>
          </CardHeader>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Rule Name
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Version
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Effective Span
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Scope
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgb(var(--border-base))]">
                  {rules.map((r) => (
                    <tr key={r.id} className="hover:bg-[rgb(var(--bg-hover))] transition-colors">
                      <td className="px-5 py-3.5 font-medium text-primary text-xs">{r.name}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-muted">{r.version}</td>
                      <td className="px-5 py-3.5 text-xs text-secondary">
                        {formatDateOnly(r.effectiveFrom)} to{' '}
                        {r.effectiveTo ? formatDateOnly(r.effectiveTo) : 'Ongoing'}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-semibold text-secondary">
                        {r.scope === 'country'
                          ? `Country (${r.countryName ?? r.countryIsoCode ?? 'Statutory'})`
                          : 'Company'}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone={r.status === 'active' ? 'success' : 'neutral'} dot>
                          {r.status === 'active' ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Create Rule Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Create Payroll Formula Rule"
        description="Define an effective-dated condition and arithmetic formula using allowed sandbox variables."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleCreateRule()} disabled={saving}>
              {saving ? 'Creating...' : 'Create Rule'}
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
            <Label>Rule Name</Label>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Overtime 1.5x Multiplier"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Category</Label>
              <Select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as PayrollFormulaRuleCategory)}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Effective From</Label>
              <Input
                type="date"
                value={newEffectiveFrom}
                onChange={(e) => setNewEffectiveFrom(e.target.value)}
              />
            </div>
            <div>
              <Label>Effective To (Optional)</Label>
              <Input
                type="date"
                value={newEffectiveTo}
                onChange={(e) => setNewEffectiveTo(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label>Condition Expression (Optional)</Label>
            <Input
              value={newCondition}
              onChange={(e) => setNewCondition(e.target.value)}
              className="font-mono text-xs"
              placeholder="employee.worked_hours > shift.standard_hours"
            />
          </div>

          <div>
            <Label>Action Formula</Label>
            <Input
              value={newAction}
              onChange={(e) => setNewAction(e.target.value)}
              className="font-mono text-xs"
              placeholder="(employee.worked_hours - shift.standard_hours) * employee.hourly_rate * shift.ot_multiplier"
            />
          </div>
        </div>
      </Modal>

      {/* Delete Rule Modal */}
      <Modal
        open={Boolean(deletingTarget)}
        onClose={() => !saving && setDeletingTarget(null)}
        title="Delete Formula Rule"
        description={`Delete "${deletingTarget?.name ?? ''}"? Historical finalized payroll runs preserve their stored calculation snapshots.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeletingTarget(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleConfirmDelete()} disabled={saving}>
              {saving ? 'Deleting...' : 'Delete Rule'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-secondary">This action writes an entry to the payroll audit log.</p>
      </Modal>
    </div>
  );
}
