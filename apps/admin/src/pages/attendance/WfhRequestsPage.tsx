import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  Plus,
  CheckCircle2,
  XCircle,
  Ban,
  AlertCircle,
} from 'lucide-react';
import type { WfhRequestRecord, WfhRequestStatus } from '@hrm/shared-types';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Label, Select, Textarea } from '@/components/ui/Form';
import { useCompany } from '@/context/CompanyContext';
import { useMyEmployee } from '@/components/my/useMyEmployee';
import {
  cancelEmployeeWfhRequest,
  createEmployeeWfhRequest,
  listCompanyWfhRequests,
  listEmployeeWfhRequests,
  reviewCompanyWfhRequest,
} from '@/lib/attendance-api';

const STATUS_TONE: Record<
  WfhRequestStatus,
  'warning' | 'success' | 'error' | 'neutral'
> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
  cancelled: 'neutral',
};

export function WfhRequestsPage({
  mode = 'admin',
}: {
  mode?: 'admin' | 'employee';
}) {
  const { companyId } = useCompany();
  const { employeeId } = useMyEmployee();

  const [requests, setRequests] = useState<WfhRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<WfhRequestStatus | 'all'>(
    'all',
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [applyOpen, setApplyOpen] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'employee') {
        if (!employeeId) {
          setRequests([]);
          return;
        }
        const rows = await listEmployeeWfhRequests(employeeId);
        setRequests(rows);
      } else {
        if (!companyId) return;
        const rows = await listCompanyWfhRequests(
          companyId,
          statusFilter === 'all' ? undefined : statusFilter,
        );
        setRequests(rows);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load WFH requests.',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId, employeeId, mode, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async () => {
    if (!employeeId) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createEmployeeWfhRequest(employeeId, {
        startDate,
        endDate,
        reason: reason.trim() || undefined,
      });
      setRequests((prev) => [created, ...prev]);
      setApplyOpen(false);
      setReason('');
      setNotice('Home Office / WFH request submitted for approval.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not submit WFH request.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (!employeeId) return;
    setBusyId(id);
    setError(null);
    try {
      const updated = await cancelEmployeeWfhRequest(employeeId, id);
      setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not cancel request.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReview = async (
    id: string,
    status: 'approved' | 'rejected',
  ) => {
    if (!companyId) return;
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const updated = await reviewCompanyWfhRequest(companyId, id, { status });
      setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
      setNotice(
        status === 'approved'
          ? 'WFH request approved. Employee can clock in without office geofence on these dates.'
          : 'WFH request rejected.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update WFH request.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const visibleRequests =
    mode === 'employee' && statusFilter !== 'all'
      ? requests.filter((r) => r.status === statusFilter)
      : requests;

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1200px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary flex items-center gap-2">
            <Home className="h-5 w-5 text-accent-600" />
            {mode === 'employee'
              ? 'Work From Home (Home Office)'
              : 'WFH & Remote Work Requests'}
          </h1>
          <p className="text-sm text-secondary mt-0.5">
            {mode === 'employee'
              ? 'Request Home Office days separately from leave balances. Approved dates bypass office geofence.'
              : 'Review and approve employee Home Office requests separately from leave.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as WfhRequestStatus | 'all')
            }
            className="w-36"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          {employeeId && (
            <Button
              variant="primary"
              onClick={() => {
                setError(null);
                setApplyOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Request WFH
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-error-300 bg-error-50 dark:bg-error-950/30 px-4 py-3 text-sm text-error-700 dark:text-error-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-success-300 bg-success-50 dark:bg-success-950/30 px-4 py-3 text-sm text-success-700 dark:text-success-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {mode === 'employee'
              ? 'My Home Office Requests'
              : 'Company WFH Requests'}
          </CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-base bg-[rgb(var(--bg-muted))]">
                  {mode === 'admin' && (
                    <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                      Employee
                    </th>
                  )}
                  <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                    Dates
                  </th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-secondary uppercase tracking-wider">
                    Reason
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
                {loading && (
                  <tr>
                    <td
                      colSpan={mode === 'admin' ? 5 : 4}
                      className="px-5 py-8 text-center text-xs text-muted"
                    >
                      Loading WFH requests...
                    </td>
                  </tr>
                )}
                {!loading && visibleRequests.length === 0 && (
                  <tr>
                    <td
                      colSpan={mode === 'admin' ? 5 : 4}
                      className="px-5 py-8 text-center text-xs text-muted"
                    >
                      No Home Office / WFH requests found.
                    </td>
                  </tr>
                )}
                {!loading &&
                  visibleRequests.map((req) => (
                    <tr
                      key={req.id}
                      className="hover:bg-[rgb(var(--bg-hover))] transition-colors"
                    >
                      {mode === 'admin' && (
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-primary">
                            {req.employeeName}
                          </div>
                          <div className="text-xs text-muted font-mono">
                            {req.employeeNumber}
                          </div>
                        </td>
                      )}
                      <td className="px-5 py-3.5 font-mono text-xs text-primary">
                        {req.startDate === req.endDate
                          ? req.startDate
                          : `${req.startDate} → ${req.endDate}`}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-secondary max-w-md">
                        {req.reason || '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          tone={STATUS_TONE[req.status]}
                          dot
                          className="capitalize"
                        >
                          {req.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {mode === 'admin' && req.status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busyId === req.id}
                                onClick={() =>
                                  void handleReview(req.id, 'approved')
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId === req.id}
                                onClick={() =>
                                  void handleReview(req.id, 'rejected')
                                }
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </Button>
                            </>
                          )}
                          {req.employeeId === employeeId &&
                            req.status === 'pending' && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId === req.id}
                                onClick={() => void handleCancel(req.id)}
                              >
                                <Ban className="h-3.5 w-3.5" /> Cancel
                              </Button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <Modal
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        title="Request Home Office / WFH"
        description="Once approved, you can clock in from home without office geofence restrictions and your attendance will be marked as WFH."
        footer={
          <>
            <Button variant="secondary" onClick={() => setApplyOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={submitting}
              onClick={() => void handleSubmit()}
            >
              {submitting ? 'Submitting...' : 'Submit Request'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start Date</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <Label>End Date</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label>Reason / Work Plan (Optional)</Label>
            <Textarea
              rows={3}
              placeholder="e.g. Focused sprint delivery / client demo from home"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
