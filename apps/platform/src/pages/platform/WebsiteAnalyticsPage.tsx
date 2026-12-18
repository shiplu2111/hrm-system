import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Eye,
  Globe2,
  Laptop,
  MousePointerClick,
  RefreshCw,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  WebsiteAnalyticsOverviewResponse,
  WebsiteAnalyticsRange,
} from '@hrm/shared-types';
import { getWebsiteAnalyticsOverview } from '@/lib/platform-analytics-api';

const RANGE_OPTIONS: Array<{ value: WebsiteAnalyticsRange; label: string }> = [
  { value: '24h', label: 'Last 24h' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
];

const COUNTRY_NAMES: Record<string, string> = {
  BD: 'Bangladesh',
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  IN: 'India',
  SG: 'Singapore',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  DE: 'Germany',
  FR: 'France',
  NL: 'Netherlands',
  MY: 'Malaysia',
  ID: 'Indonesia',
  PK: 'Pakistan',
  JP: 'Japan',
  XX: 'Local / Unknown',
};

function countryFlag(code: string): string {
  const upper = (code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX') return '🌐';
  return String.fromCodePoint(
    ...upper.split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

function DeviceIcon({ type }: { type: string }) {
  if (type === 'mobile') return <Smartphone className="w-4 h-4 text-indigo-500" />;
  if (type === 'tablet') return <Tablet className="w-4 h-4 text-amber-500" />;
  return <Laptop className="w-4 h-4 text-emerald-500" />;
}

export function WebsiteAnalyticsPage() {
  const [range, setRange] = useState<WebsiteAnalyticsRange>('7d');
  const [data, setData] = useState<WebsiteAnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (selectedRange: WebsiteAnalyticsRange) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getWebsiteAnalyticsOverview(selectedRange);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load website analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(range);
  }, [range, loadAnalytics]);

  const maxDailyViews = useMemo(() => {
    if (!data?.timeseries?.length) return 1;
    return Math.max(1, ...data.timeseries.map((d) => d.pageViews));
  }, [data]);

  const summary = data?.summary ?? {
    uniqueVisitors: 0,
    totalSessions: 0,
    totalPageViews: 0,
    avgDurationSec: 0,
    bounceRatePercent: 0,
    liveVisitorsLast5m: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Website Traffic &amp; Visitor Analytics
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {summary.liveVisitorsLast5m} live (5m)
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Cookieless, zero-overhead telemetry from monohr.io — unique visitors, countries, active time on page &amp; referrers.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRange(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  range === opt.value
                    ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAnalytics(range)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Unique Visitors</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.uniqueVisitors.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Daily anonymized SHA-256</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Page Views</span>
            <Eye className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.totalPageViews.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Bot traffic filtered</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Avg. Time on Page</span>
            <Clock className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {formatDuration(summary.avgDurationSec)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Active foreground time</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Sessions</span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.totalSessions.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Browser tab sessions</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Bounce Rate</span>
            <MousePointerClick className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.bounceRatePercent}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Single-page &lt; 10s visits</div>
        </div>
      </div>

      {/* Daily Trend Chart */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Daily Visitors &amp; Page Views
            </h2>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> Unique Visitors
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-300 dark:bg-sky-700" /> Page Views
            </span>
          </div>
        </div>

        {!data?.timeseries?.length ? (
          <div className="h-44 flex items-center justify-center text-xs text-slate-400">
            {loading ? 'Loading chart...' : 'No visits recorded in this period yet.'}
          </div>
        ) : (
          <div className="h-48 flex items-end gap-2 pt-6 overflow-x-auto">
            {data.timeseries.map((point) => {
              const viewHeightPct = Math.max(6, Math.round((point.pageViews / maxDailyViews) * 100));
              const visitorHeightPct = Math.max(
                4,
                Math.round((point.uniqueVisitors / maxDailyViews) * 100),
              );
              return (
                <div
                  key={point.date}
                  className="flex-1 min-w-[36px] flex flex-col items-center gap-1.5 group"
                  title={`${point.date}: ${point.uniqueVisitors} unique visitors, ${point.pageViews} views, avg ${formatDuration(point.avgDurationSec)}`}
                >
                  <div className="w-full h-36 flex items-end justify-center gap-1">
                    <div
                      className="w-3 rounded-t bg-indigo-500 transition-all group-hover:bg-indigo-400"
                      style={{ height: `${visitorHeightPct}%` }}
                    />
                    <div
                      className="w-3 rounded-t bg-sky-300 dark:bg-sky-700 transition-all group-hover:bg-sky-400"
                      style={{ height: `${viewHeightPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {point.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Countries & Top Pages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Countries */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Globe2 className="w-4 h-4 text-emerald-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Visitors by Country
            </h2>
          </div>

          {!data?.countries?.length ? (
            <p className="text-xs text-slate-400 py-8 text-center">No country data yet.</p>
          ) : (
            <div className="space-y-3">
              {data.countries.map((c) => (
                <div key={c.countryCode} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <span>{countryFlag(c.countryCode)}</span>
                      <span>{COUNTRY_NAMES[c.countryCode] || c.countryCode}</span>
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      <strong className="text-slate-900 dark:text-white">{c.uniqueVisitors}</strong>{' '}
                      visitors · {c.pageViews} views · {formatDuration(c.avgDurationSec)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.max(4, c.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Pages */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-sky-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Top Pages &amp; Time Spent
            </h2>
          </div>

          {!data?.topPages?.length ? (
            <p className="text-xs text-slate-400 py-8 text-center">No page views recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="pb-2 font-semibold">Page</th>
                    <th className="pb-2 font-semibold text-right">Visitors</th>
                    <th className="pb-2 font-semibold text-right">Views</th>
                    <th className="pb-2 font-semibold text-right">Avg. Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {data.topPages.map((p) => (
                    <tr key={p.path}>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate max-w-[220px]">
                        {p.path}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                        {p.uniqueVisitors}
                      </td>
                      <td className="py-2.5 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                        {p.pageViews}
                      </td>
                      <td className="py-2.5 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatDuration(p.avgDurationSec)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Referrers, Devices, Browsers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            Traffic Sources / Referrers
          </h3>
          {!data?.referrers?.length ? (
            <p className="text-xs text-slate-400">No referrer data yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.referrers.map((r) => (
                <div key={r.source} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-[180px]">
                    {r.source}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {r.uniqueVisitors} visitors
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Devices</h3>
          {!data?.devices?.length ? (
            <p className="text-xs text-slate-400">No device data yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.devices.map((d) => (
                <div key={d.deviceType} className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 font-medium capitalize text-slate-700 dark:text-slate-200">
                    <DeviceIcon type={d.deviceType} />
                    {d.deviceType}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {d.uniqueVisitors} ({d.sharePercent}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Browsers</h3>
          {!data?.browsers?.length ? (
            <p className="text-xs text-slate-400">No browser data yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.browsers.map((b) => (
                <div key={b.browser} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {b.browser}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {b.uniqueVisitors} ({b.sharePercent}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
