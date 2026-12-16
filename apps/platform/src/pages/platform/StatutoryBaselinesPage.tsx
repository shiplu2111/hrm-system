import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CountryConfigStatusView,
  CountryConfiguration,
  CountryRuleKind,
  CountryRuleRecord,
  CountryStatus,
  CountrySummary,
} from '@hrm/shared-types';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getCountryConfigStatus,
  getCountryConfiguration,
  listCountries,
} from '@/lib/platform-countries-api';
import { getPlatformViewPath, PLATFORM_NAVIGATE_EVENT } from '@/lib/platform-navigation';

type MatrixTab = 'matrix' | 'working_ot' | 'leave' | 'tax_social';

interface EnrichedJurisdiction {
  summary: CountrySummary;
  config: CountryConfiguration | null;
  configStatus: CountryConfigStatusView | null;
}

const RULE_DOMAIN_LABELS: Record<string, string> = {
  tax: 'Income Tax',
  working_hours: 'Working Hours',
  ot: 'Overtime',
  leave: 'Statutory Leave',
  social_security: 'Social Security',
  pension: 'Pension / Super',
  public_holiday: 'Public Holidays',
  employment_rules: 'Employment Terms',
  termination: 'Termination',
  payroll: 'Payroll Rules',
  health_safety: 'Health & Safety',
  compliance: 'Compliance',
};

function asRecord(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

function readNum(obj: Record<string, unknown> | null, keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return null;
}

function pickActiveRule(
  rules: CountryRuleRecord[] | undefined,
  kind: CountryRuleKind,
): CountryRuleRecord | null {
  if (!rules || rules.length === 0) return null;
  const matching = rules.filter((r) => r.ruleType === kind && !r.stateProvinceId);
  if (matching.length === 0) return null;
  const published = matching.find((r) => r.status === 'published');
  return published ?? matching[0];
}

function extractWorkingHoursSummary(rule: CountryRuleRecord | null): string {
  if (!rule) return 'Not configured';
  const p = asRecord(rule.payload);
  const weekly = readNum(p, ['standardWeeklyHours', 'weeklyHours', 'hoursPerWeek', 'maxWeeklyHours']);
  const daily = readNum(p, ['standardDailyHours', 'dailyHours', 'hoursPerDay', 'maxDailyHours']);
  if (weekly !== null && daily !== null) return `${weekly}h/wk (${daily}h/day)`;
  if (weekly !== null) return `${weekly}h/week`;
  if (daily !== null) return `${daily}h/day`;
  return 'Configured';
}

function extractOvertimeSummary(rule: CountryRuleRecord | null): string {
  if (!rule) return 'Not configured';
  const p = asRecord(rule.payload);
  const weekday = readNum(p, [
    'weekdayMultiplier',
    'standardMultiplier',
    'overtimeMultiplier',
    'multiplier',
    'rateMultiplier',
  ]);
  const weekend = readNum(p, ['weekendMultiplier', 'restDayMultiplier']);
  const holiday = readNum(p, ['holidayMultiplier', 'publicHolidayMultiplier']);
  const maxWeekly = readNum(p, ['maxOvertimeHoursPerWeek', 'weeklyCapHours', 'maxWeeklyOvertimeHours']);
  const parts: string[] = [];
  if (weekday !== null) parts.push(`${weekday}x std`);
  if (weekend !== null) parts.push(`${weekend}x wknd`);
  if (holiday !== null) parts.push(`${holiday}x hol`);
  if (maxWeekly !== null) parts.push(`cap ${maxWeekly}h/wk`);
  return parts.length > 0 ? parts.join(' · ') : 'Configured';
}

function extractLeaveSummary(rule: CountryRuleRecord | null): string {
  if (!rule) return 'Not configured';
  const p = asRecord(rule.payload);
  if (!p) return 'Configured';
  const items = Array.isArray(p.items)
    ? p.items
    : Array.isArray(p.leaveTypes)
      ? p.leaveTypes
      : Array.isArray(p.rules)
        ? p.rules
        : null;
  if (items && items.length > 0) {
    const annual = items
      .map(asRecord)
      .find((item) => {
        const code = String(item?.category ?? item?.leaveType ?? item?.code ?? '').toLowerCase();
        return code.includes('annual');
      });
    const sick = items
      .map(asRecord)
      .find((item) => {
        const code = String(item?.category ?? item?.leaveType ?? item?.code ?? '').toLowerCase();
        return code.includes('sick') || code.includes('personal');
      });
    const annualDays = readNum(annual ?? null, ['minimumEntitlementDays', 'days', 'entitlementDays']);
    const sickDays = readNum(sick ?? null, ['minimumEntitlementDays', 'days', 'entitlementDays']);
    const parts: string[] = [];
    if (annualDays !== null) parts.push(`${annualDays}d annual`);
    if (sickDays !== null) parts.push(`${sickDays}d sick`);
    parts.push(`${items.length} types`);
    return parts.join(' · ');
  }
  const annualDirect = readNum(p, ['annualLeaveDays', 'annualDays']);
  const sickDirect = readNum(p, ['sickLeaveDays', 'sickDays']);
  if (annualDirect !== null || sickDirect !== null) {
    return [
      annualDirect !== null ? `${annualDirect}d annual` : null,
      sickDirect !== null ? `${sickDirect}d sick` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return 'Configured';
}

function extractSocialSecuritySummary(
  ssRule: CountryRuleRecord | null,
  pensionRule: CountryRuleRecord | null,
): string {
  const target = ssRule ?? pensionRule;
  if (!target) return 'Not configured';
  const p = asRecord(target.payload);
  const emp = readNum(p, ['employeeRate', 'employeeContributionRate', 'employeePercent']);
  const er = readNum(p, [
    'employerRate',
    'employerContributionRate',
    'employerPercent',
    'superannuationRate',
    'sgRate',
  ]);
  const parts: string[] = [];
  if (emp !== null) parts.push(`EE ${emp}%`);
  if (er !== null) parts.push(`ER ${er}%`);
  return parts.length > 0 ? parts.join(' / ') : 'Configured';
}

function formatShortDate(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function countryStatusTone(status: CountryStatus): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'draft':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'retired':
      return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
  }
}

export function StatutoryBaselinesPage() {
  const [rows, setRows] = useState<EnrichedJurisdiction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CountryStatus>('all');
  const [activeTab, setActiveTab] = useState<MatrixTab>('matrix');
  const [inspected, setInspected] = useState<EnrichedJurisdiction | null>(null);

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const countries = await listCountries();
      const enriched = await Promise.all(
        countries.map(async (summary): Promise<EnrichedJurisdiction> => {
          const [configRes, statusRes] = await Promise.allSettled([
            getCountryConfiguration(summary.id),
            getCountryConfigStatus(summary.id),
          ]);
          return {
            summary,
            config: configRes.status === 'fulfilled' ? configRes.value : null,
            configStatus:
              statusRes.status === 'fulfilled'
                ? statusRes.value
                : configRes.status === 'fulfilled'
                  ? (configRes.value.configStatus ?? null)
                  : null,
          };
        }),
      );
      setRows(enriched);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load cross-jurisdiction statutory baselines.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatrix();
  }, [loadMatrix]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter(({ summary }) => {
      if (statusFilter !== 'all' && summary.status !== statusFilter) return false;
      if (!q) return true;
      return (
        summary.name.toLowerCase().includes(q) ||
        summary.isoCode.toLowerCase().includes(q) ||
        summary.currency.toLowerCase().includes(q)
      );
    });
  }, [rows, searchQuery, statusFilter]);

  const kpis = useMemo(() => {
    const total = rows.length;
    const active = rows.filter((r) => r.summary.status === 'active').length;
    const ready = rows.filter(
      (r) =>
        r.configStatus?.isReadyForActivation ??
        r.summary.configStatus?.isReadyForActivation ??
        false,
    ).length;
    let publishedRules = 0;
    let totalRules = 0;
    let totalTaxBrackets = 0;
    for (const r of rows) {
      const rules = r.config?.rules ?? [];
      totalRules += rules.length;
      publishedRules += rules.filter((rule) => rule.status === 'published').length;
      totalTaxBrackets += r.config?.taxBrackets?.length ?? 0;
    }
    return {
      total,
      active,
      ready,
      publishedRules,
      totalRules,
      totalTaxBrackets,
    };
  }, [rows]);

  const handleOpenCountryEngine = (countryId: string) => {
    const target = getPlatformViewPath('country-compliance', { countryId });
    window.history.pushState(null, '', target);
    window.dispatchEvent(
      new CustomEvent(PLATFORM_NAVIGATE_EVENT, { detail: { view: 'country-compliance' } }),
    );
  };

  const handleExportCsv = () => {
    const headers = [
      'ISO',
      'Country',
      'Status',
      'Currency',
      'Pay Frequency',
      'Working Hours',
      'Overtime',
      'Leave Minimums',
      'Social Security / Pension',
      'Tax Brackets',
      'States',
      'Activation Ready',
    ];
    const lines = filteredRows.map(({ summary, config, configStatus }) => {
      const rules = config?.rules ?? [];
      const wh = extractWorkingHoursSummary(pickActiveRule(rules, 'working_hours'));
      const ot = extractOvertimeSummary(pickActiveRule(rules, 'ot'));
      const lv = extractLeaveSummary(pickActiveRule(rules, 'leave'));
      const ss = extractSocialSecuritySummary(
        pickActiveRule(rules, 'social_security'),
        pickActiveRule(rules, 'pension'),
      );
      const brackets = config?.taxBrackets?.length ?? 0;
      const states = config?.states?.length ?? summary.statesCount ?? 0;
      const ready =
        configStatus?.isReadyForActivation ??
        summary.configStatus?.isReadyForActivation ??
        false;
      return [
        summary.isoCode,
        summary.name,
        summary.status,
        summary.currency,
        summary.defaultPayFrequency,
        wh,
        ot,
        lv,
        ss,
        String(brackets),
        String(states),
        ready ? 'Yes' : 'No',
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `statutory-baselines-matrix-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <FileCheck2 className="h-3.5 w-3.5" />
            Cross-Jurisdiction Labor Compliance Matrix
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">
            Statutory Baselines
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Live comparison of working hours, overtime multipliers, leave minimums, tax brackets, and social security baselines across all configured jurisdictions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || filteredRows.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void loadMatrix()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Matrix
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Configured Jurisdictions</span>
            <Globe className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{kpis.total}</div>
          <div className="mt-1 text-xs text-slate-400">
            <span className="text-emerald-300 font-medium">{kpis.active}</span> active in production
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Activation Readiness</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {kpis.ready} / {kpis.total}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            All required statutory domains verified
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Published Rule Versions</span>
            <Layers className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{kpis.publishedRules}</div>
          <div className="mt-1 text-xs text-slate-400">
            Out of {kpis.totalRules} effective-dated rules
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Tax Bracket Schedules</span>
            <Scale className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{kpis.totalTaxBrackets}</div>
          <div className="mt-1 text-xs text-slate-400">
            Progressive / statutory bracket sets
          </div>
        </div>
      </div>

      {/* Filter & Domain Focus Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-900/60 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'matrix', label: 'Full Matrix' },
              { id: 'working_ot', label: 'Working Hours & OT' },
              { id: 'leave', label: 'Statutory Leave' },
              { id: 'tax_social', label: 'Tax & Social Security' },
            ] as { id: MatrixTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter country, ISO, currency..."
              className="w-56 rounded-xl border border-white/10 bg-slate-950/70 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/50 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CountryStatus)}
            aria-label="Filter by country status"
            className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 focus:border-amber-500/50 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="retired">Retired</option>
          </select>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Matrix Table */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70">
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
            Loading statutory rules across jurisdictions...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            No jurisdictions match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-slate-950/50 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Jurisdiction</th>
                  {(activeTab === 'matrix' || activeTab === 'working_ot') && (
                    <>
                      <th className="px-4 py-3 font-semibold">Working Hours</th>
                      <th className="px-4 py-3 font-semibold">Overtime Baseline</th>
                    </>
                  )}
                  {(activeTab === 'matrix' || activeTab === 'leave') && (
                    <th className="px-4 py-3 font-semibold">Statutory Leave</th>
                  )}
                  {(activeTab === 'matrix' || activeTab === 'tax_social') && (
                    <>
                      <th className="px-4 py-3 font-semibold">Tax Brackets</th>
                      <th className="px-4 py-3 font-semibold">Social Security / Pension</th>
                    </>
                  )}
                  {activeTab === 'matrix' && (
                    <th className="px-4 py-3 font-semibold">Readiness</th>
                  )}
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredRows.map((item) => {
                  const { summary, config, configStatus } = item;
                  const rules = config?.rules ?? [];
                  const whRule = pickActiveRule(rules, 'working_hours');
                  const otRule = pickActiveRule(rules, 'ot');
                  const leaveRule = pickActiveRule(rules, 'leave');
                  const ssRule = pickActiveRule(rules, 'social_security');
                  const pensionRule = pickActiveRule(rules, 'pension');

                  const isReady =
                    configStatus?.isReadyForActivation ??
                    summary.configStatus?.isReadyForActivation ??
                    false;
                  const missing =
                    configStatus?.missingCategories ??
                    summary.configStatus?.missingCategories ??
                    [];

                  return (
                    <tr key={summary.id} className="transition hover:bg-white/[0.03]">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-800 font-mono text-[11px] font-bold text-amber-300">
                            {summary.isoCode}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white">{summary.name}</span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${countryStatusTone(summary.status)}`}
                              >
                                {summary.status}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              {summary.currency} · {summary.defaultPayFrequency} · {summary.statesCount ?? config?.states?.length ?? 0} states
                            </div>
                          </div>
                        </div>
                      </td>

                      {(activeTab === 'matrix' || activeTab === 'working_ot') && (
                        <>
                          <td className="px-4 py-3.5 text-slate-200">
                            <div>{extractWorkingHoursSummary(whRule)}</div>
                            {whRule && (
                              <div className="mt-0.5 text-[10px] text-slate-500">
                                Eff. {formatShortDate(whRule.effectiveFrom)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-200">
                            <div>{extractOvertimeSummary(otRule)}</div>
                            {otRule && (
                              <div className="mt-0.5 text-[10px] text-slate-500">
                                v{otRule.version ?? 1} · {otRule.status ?? 'published'}
                              </div>
                            )}
                          </td>
                        </>
                      )}

                      {(activeTab === 'matrix' || activeTab === 'leave') && (
                        <td className="px-4 py-3.5 text-slate-200">
                          <div>{extractLeaveSummary(leaveRule)}</div>
                          {leaveRule && (
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              Eff. {formatShortDate(leaveRule.effectiveFrom)}
                            </div>
                          )}
                        </td>
                      )}

                      {(activeTab === 'matrix' || activeTab === 'tax_social') && (
                        <>
                          <td className="px-4 py-3.5 text-slate-200">
                            {(config?.taxBrackets?.length ?? 0) > 0 ? (
                              <span>{config?.taxBrackets.length} bracket set(s)</span>
                            ) : (
                              <span className="text-slate-500">None</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-200">
                            <div>{extractSocialSecuritySummary(ssRule, pensionRule)}</div>
                            {(ssRule ?? pensionRule) && (
                              <div className="mt-0.5 text-[10px] text-slate-500">
                                {(ssRule ?? pensionRule)?.ruleType === 'pension' ? 'Pension/Super' : 'Social Security'}
                              </div>
                            )}
                          </td>
                        </>
                      )}

                      {activeTab === 'matrix' && (
                        <td className="px-4 py-3.5">
                          {isReady ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Ready
                            </span>
                          ) : (
                            <span
                              title={missing.join(', ')}
                              className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300"
                            >
                              <Clock className="h-3 w-3" />
                              Missing {missing.length}
                            </span>
                          )}
                        </td>
                      )}

                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspected(item)}
                            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/10"
                          >
                            Inspect Rules
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenCountryEngine(summary.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/20"
                          >
                            Edit
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inspection Modal */}
      {inspected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <h2 className="text-base font-bold text-white">
                    {inspected.summary.name} ({inspected.summary.isoCode}) — Statutory Rule Baselines
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  Currency: {inspected.summary.currency} · Default Pay Frequency: {inspected.summary.defaultPayFrequency} · {inspected.config?.rules.length ?? 0} rule record(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                aria-label="Close inspection modal"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {(inspected.config?.rules ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
                  No statutory rule versions recorded for this jurisdiction yet.
                </div>
              ) : (
                (inspected.config?.rules ?? []).map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-white/10 bg-slate-950/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white text-xs">
                          {RULE_DOMAIN_LABELS[rule.ruleType] ?? rule.ruleType}
                        </span>
                        <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                          v{rule.version ?? 1}
                        </span>
                        {rule.status && (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            {rule.status}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        Effective {formatShortDate(rule.effectiveFrom)}
                        {rule.effectiveTo ? ` → ${formatShortDate(rule.effectiveTo)}` : ' → Present'}
                      </span>
                    </div>

                    {rule.sourceReference && (
                      <div className="mt-1.5 text-[11px] text-slate-400">
                        Source: <span className="text-slate-300">{rule.sourceReference}</span>
                      </div>
                    )}

                    <pre className="mt-2.5 max-h-48 overflow-auto rounded-lg border border-white/5 bg-slate-900/90 p-3 font-mono text-[11px] text-slate-300">
                      {JSON.stringify(rule.payload, null, 2)}
                    </pre>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 bg-slate-950/40 px-6 py-3">
              <button
                type="button"
                onClick={() => {
                  const id = inspected.summary.id;
                  setInspected(null);
                  handleOpenCountryEngine(id);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                Open in Country Rules Engine
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setInspected(null)}
                className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
