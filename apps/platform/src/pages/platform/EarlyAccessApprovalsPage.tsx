import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  PlatformEarlyAccessCounts,
  PlatformEarlyAccessRequestView,
} from '@hrm/shared-types';
import { usePermissions } from '@/hooks/usePermission';
import {
  approveEarlyAccessRequest,
  listEarlyAccessRequests,
  rejectEarlyAccessRequest,
} from '@/lib/platform-early-access-api';

type FilterTab = 'pending_approval' | 'provisioned' | 'rejected' | 'pending' | 'failed' | 'all';

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  pending_approval: {
    label: 'Pending Approval',
    cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
  },
  provisioned: {
    label: 'Approved & Live',
    cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
  },
  rejected: {
    label: 'Rejected',
    cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
  },
  pending: {
    label: 'Email Unverified',
    cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
  },
  provisioning: {
    label: 'Provisioning',
    cls: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
  },
  failed: {
    label: 'Provisioning Failed',
    cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
  },
  expired: {
    label: 'Expired',
    cls: 'bg-slate-500/10 text-slate-500 border-slate-500/20',
  },
};

export function EarlyAccessApprovalsPage() {
  const { can } = usePermissions();
  const canApprove = can('tenant', 'create');
  const canReject = can('tenant', 'edit');

  const [statusFilter, setStatusFilter] = useState<FilterTab>('pending_approval');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<PlatformEarlyAccessRequestView[]>([]);
  const [counts, setCounts] = useState<PlatformEarlyAccessCounts>({
    pendingApproval: 0,
    provisioned: 0,
    rejected: 0,
    unverified: 0,
    failed: 0,
  });
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Approve Modal State
  const [approveTarget, setApproveTarget] = useState<PlatformEarlyAccessRequestView | null>(null);
  const [pilotDays, setPilotDays] = useState<number>(90);
  const [approveNotes, setApproveNotes] = useState('');
  const [submittingApprove, setSubmittingApprove] = useState(false);

  // Reject Modal State
  const [rejectTarget, setRejectTarget] = useState<PlatformEarlyAccessRequestView | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectNotes, setRejectNotes] = useState('');
  const [submittingReject, setSubmittingReject] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadQueue = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await listEarlyAccessRequests({
        status: statusFilter,
        search: debouncedSearch,
        page,
        pageSize: 20,
      });
      setItems(res.items);
      setCounts(res.counts);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load Early Access approvals queue.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, statusFilter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    try {
      setSubmittingApprove(true);
      setErrorMsg(null);
      const res = await approveEarlyAccessRequest(approveTarget.id, {
        trialDays: pilotDays,
        adminNotes: approveNotes.trim() || undefined,
      });
      setApproveTarget(null);
      setApproveNotes('');
      setSuccessBanner(
        `Approved "${res.request.companyName}" (${res.trialDays}-day pilot provisioned). Login URL: ${res.loginUrl}${res.welcomeEmailSent ? ' — welcome email dispatched.' : ''}`,
      );
      await loadQueue();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to approve Early Access request.');
    } finally {
      setSubmittingApprove(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setErrorMsg('Please enter a rejection reason.');
      return;
    }
    try {
      setSubmittingReject(true);
      setErrorMsg(null);
      const res = await rejectEarlyAccessRequest(rejectTarget.id, {
        reason: rejectReason.trim(),
        adminNotes: rejectNotes.trim() || undefined,
      });
      setRejectTarget(null);
      setRejectReason('');
      setRejectNotes('');
      setSuccessBanner(
        `Rejected Early Access application for "${res.companyName}" and notified applicant.`,
      );
      await loadQueue();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reject Early Access request.');
    } finally {
      setSubmittingReject(false);
    }
  };

  const tabs: Array<{ key: FilterTab; label: string; count?: number }> = [
    { key: 'pending_approval', label: 'Pending Approval', count: counts.pendingApproval },
    { key: 'provisioned', label: 'Approved & Live', count: counts.provisioned },
    { key: 'rejected', label: 'Rejected', count: counts.rejected },
    { key: 'pending', label: 'Unverified Email', count: counts.unverified },
    { key: 'failed', label: 'Failed', count: counts.failed },
    { key: 'all', label: 'All' },
  ];

  return (
    <div className="space-y-6" data-testid="platform-early-access-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
            <span>Early Access Approvals</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Review verified company registrations and approve workspaces with a 90-day pilot and welcome email.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition shadow-sm"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400">
            <span>Awaiting Review</span>
            <Clock className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5">
            {counts.pendingApproval}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <span>Approved Pilots</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5">
            {counts.provisioned}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-600 dark:text-rose-400">
            <span>Rejected</span>
            <XCircle className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5">
            {counts.rejected}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Unverified Email</span>
            <Mail className="h-4 w-4" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5">
            {counts.unverified}
          </p>
        </div>
      </div>

      {/* Feedback Banners */}
      {successBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-xs font-semibold text-rose-800 dark:text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-600 hover:text-rose-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar & Search */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusFilter(tab.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                statusFilter === tab.key
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                    statusFilter === tab.key
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, email, subdomain..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2.5 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <span>Loading Early Access requests...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center space-y-2 px-4">
            <Building2 className="h-10 w-10 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              No requests found in this queue
            </p>
            <p className="text-xs text-slate-500">
              {statusFilter === 'pending_approval'
                ? 'All verified Early Access requests have been reviewed.'
                : 'Try switching status filters or clearing your search query.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Company &amp; Subdomain</th>
                  <th className="py-3 px-4">Country &amp; Size</th>
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Verified / Submitted</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {items.map((item) => {
                  const badge = STATUS_BADGE_MAP[item.status] ?? {
                    label: item.status,
                    cls: 'bg-slate-100 text-slate-600 border-slate-200',
                  };
                  const canActOnItem =
                    item.status === 'pending_approval' || item.status === 'failed';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {item.companyName}
                        </div>
                        <div className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                          {item.desiredSubdomain}.monohr.io
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                          <Globe className="h-3.5 w-3.5 text-slate-400" />
                          <span>{item.countryCode}</span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                          <Users className="h-3 w-3" />
                          <span>{item.employeeCountBand || 'Not specified'}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.ownerName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.workEmail}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {item.rejectionReason && (
                          <p
                            className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 max-w-xs truncate"
                            title={item.rejectionReason}
                          >
                            {item.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500">
                        <div>
                          {item.verifiedAt
                            ? `Verified ${new Date(item.verifiedAt).toLocaleString()}`
                            : 'Awaiting email verification'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Submitted {new Date(item.createdAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {canActOnItem ? (
                          <div className="inline-flex items-center gap-2">
                            {canApprove && (
                              <button
                                type="button"
                                onClick={() => {
                                  setApproveTarget(item);
                                  setPilotDays(90);
                                  setApproveNotes('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition shadow-sm"
                              >
                                Approve
                              </button>
                            )}
                            {canReject && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTarget(item);
                                  setRejectReason('');
                                  setRejectNotes('');
                                }}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        ) : item.loginUrl ? (
                          <a
                            href={item.loginUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            <span>Portal</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Approve Modal */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleConfirmApprove}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Approve Early Access Request
              </h3>
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">{approveTarget.companyName}</p>
              <p className="text-slate-500">
                Subdomain: <span className="font-mono text-indigo-600">{approveTarget.desiredSubdomain}.monohr.io</span>
              </p>
              <p className="text-slate-500">
                Owner: {approveTarget.ownerName} ({approveTarget.workEmail})
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Pilot Trial Duration (Days)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={pilotDays}
                onChange={(e) => setPilotDays(Number(e.target.value) || 90)}
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Default Early Access offer grants a 90-day (3 months) free pilot.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Internal Admin Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
                placeholder="e.g. Verified BD company via onboarding call"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingApprove}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {submittingApprove && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Approve &amp; Provision Workspace</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleConfirmReject}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Reject Early Access Application
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Rejecting <strong>{rejectTarget.companyName}</strong> ({rejectTarget.workEmail}) notifies the applicant by email and records the decision in the platform audit log.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rejection Reason (Emailed to applicant) *
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain clearly why this application could not be approved..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Internal Admin Notes (Optional, private)
              </label>
              <textarea
                rows={2}
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReject}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {submittingReject && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Confirm Rejection</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
