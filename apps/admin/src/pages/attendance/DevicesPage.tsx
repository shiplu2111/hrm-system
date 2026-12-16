import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Laptop,
  Smartphone,
  Tablet,
  ShieldAlert,
  ShieldCheck,
  Plus,
  Search,
  CheckCircle,
  XCircle,
  Trash2,
  HardDrive,
  RefreshCw,
  Pencil,
  KeyRound,
  Cpu,
} from 'lucide-react';
import type {
  AttendanceDeviceRecord,
  AttendanceDevicesOverview,
  AttendanceDeviceStatus,
  AttendanceDeviceType,
  EmployeeRecord,
  LocationOption,
} from '@hrm/shared-types';
import { Card, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Input, Label, Select } from '@/components/ui/Form';
import { Skeleton } from '@/components/ui/Skeleton';
import { Avatar } from '@/components/ui/Toggle';
import { CompanySelector } from '@/components/org/CompanySelector';
import { OrgErrorBanner } from '@/components/org/OrgScreenParts';
import { useCompany } from '@/context/CompanyContext';
import {
  createAttendanceDevice,
  deleteAttendanceDevice,
  ingestBiometricDevicePunches,
  listAttendanceDevices,
  pingAttendanceDeviceHeartbeat,
  updateAttendanceDevice,
  type BiometricIngestResult,
} from '@/lib/attendance-api';
import { listEmployees } from '@/lib/employees-api';
import { listRosterLocations } from '@/lib/roster-api';
import { ApiError } from '@/lib/tenant-api-client';

type StatusFilter = 'All' | AttendanceDeviceStatus | 'suspicious';
type TypeFilter = 'All' | AttendanceDeviceType;

const DEVICE_TYPE_LABELS: Record<AttendanceDeviceType, string> = {
  terminal: 'Biometric Terminal',
  laptop: 'Laptop',
  mobile: 'Mobile',
  tablet: 'Tablet',
};

function formatLastSeen(value: string | null): string {
  if (!value) return 'Never synced';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function DeviceIcon({ type }: { type: AttendanceDeviceType }) {
  if (type === 'laptop') return <Laptop className="w-5 h-5" />;
  if (type === 'mobile') return <Smartphone className="w-5 h-5" />;
  if (type === 'tablet') return <Tablet className="w-5 h-5" />;
  return <HardDrive className="w-5 h-5" />;
}

export function DevicesPage() {
  const { companyId, loading: companyLoading } = useCompany();

  const [devices, setDevices] = useState<AttendanceDeviceRecord[]>([]);
  const [overview, setOverview] = useState<AttendanceDevicesOverview>({
    total: 0,
    activeCount: 0,
    revokedCount: 0,
    suspiciousCount: 0,
  });
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<AttendanceDeviceRecord | null>(null);
  const [devName, setDevName] = useState('');
  const [devType, setDevType] = useState<AttendanceDeviceType>('terminal');
  const [employeeId, setEmployeeId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [deviceIdentifier, setDeviceIdentifier] = useState('');
  const [deviceToken, setDeviceToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Per-row action state
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceDeviceRecord | null>(null);
  const [gatewayDevice, setGatewayDevice] = useState<AttendanceDeviceRecord | null>(null);
  const [zktecoSample, setZktecoSample] = useState('');
  const [ingestResult, setIngestResult] = useState<BiometricIngestResult | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [gatewayError, setGatewayError] = useState<string | null>(null);

  const handleIngestPunches = async () => {
    if (!companyId || !gatewayDevice || !zktecoSample.trim()) return;
    setIngesting(true);
    setGatewayError(null);
    setIngestResult(null);
    try {
      const res = await ingestBiometricDevicePunches(companyId, gatewayDevice.id, {
        zktecoRaw: zktecoSample.trim(),
      });
      setIngestResult(res);
      await loadAll();
    } catch (err) {
      setGatewayError(err instanceof ApiError ? err.message : 'Failed to ingest biometric punches');
    } finally {
      setIngesting(false);
    }
  };

  const loadAll = useCallback(async () => {
    if (!companyId) {
      setDevices([]);
      setOverview({ total: 0, activeCount: 0, revokedCount: 0, suspiciousCount: 0 });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [devicesRes, empRows, locRows] = await Promise.all([
        listAttendanceDevices(companyId),
        listEmployees(companyId).catch(() => [] as EmployeeRecord[]),
        listRosterLocations(companyId).catch(() => [] as LocationOption[]),
      ]);
      setDevices(devicesRes.items);
      setOverview(devicesRes.overview);
      setEmployees(empRows);
      setLocations(locRows);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load attendance devices',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateModal = () => {
    setEditingDevice(null);
    setDevName('');
    setDevType('terminal');
    setEmployeeId('');
    setLocationId(locations[0]?.id ?? '');
    setLocationLabel('');
    setDeviceIdentifier('');
    setDeviceToken('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (device: AttendanceDeviceRecord) => {
    setEditingDevice(device);
    setDevName(device.deviceName);
    setDevType(device.deviceType);
    setEmployeeId(device.employeeId ?? '');
    setLocationId(device.locationId ?? '');
    setLocationLabel(device.locationId ? '' : (device.locationName ?? ''));
    setDeviceIdentifier(device.deviceIdentifier ?? '');
    setDeviceToken('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveDevice = async () => {
    if (!companyId) return;
    if (!devName.trim()) {
      setFormError('Device name is required.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingDevice) {
        await updateAttendanceDevice(companyId, editingDevice.id, {
          deviceName: devName.trim(),
          deviceType: devType,
          employeeId: employeeId || null,
          locationId: locationId || null,
          locationLabel: locationId ? null : locationLabel.trim() || null,
          deviceIdentifier: deviceIdentifier.trim() || null,
          ...(deviceToken.trim() ? { deviceToken: deviceToken.trim() } : {}),
        });
      } else {
        await createAttendanceDevice(companyId, {
          deviceName: devName.trim(),
          deviceType: devType,
          employeeId: employeeId || null,
          locationId: locationId || null,
          locationLabel: locationId ? null : locationLabel.trim() || null,
          deviceIdentifier: deviceIdentifier.trim() || null,
          ...(deviceToken.trim() ? { deviceToken: deviceToken.trim() } : {}),
        });
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Unable to save device',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (device: AttendanceDeviceRecord) => {
    if (!companyId) return;
    setBusyDeviceId(device.id);
    setError(null);
    try {
      const nextStatus: AttendanceDeviceStatus =
        device.status === 'active' ? 'revoked' : 'active';
      await updateAttendanceDevice(companyId, device.id, { status: nextStatus });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status');
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleToggleSuspicious = async (device: AttendanceDeviceRecord) => {
    if (!companyId) return;
    setBusyDeviceId(device.id);
    setError(null);
    try {
      await updateAttendanceDevice(companyId, device.id, {
        suspicious: !device.suspicious,
      });
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to update security flag',
      );
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleHeartbeat = async (device: AttendanceDeviceRecord) => {
    if (!companyId) return;
    setBusyDeviceId(device.id);
    setError(null);
    try {
      await pingAttendanceDeviceHeartbeat(companyId, device.id);
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to sync device ping',
      );
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget) return;
    await deleteAttendanceDevice(companyId, deleteTarget.id);
    setDeleteTarget(null);
    await loadAll();
  };

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (q) {
        const hay = [
          d.deviceName,
          d.employeeName ?? '',
          d.employeeNumber ?? '',
          d.locationName ?? '',
          d.deviceIdentifier ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (typeFilter !== 'All' && d.deviceType !== typeFilter) return false;
      if (statusFilter === 'active' && d.status !== 'active') return false;
      if (statusFilter === 'revoked' && d.status !== 'revoked') return false;
      if (statusFilter === 'suspicious' && !d.suspicious) return false;
      return true;
    });
  }, [devices, search, typeFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Biometric & Attendance Devices
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Monitor, authorize, or revoke biometric terminals and employee check-in hardware across your company.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <CompanySelector />
          <Button onClick={openCreateModal} disabled={!companyId}>
            <Plus className="w-4 h-4 mr-2" />
            Register Device
          </Button>
        </div>
      </div>

      {error && <OrgErrorBanner message={error} />}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Total Registered
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {loading ? '—' : overview.total}
              </p>
            </div>
            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
              <HardDrive className="w-5 h-5" />
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Active Hardware
              </p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {loading ? '—' : overview.activeCount}
              </p>
            </div>
            <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Revoked Access
              </p>
              <p className="text-2xl font-bold text-slate-500 dark:text-slate-400 mt-1">
                {loading ? '—' : overview.revokedCount}
              </p>
            </div>
            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500">
              <XCircle className="w-5 h-5" />
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Suspicious Alerts
              </p>
              <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
                {loading ? '—' : overview.suspiciousCount}
              </p>
            </div>
            <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardBody className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search device, employee, serial ID, or location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="md:w-48"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
          >
            <option value="All">All Types</option>
            <option value="terminal">Biometric Terminal</option>
            <option value="laptop">Laptop</option>
            <option value="mobile">Mobile</option>
            <option value="tablet">Tablet</option>
          </Select>
          <Select
            className="md:w-48"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="All">All Statuses</option>
            <option value="active">Active</option>
            <option value="revoked">Revoked</option>
            <option value="suspicious">Suspicious Flagged</option>
          </Select>
        </CardBody>
      </Card>

      {/* Content */}
      {loading || companyLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <Card key={idx}>
              <CardBody className="space-y-4">
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-8 w-full" />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : !companyId ? (
        <EmptyState
          icon={HardDrive}
          title="No Company Selected"
          description="Select or create a company to manage biometric terminals and authorized employee hardware."
        />
      ) : filteredDevices.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={HardDrive}
              title={
                devices.length === 0
                  ? 'No Attendance Devices Registered'
                  : 'No Matching Devices'
              }
              description={
                devices.length === 0
                  ? 'Register your office biometric terminals, kiosks, or authorized employee devices to start tracking check-ins.'
                  : 'Try clearing or adjusting your search query and device filters.'
              }
              action={
                devices.length === 0
                  ? {
                      label: 'Register First Device',
                      icon: Plus,
                      onClick: openCreateModal,
                    }
                  : {
                      label: 'Clear Filters',
                      variant: 'secondary',
                      onClick: () => {
                        setSearch('');
                        setTypeFilter('All');
                        setStatusFilter('All');
                      },
                    }
              }
            />
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDevices.map((d) => {
            const busy = busyDeviceId === d.id;
            return (
              <Card
                key={d.id}
                className={
                  d.suspicious
                    ? 'border-rose-300 dark:border-rose-700 bg-rose-50/20 dark:bg-rose-950/10'
                    : ''
                }
              >
                <CardBody className="flex flex-col justify-between h-full">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-2.5 rounded-lg shrink-0 ${
                            d.status === 'active'
                              ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                          }`}
                        >
                          <DeviceIcon type={d.deviceType} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">
                            {d.deviceName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {DEVICE_TYPE_LABELS[d.deviceType]}
                          </p>
                        </div>
                      </div>
                      <Badge
                        tone={d.status === 'active' ? 'success' : 'neutral'}
                        dot
                        className="shrink-0"
                      >
                        {d.status === 'active' ? 'Active' : 'Revoked'}
                      </Badge>
                    </div>

                    {d.suspicious && (
                      <div className="mt-3 p-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                        <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        <span>Flagged as suspicious hardware</span>
                      </div>
                    )}

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Assigned To:</span>
                        {d.employeeName ? (
                          <span className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            <Avatar name={d.employeeName} size="sm" />
                            <span>
                              {d.employeeName}
                              {d.employeeNumber ? ` (${d.employeeNumber})` : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-500 italic">Shared Site Hardware</span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Location:</span>
                        <span className="font-medium truncate">
                          {d.locationName || 'Unassigned'}
                        </span>
                      </div>

                      {d.deviceIdentifier && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Cpu className="w-3 h-3" />
                            Serial / ID:
                          </span>
                          <span className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                            {d.deviceIdentifier}
                          </span>
                        </div>
                      )}

                      {d.deviceTokenMasked && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 flex items-center gap-1">
                            <KeyRound className="w-3 h-3" />
                            API Token:
                          </span>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {d.deviceTokenMasked}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Last Sync:</span>
                        <span className="font-medium">{formatLastSeen(d.lastSeenAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5">
                    <Button
                      size="sm"
                      variant={d.suspicious ? 'danger' : 'ghost'}
                      disabled={busy}
                      onClick={() => handleToggleSuspicious(d)}
                      title="Toggle suspicious alert"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 mr-1" />
                      {d.suspicious ? 'Clear Flag' : 'Flag'}
                    </Button>

                    <div className="flex items-center gap-1">
                      {d.deviceType === 'terminal' && d.status === 'active' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => {
                            setGatewayDevice(d);
                            setZktecoSample('');
                            setIngestResult(null);
                            setGatewayError(null);
                          }}
                          title="Biometric Gateway & Punch Sync"
                        >
                          <Cpu className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => handleHeartbeat(d)}
                        title="Record sync ping"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => openEditModal(d)}
                        title="Edit device"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant={d.status === 'active' ? 'outline' : 'secondary'}
                        disabled={busy}
                        onClick={() => handleToggleStatus(d)}
                      >
                        {d.status === 'active' ? (
                          <>
                            <XCircle className="w-3.5 h-3.5 mr-1 text-rose-500" />
                            Revoke
                          </>
                        ) : (
                          <>
                            <CheckCircle className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                            Authorize
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setDeleteTarget(d)}
                        title="Remove device"
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Register / Edit Device Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDevice ? 'Edit Attendance Device' : 'Register Attendance Device'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveDevice} disabled={saving || !devName.trim()}>
              {saving
                ? 'Saving...'
                : editingDevice
                  ? 'Save Changes'
                  : 'Register & Authorize'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && <OrgErrorBanner message={formError} />}

          <div>
            <Label>Device Name *</Label>
            <Input
              placeholder="e.g. HQ Lobby ZKTeco K40 or MacBook Pro 16"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Hardware Type</Label>
              <Select
                value={devType}
                onChange={(e) => setDevType(e.target.value as AttendanceDeviceType)}
              >
                <option value="terminal">Biometric Terminal</option>
                <option value="laptop">Laptop</option>
                <option value="mobile">Mobile Phone</option>
                <option value="tablet">Tablet / Kiosk</option>
              </Select>
            </div>
            <div>
              <Label>Serial / Hardware ID (Optional)</Label>
              <Input
                placeholder="e.g. ZKT-2026-0091"
                value={deviceIdentifier}
                onChange={(e) => setDeviceIdentifier(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label>Assigned Employee (Optional)</Label>
            <Select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">Shared Site Terminal (No Single Employee)</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName} ({emp.employeeNumber})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Company Branch / Location</Label>
              <Select
                value={locationId}
                onChange={(e) => {
                  setLocationId(e.target.value);
                  if (e.target.value) setLocationLabel('');
                }}
              >
                <option value="">Custom / Unlisted Location</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Zone / Custom Location Label</Label>
              <Input
                placeholder={locationId ? 'Inherited from branch' : 'e.g. Reception Desk'}
                disabled={Boolean(locationId)}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label>
              Device Pairing / API Secret{' '}
              {editingDevice?.deviceTokenMasked
                ? `(Current: ${editingDevice.deviceTokenMasked})`
                : '(Optional)'}
            </Label>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder={
                editingDevice?.deviceTokenMasked
                  ? 'Leave blank to keep existing encrypted token'
                  : 'Optional webhook/terminal secret key'
              }
              value={deviceToken}
              onChange={(e) => setDeviceToken(e.target.value)}
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Stored encrypted at rest (AES-256) and masked when viewed.
            </p>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Attendance Device"
        description={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.deviceName}"? Its access will be revoked and historical records remain audit-logged.`
            : undefined
        }
        confirmLabel="Remove Device"
        tone="danger"
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Biometric Gateway & ZKTeco Punch Sync Modal */}
      <Modal
        open={Boolean(gatewayDevice)}
        onClose={() => !ingesting && setGatewayDevice(null)}
        title={`Biometric Gateway: ${gatewayDevice?.deviceName ?? ''}`}
        description="Push ZKTeco ADMS / RFID punches or configure your hardware bridge agent."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setGatewayDevice(null)}
              disabled={ingesting}
            >
              Close
            </Button>
            <Button
              onClick={() => void handleIngestPunches()}
              disabled={ingesting || !zktecoSample.trim()}
            >
              {ingesting ? 'Syncing...' : 'Sync Punches'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {gatewayError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {gatewayError}
            </div>
          )}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 text-xs space-y-1.5">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Hardware Push Endpoints (Header: <code className="font-mono">x-device-token</code>)
            </div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all">
              JSON: POST /api/v1/integrations/biometric/push
            </div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all">
              ZKTeco ADMS: POST /api/v1/integrations/biometric/zkteco/iclock/cdata?SN=
              {gatewayDevice?.deviceIdentifier ?? '<SERIAL>'}
            </div>
          </div>

          <div>
            <Label>ZKTeco ATTLOG Punch Lines (Tab-separated: PIN, Timestamp, Status 0=In/1=Out)</Label>
            <textarea
              rows={4}
              value={zktecoSample}
              onChange={(e) => setZktecoSample(e.target.value)}
              placeholder={'EMP-001\t2026-12-16 09:00:00\t0\t1\t0'}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          </div>

          {ingestResult && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
              <div className="font-semibold">
                Synced {ingestResult.processedCount} punch(es) ({ingestResult.createdCount} created, {ingestResult.updatedCount} updated)
              </div>
              <div>
                Duplicates skipped: {ingestResult.skippedDuplicates} · Clock-skew anomalies: {ingestResult.anomalyCount}
              </div>
              {ingestResult.unmatchedEmployees.length > 0 && (
                <div className="text-amber-700 dark:text-amber-300">
                  Unmatched employee numbers: {ingestResult.unmatchedEmployees.join(', ')}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
