import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock3,
  Cloud,
  Copy,
  Database,
  HardDrive,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import type {
  CountrySummary,
  PlatformIsolationModuleDefault,
  PlatformTenantIsolationItem,
  PlatformTenantIsolationMetrics,
  TenantIsolationBackupStatus,
  TenantIsolationVerifyResponse,
} from '@hrm/shared-types';
import { Toggle } from '@/components/ui/Toggle';
import { Modal } from '@/components/ui/Modal';
import { usePlatformTenant } from '@/context/PlatformTenantContext';
import { listCountries } from '@/lib/platform-countries-api';
import {
  getPlatformIsolationOverview,
  updatePlatformProvisioningDefaults,
  verifyTenantIsolation,
} from '@/lib/platform-isolation-api';

type View = 'Provisioning Defaults' | 'Isolation Status';

function StatusBadge({ status }: { status: TenantIsolationBackupStatus }) {
  const tone =
    status === 'Healthy'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
      : status === 'Delayed'
        ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
        : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${tone}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === 'Healthy'
            ? 'bg-emerald-500'
            : status === 'Delayed'
              ? 'bg-red-500'
              : 'bg-amber-500'
        }`}
      />
      {status}
    </span>
  );
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300">
          {icon}
        </div>
        <div>
          <div className="text-xl font-extrabold">{value}</div>
          <div className="text-[11px] text-slate-500">{label}</div>
        </div>
      </div>
    </div>
  );
}

function CopyField({
  icon,
  label,
  value,
  onCopy,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  onCopy: (value: string) => void;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-950/40">
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        {icon}
        {label}
      </div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate text-[11px] text-slate-700 dark:text-slate-300">
          {value}
        </code>
        <button
          type="button"
          onClick={() => onCopy(value)}
          title={`Copy ${label}`}
          className="text-slate-400 hover:text-indigo-600"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'No completed backup yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString();
}

export function TenantIsolationPage() {
  const { selectedTenant, setSelectedTenant } = usePlatformTenant();
  const [view, setView] = useState<View>('Provisioning Defaults');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<PlatformTenantIsolationMetrics>({
    totalTenants: 0,
    isolatedTenants: 0,
    regionCount: 0,
    encryptedPercent: 100,
    lastBackupSuccessRate: null,
  });
  const [tenants, setTenants] = useState<PlatformTenantIsolationItem[]>([]);
  const [countries, setCountries] = useState<CountrySummary[]>([]);

  // Provisioning defaults state
  const [moduleList, setModuleList] = useState<PlatformIsolationModuleDefault[]>([]);
  const [modulesMap, setModulesMap] = useState<Record<string, boolean>>({});
  const [countryCode, setCountryCode] = useState('BD');
  const [trialLength, setTrialLength] = useState(21);
  const [dataRegion, setDataRegion] = useState('Auto-select from country');
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [saved, setSaved] = useState(false);

  // Filter & inspect state
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All regions');
  const [selected, setSelected] = useState<PlatformTenantIsolationItem | null>(null);
  const [copied, setCopied] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] =
    useState<TenantIsolationVerifyResponse | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, countryRows] = await Promise.all([
        getPlatformIsolationOverview(),
        listCountries().catch(() => [] as CountrySummary[]),
      ]);
      setMetrics(overview.metrics);
      setTenants(overview.tenants);
      setCountries(countryRows);

      setModuleList(overview.defaults.modules);
      setModulesMap(
        Object.fromEntries(
          overview.defaults.modules.map((m) => [m.key, m.enabled]),
        ),
      );
      setCountryCode(overview.defaults.defaultCountryCode);
      setDataRegion(overview.defaults.defaultDataRegion);
      setTrialLength(overview.defaults.defaultTrialDays);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load tenant isolation overview',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const distinctRegions = useMemo(() => {
    const set = new Set(tenants.map((t) => t.region));
    return Array.from(set).sort();
  }, [tenants]);

  const filtered = useMemo(
    () =>
      tenants.filter((tenant) => {
        if (selectedTenant && tenant.id !== selectedTenant.id) {
          return false;
        }
        const hay = `${tenant.name} ${tenant.id} ${tenant.subdomain} ${tenant.region}`.toLowerCase();
        const matchesSearch = hay.includes(search.trim().toLowerCase());
        const matchesRegion =
          regionFilter === 'All regions' || tenant.region === regionFilter;
        return matchesSearch && matchesRegion;
      }),
    [tenants, search, regionFilter, selectedTenant],
  );

  const handleCopy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopied(value);
    window.setTimeout(() => setCopied(''), 1500);
  };

  const handleSaveDefaults = async () => {
    setSavingDefaults(true);
    setError(null);
    setSaved(false);
    try {
      const enabledModules = moduleList
        .filter((m) => m.required || modulesMap[m.key])
        .map((m) => m.key);
      const updated = await updatePlatformProvisioningDefaults({
        defaultCountryCode: countryCode,
        defaultDataRegion: dataRegion,
        defaultTrialDays: trialLength,
        enabledModules,
      });
      setModuleList(updated.modules);
      setModulesMap(
        Object.fromEntries(updated.modules.map((m) => [m.key, m.enabled])),
      );
      setCountryCode(updated.defaultCountryCode);
      setDataRegion(updated.defaultDataRegion);
      setTrialLength(updated.defaultTrialDays);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save provisioning defaults',
      );
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleInspect = (tenant: PlatformTenantIsolationItem) => {
    setSelected(tenant);
    setVerifyResult(null);
  };

  const handleRunVerification = async () => {
    if (!selected) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await verifyTenantIsolation(selected.id);
      setVerifyResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Verification check failed',
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-300">
            <LockKeyhole className="h-4 w-4" /> TENANT SECURITY BOUNDARY
          </div>
          <h1 className="text-2xl font-extrabold">
            Tenant Isolation &amp; Provisioning
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Control new-workspace defaults and verify tenant-level data boundaries.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4" /> Tenant isolation enforced
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tenant Context Filter Banner */}
      {selectedTenant && (
        <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs uppercase font-extrabold tracking-wider text-amber-400">
                  Tenant Scope Active:
                </span>
                <span className="text-sm font-bold text-white">
                  {selectedTenant.name}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold border bg-purple-500/20 text-purple-300 border-purple-500/30">
                  Plan: {selectedTenant.plan}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold border bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
                  Status: {selectedTenant.status}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                <span>
                  Filtered to subdomain: {selectedTenant.subdomain}
                </span>
                <span>·</span>
                <span className="text-amber-300 font-medium">
                  Business payroll/employee data strictly isolated
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedTenant(null)}
            className="h-8 px-3 rounded-lg border border-slate-700 hover:border-slate-600 text-xs text-slate-300 hover:text-white transition-colors self-start sm:self-center"
          >
            Clear Filter
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Isolated tenants"
          value={loading ? '—' : `${metrics.isolatedTenants} / ${metrics.totalTenants}`}
          icon={<Database className="h-4 w-4" />}
        />
        <Metric
          label="Active residency regions"
          value={loading ? '—' : `${metrics.regionCount} region${metrics.regionCount === 1 ? '' : 's'}`}
          icon={<Server className="h-4 w-4" />}
        />
        <Metric
          label="Encrypted field & object scope"
          value={loading ? '—' : `${metrics.encryptedPercent}%`}
          icon={<KeyRound className="h-4 w-4" />}
        />
        <Metric
          label="Platform backup success"
          value={
            loading
              ? '—'
              : metrics.lastBackupSuccessRate !== null
                ? `${metrics.lastBackupSuccessRate}%`
                : 'No runs yet'
          }
          icon={<Cloud className="h-4 w-4" />}
        />
      </div>

      <div className="border-b border-slate-200 dark:border-slate-800">
        <div className="flex">
          {(['Provisioning Defaults', 'Isolation Status'] as View[]).map(
            (item) => (
              <button
                key={item}
                onClick={() => setView(item)}
                className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold ${
                  view === item
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-300'
                    : 'border-transparent text-slate-500'
                }`}
              >
                {item === 'Provisioning Defaults' ? (
                  <Settings2 className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {item}
              </button>
            ),
          )}
        </div>
      </div>

      {view === 'Provisioning Defaults' && (
        <div className="grid gap-5 xl:grid-cols-3">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
            <div className="border-b border-slate-200 p-5 dark:border-slate-800">
              <h2 className="font-bold">Default module entitlement</h2>
              <p className="mt-1 text-xs text-slate-500">
                Modules enabled automatically when a new tenant workspace is provisioned.
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <div className="p-6 text-sm text-slate-500">
                  Loading module defaults...
                </div>
              ) : (
                moduleList.map((module) => (
                  <div
                    key={module.key}
                    className="flex items-center gap-4 px-5 py-4"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        modulesMap[module.key]
                          ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <div className="text-sm font-bold">{module.name}</div>
                        {module.required && (
                          <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500 dark:border-slate-700">
                            Required
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {module.description}
                      </p>
                    </div>
                    <Toggle
                      checked={Boolean(modulesMap[module.key])}
                      onChange={(checked) =>
                        !module.required &&
                        setModulesMap((prev) => ({
                          ...prev,
                          [module.key]: checked,
                        }))
                      }
                    />
                  </div>
                ))
              )}
            </div>
          </section>

          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-bold">Workspace defaults</h2>
              <p className="mt-1 text-xs text-slate-500">
                Applied before a company admin first signs in.
              </p>
              <div className="mt-5 space-y-4">
                <div>
                  <label className="text-xs font-bold">Default country</label>
                  <select
                    value={countryCode}
                    onChange={(event) => setCountryCode(event.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  >
                    {countries.length > 0 ? (
                      countries.map((c) => (
                        <option key={c.isoCode} value={c.isoCode}>
                          {c.name} ({c.isoCode})
                        </option>
                      ))
                    ) : (
                      <option value={countryCode}>{countryCode}</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold">Default data region</label>
                  <select
                    value={dataRegion}
                    onChange={(event) => setDataRegion(event.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Auto-select from country">
                      Auto-select from country
                    </option>
                    <option value="AP Southeast · Singapore">
                      AP Southeast · Singapore
                    </option>
                    <option value="AP Southeast · Sydney">
                      AP Southeast · Sydney
                    </option>
                    <option value="US East · N. Virginia">
                      US East · N. Virginia
                    </option>
                    <option value="EU Central · Frankfurt">
                      EU Central · Frankfurt
                    </option>
                    <option value="EU West · London">EU West · London</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold">
                      Default trial length
                    </label>
                    <span className="font-mono text-xs font-bold text-indigo-600">
                      {trialLength} days
                    </span>
                  </div>
                  <input
                    aria-label="Default trial length"
                    type="range"
                    min={7}
                    max={60}
                    step={1}
                    value={trialLength}
                    onChange={(event) =>
                      setTrialLength(Number(event.target.value))
                    }
                    className="mt-3 w-full accent-indigo-600"
                  />
                  <div className="mt-1 flex justify-between text-[9px] text-slate-400">
                    <span>7 days</span>
                    <span>60 days</span>
                  </div>
                </div>
              </div>
            </section>
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-xs text-orange-800 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200">
              <div className="flex gap-2">
                <LockKeyhole className="h-4 w-4 shrink-0" />
                <p>
                  Data region is immutable after tenant creation. Changing this default never migrates existing tenants.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveDefaults}
              disabled={loading || savingDefaults}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-lg shadow-indigo-900/15 hover:bg-indigo-500 disabled:opacity-60"
            >
              {saved ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Settings2 className="h-4 w-4" />
              )}
              {savingDefaults
                ? 'Saving defaults...'
                : saved
                  ? 'Defaults saved'
                  : 'Save provisioning defaults'}
            </button>
          </div>
        </div>
      )}

      {view === 'Isolation Status' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 md:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search tenant, subdomain, ID or region..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-transparent pl-9 pr-4 text-sm focus:border-indigo-400 focus:outline-none dark:border-slate-700"
              />
            </div>
            <select
              value={regionFilter}
              onChange={(event) => setRegionFilter(event.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="All regions">All regions</option>
              {distinctRegions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-slate-950/50">
                <tr>
                  <th className="px-5 py-3">Tenant</th>
                  <th className="px-4 py-3">Database Scope</th>
                  <th className="px-4 py-3">Storage Prefix</th>
                  <th className="px-4 py-3">Region</th>
                  <th className="px-4 py-3">Backup</th>
                  <th className="px-4 py-3">Last Snapshot</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((tenant) => (
                  <tr
                    key={tenant.id}
                    className="hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-[10px] font-extrabold text-white">
                          {tenant.initials}
                        </div>
                        <div>
                          <div className="text-sm font-bold">{tenant.name}</div>
                          <code className="text-[10px] text-slate-500">
                            {tenant.subdomain} · {tenant.id.slice(0, 8)}…
                          </code>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <code className="text-[11px] text-slate-600 dark:text-slate-300">
                        {tenant.databaseScope}
                      </code>
                    </td>
                    <td className="max-w-56 px-4 py-4">
                      <code className="block truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {tenant.storagePrefix}
                      </code>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-500">
                      {tenant.region}
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={tenant.backupStatus} />
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-500">
                      {formatDateTime(tenant.lastBackupAt)}
                    </td>
                    <td className="px-4 py-4">
                      <button
                        type="button"
                        onClick={() => handleInspect(tenant)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!loading && filtered.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-500">
              No tenant isolation records match this search.
            </div>
          )}
        </section>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.name} · Isolation details` : ''}
        description="Read-only infrastructure identifiers from the control plane."
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-bold text-white"
          >
            Done
          </button>
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <div>
                  <div className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                    Tenant boundary active
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    Database row scoping, object prefix, and {selected.encryptionAlgorithm} encryption active.
                  </div>
                </div>
              </div>
              <StatusBadge status={selected.backupStatus} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <CopyField
                icon={<Database className="h-3 w-3" />}
                label="Database scope"
                value={selected.databaseScope}
                onCopy={handleCopy}
              />
              <CopyField
                icon={<HardDrive className="h-3 w-3" />}
                label="Storage prefix"
                value={selected.storagePrefix}
                onCopy={handleCopy}
              />
              <CopyField
                icon={<KeyRound className="h-3 w-3" />}
                label="Encryption"
                value={selected.encryptionAlgorithm}
                onCopy={handleCopy}
              />
              <CopyField
                icon={<LockKeyhole className="h-3 w-3" />}
                label="Tenant UUID"
                value={selected.id}
                onCopy={handleCopy}
              />
            </div>

            {copied && (
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600">
                <Check className="h-4 w-4" /> Identifier copied to clipboard
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ['Residency region', selected.region],
                ['Companies / Employees', `${selected.companiesCount} / ${selected.employeesCount}`],
                ['Last backup', formatDateTime(selected.lastBackupAt)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50"
                >
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    {label}
                  </div>
                  <div className="mt-1 text-xs font-bold">{value}</div>
                </div>
              ))}
            </div>

            {verifyResult && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                  <span>Live Verification Result</span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(verifyResult.verifiedAt).toLocaleTimeString()}
                  </span>
                </div>
                {verifyResult.checks.map((chk) => (
                  <div
                    key={chk.name}
                    className="flex items-start gap-2 text-xs"
                  >
                    {chk.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold">{chk.name}</div>
                      <div className="text-slate-500">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleRunVerification}
              disabled={verifying}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-bold hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${verifying ? 'animate-spin' : ''}`}
              />
              {verifying
                ? 'Running isolation checks...'
                : 'Re-run isolation verification'}
            </button>
            <div className="flex items-start gap-2 text-[11px] text-slate-500">
              <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Isolation checks query live tenant scoping counts, object prefix boundaries, and runtime encryption configuration.
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
