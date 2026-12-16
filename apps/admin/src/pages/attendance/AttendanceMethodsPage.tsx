import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Smartphone,
  Globe,
  Fingerprint,
  QrCode,
  MessageSquare,
  ScanFace,
  ShieldCheck,
  Save,
  CheckCircle2,
  Lock,
  Sliders,
  MapPin,
  Cpu,
} from 'lucide-react';
import type {
  AttendanceCaptureChannelConfig,
  AttendanceCaptureChannelKey,
  AttendanceCapturePolicyRecord,
} from '@hrm/shared-types';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Toggle } from '@/components/ui/Toggle';
import { Input, Label, Select } from '@/components/ui/Form';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { CompanySelector } from '@/components/org/CompanySelector';
import { OrgErrorBanner } from '@/components/org/OrgScreenParts';
import { useCompany } from '@/context/CompanyContext';
import {
  getAttendanceCapturePolicy,
  updateAttendanceCapturePolicy,
} from '@/lib/attendance-api';
import { ApiError } from '@/lib/tenant-api-client';

const CHANNEL_UI_META: Record<
  AttendanceCaptureChannelKey,
  { icon: typeof Smartphone; tone: string }
> = {
  mobile: {
    icon: Smartphone,
    tone: 'bg-accent-50 text-accent-600 dark:bg-accent-950/40 dark:text-accent-400',
  },
  web: {
    icon: Globe,
    tone: 'bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400',
  },
  biometric: {
    icon: Fingerprint,
    tone: 'bg-purple-50 text-purple-600 dark:bg-purple-950/40 dark:text-purple-400',
  },
  qr: {
    icon: QrCode,
    tone: 'bg-success-50 text-success-600 dark:bg-success-950/40 dark:text-success-400',
  },
  face: {
    icon: ScanFace,
    tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400',
  },
  bot: {
    icon: MessageSquare,
    tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400',
  },
};

export function AttendanceMethodsPage() {
  const { companyId, loading: companyLoading } = useCompany();

  const [policy, setPolicy] = useState<AttendanceCapturePolicyRecord | null>(null);
  const [channels, setChannels] = useState<AttendanceCaptureChannelConfig[]>([]);
  const [singleDevicePolicy, setSingleDevicePolicy] = useState(true);
  const [blockMockLocation, setBlockMockLocation] = useState(true);
  const [requireSelfieGlobal, setRequireSelfieGlobal] = useState(true);
  const [offlineSyncAllowed, setOfflineSyncAllowed] = useState(true);
  const [biometricThresholdPct, setBiometricThresholdPct] = useState(92);
  const [qrExpirySeconds, setQrExpirySeconds] = useState(15);
  const [gpsToleranceMeters, setGpsToleranceMeters] = useState(25);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const applyRecord = useCallback((record: AttendanceCapturePolicyRecord) => {
    setPolicy(record);
    setChannels(record.channels);
    setSingleDevicePolicy(record.singleDevicePolicy);
    setBlockMockLocation(record.blockMockLocation);
    setRequireSelfieGlobal(record.requireSelfieGlobal);
    setOfflineSyncAllowed(record.offlineSyncAllowed);
    setBiometricThresholdPct(record.biometricThresholdPct);
    setQrExpirySeconds(record.qrExpirySeconds);
    setGpsToleranceMeters(record.gpsToleranceMeters);
    setDirty(false);
  }, []);

  const loadPolicy = useCallback(async () => {
    if (!companyId) {
      setPolicy(null);
      setChannels([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await getAttendanceCapturePolicy(companyId);
      applyRecord(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load attendance capture policy',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId, applyRecord]);

  useEffect(() => {
    void loadPolicy();
  }, [loadPolicy]);

  const updateChannel = (
    key: AttendanceCaptureChannelKey,
    patch: Partial<AttendanceCaptureChannelConfig>,
  ) => {
    setChannels((prev) =>
      prev.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    );
    setDirty(true);
    setSavedSuccess(false);
  };

  const handleSave = async () => {
    if (!companyId) return;
    setSaving(true);
    setError(null);
    setSavedSuccess(false);
    try {
      const updated = await updateAttendanceCapturePolicy(companyId, {
        channels,
        singleDevicePolicy,
        blockMockLocation,
        requireSelfieGlobal,
        offlineSyncAllowed,
        biometricThresholdPct: Math.min(100, Math.max(50, Math.round(biometricThresholdPct))),
        qrExpirySeconds: Math.min(300, Math.max(5, Math.round(qrExpirySeconds))),
        gpsToleranceMeters: Math.min(5000, Math.max(0, Math.round(gpsToleranceMeters))),
      });
      applyRecord(updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to save attendance capture policy',
      );
    } finally {
      setSaving(false);
    }
  };

  const activeCount = useMemo(
    () => channels.filter((c) => c.enabled).length,
    [channels],
  );
  const geofencedChannelCount = useMemo(
    () => channels.filter((c) => c.enabled && c.requiresGeofence).length,
    [channels],
  );

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold text-primary">
              Attendance Capture Methods
            </h1>
            {policy && (
              <Badge tone={policy.isConfigured ? 'success' : 'warning'} dot>
                {policy.isConfigured ? 'Saved Policy' : 'Default (Unsaved)'}
              </Badge>
            )}
          </div>
          <p className="text-sm text-secondary mt-0.5">
            Configure allowed clock-in channels, biometric authentication thresholds, and anti-spoofing rules.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <CompanySelector />
          {savedSuccess && (
            <span className="text-xs font-medium text-success-600 dark:text-success-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" /> Policy saved
            </span>
          )}
          <Button
            variant="primary"
            onClick={handleSave}
            disabled={!companyId || loading || saving}
          >
            <Save className="h-4 w-4" />
            {saving
              ? 'Saving...'
              : dirty
                ? 'Save Configuration *'
                : 'Save Configuration'}
          </Button>
        </div>
      </div>

      {error && <OrgErrorBanner message={error} />}

      {loading || companyLoading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <Skeleton key={idx} className="h-52 w-full rounded-xl" />
            ))}
          </div>
        </div>
      ) : !companyId ? (
        <EmptyState
          icon={Sliders}
          title="No Company Selected"
          description="Select or create a company to configure attendance clock-in channels and security policies."
        />
      ) : (
        <>
          {/* Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-primary">
                  {activeCount} of {channels.length}
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  Active Clock-In Channels
                </div>
              </div>
              <Badge tone="success" dot>
                {activeCount} Active
              </Badge>
            </div>

            <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-primary flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-accent-500" />
                  {policy?.geofenceLocationsCount ?? 0} Branches
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  Geofence-Enabled Locations ({geofencedChannelCount} channels require geofence)
                </div>
              </div>
              <Badge tone={blockMockLocation ? 'accent' : 'warning'}>
                {blockMockLocation ? 'Mock GPS Blocked' : 'Mock GPS Allowed'}
              </Badge>
            </div>

            <div className="surface rounded-xl border border-base shadow-card p-4 flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-primary flex items-center gap-2">
                  <Cpu className="h-5 w-5 text-accent-500" />
                  {biometricThresholdPct}% Match
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  Biometric Threshold · {policy?.activeDevicesCount ?? 0} Active Hardware Devices
                </div>
              </div>
              <Badge tone="accent">
                {gpsToleranceMeters}m Grace
              </Badge>
            </div>
          </div>

          {/* Capture Methods Grid */}
          <div>
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h2 className="text-base font-bold text-primary flex items-center gap-2">
                <Sliders className="h-4 w-4 text-accent-500" /> Clock-in Channels
              </h2>
              <span className="text-xs text-muted">
                Toggle channels and per-channel geofence / photo enforcement rules
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {channels.map((method) => {
                const ui = CHANNEL_UI_META[method.key] ?? CHANNEL_UI_META.mobile;
                const Icon = ui.icon;
                return (
                  <Card
                    key={method.key}
                    className={`transition-all ${
                      method.enabled
                        ? 'border-base hover:border-strong shadow-card'
                        : 'opacity-70 bg-[rgb(var(--bg-muted))]/40 border-dashed'
                    }`}
                  >
                    <CardHeader className="flex items-start justify-between pb-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`h-10 w-10 rounded-xl ${ui.tone} flex items-center justify-center shrink-0`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <CardTitle className="text-sm font-bold">
                            {method.name}
                          </CardTitle>
                          <Badge
                            tone={method.enabled ? 'success' : 'neutral'}
                            className="text-[10px] mt-0.5"
                          >
                            {method.enabled ? 'Enabled' : 'Disabled'}
                          </Badge>
                        </div>
                      </div>
                      <Toggle
                        checked={method.enabled}
                        onChange={() =>
                          updateChannel(method.key, { enabled: !method.enabled })
                        }
                        size="sm"
                      />
                    </CardHeader>

                    <CardBody className="pt-0 space-y-4">
                      <p className="text-xs text-secondary leading-relaxed">
                        {method.description}
                      </p>

                      <div className="pt-3 border-t border-base space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 text-secondary">
                          <span>Audience:</span>
                          <Input
                            value={method.allowedRoles}
                            onChange={(e) =>
                              updateChannel(method.key, {
                                allowedRoles: e.target.value,
                              })
                            }
                            className="h-7 text-xs w-40 text-right"
                            aria-label={`${method.name} audience`}
                          />
                        </div>
                        <div className="flex items-center justify-between text-secondary">
                          <span>Geofence Enforced:</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateChannel(method.key, {
                                requiresGeofence: !method.requiresGeofence,
                              })
                            }
                            className="cursor-pointer"
                          >
                            <Badge
                              tone={method.requiresGeofence ? 'accent' : 'neutral'}
                              className="text-[10px]"
                            >
                              {method.requiresGeofence ? 'Required' : 'Optional'}
                            </Badge>
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-secondary">
                          <span>Photo Verification:</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateChannel(method.key, {
                                requiresPhoto: !method.requiresPhoto,
                              })
                            }
                            className="cursor-pointer"
                          >
                            <Badge
                              tone={method.requiresPhoto ? 'warning' : 'neutral'}
                              className="text-[10px]"
                            >
                              {method.requiresPhoto ? 'Mandatory' : 'Disabled'}
                            </Badge>
                          </button>
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Global Security & Anti-Fraud Policy */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-accent-500" />
                  <CardTitle>Anti-Fraud & Security Policies</CardTitle>
                </div>
                {policy?.updatedAt && (
                  <span className="text-xs text-muted">
                    Last saved: {new Date(policy.updatedAt).toLocaleString()}
                  </span>
                )}
              </div>
            </CardHeader>
            <CardBody className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="surface border border-base rounded-xl p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-primary text-sm flex items-center gap-1.5">
                      <Lock className="h-4 w-4 text-accent-500" /> Single Device Binding
                    </div>
                    <div className="text-xs text-secondary mt-1">
                      Enforce that an employee can only punch from their authorized device in Attendance Devices.
                    </div>
                  </div>
                  <Toggle
                    checked={singleDevicePolicy}
                    onChange={() => {
                      setSingleDevicePolicy((v) => !v);
                      setDirty(true);
                    }}
                  />
                </div>

                <div className="surface border border-base rounded-xl p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-primary text-sm flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-error-500" /> Block Mock Locations & Fake GPS
                    </div>
                    <div className="text-xs text-secondary mt-1">
                      Reject punches when mock GPS provider or developer location spoofing is detected.
                    </div>
                  </div>
                  <Toggle
                    checked={blockMockLocation}
                    onChange={() => {
                      setBlockMockLocation((v) => !v);
                      setDirty(true);
                    }}
                  />
                </div>

                <div className="surface border border-base rounded-xl p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-primary text-sm flex items-center gap-1.5">
                      <ScanFace className="h-4 w-4 text-warning-500" /> Mandatory Live Selfie on Punch
                    </div>
                    <div className="text-xs text-secondary mt-1">
                      Capture a photo during mobile clock-in and verify with facial profile where enabled.
                    </div>
                  </div>
                  <Toggle
                    checked={requireSelfieGlobal}
                    onChange={() => {
                      setRequireSelfieGlobal((v) => !v);
                      setDirty(true);
                    }}
                  />
                </div>

                <div className="surface border border-base rounded-xl p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-primary text-sm flex items-center gap-1.5">
                      <Fingerprint className="h-4 w-4 text-success-500" /> Allow Offline Punching & Queuing
                    </div>
                    <div className="text-xs text-secondary mt-1">
                      Allow offline queued attendance events validated against server timestamps at sync time.
                    </div>
                  </div>
                  <Toggle
                    checked={offlineSyncAllowed}
                    onChange={() => {
                      setOfflineSyncAllowed((v) => !v);
                      setDirty(true);
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-base">
                <div>
                  <Label>Biometric Match Confidence Threshold</Label>
                  <Select
                    value={String(biometricThresholdPct)}
                    onChange={(e) => {
                      setBiometricThresholdPct(Number(e.target.value));
                      setDirty(true);
                    }}
                  >
                    <option value="98">Strict (98% match)</option>
                    <option value="92">Standard (92% match)</option>
                    <option value="85">Relaxed (85% match)</option>
                    <option value="75">Permissive (75% match)</option>
                  </Select>
                </div>
                <div>
                  <Label>QR Code Expiry Duration</Label>
                  <Select
                    value={String(qrExpirySeconds)}
                    onChange={(e) => {
                      setQrExpirySeconds(Number(e.target.value));
                      setDirty(true);
                    }}
                  >
                    <option value="10">10 seconds</option>
                    <option value="15">15 seconds</option>
                    <option value="30">30 seconds</option>
                    <option value="60">60 seconds</option>
                    <option value="120">120 seconds</option>
                  </Select>
                </div>
                <div>
                  <Label>GPS Distance Tolerance Grace (Meters)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={5000}
                    value={gpsToleranceMeters}
                    onChange={(e) => {
                      setGpsToleranceMeters(Math.max(0, Number(e.target.value) || 0));
                      setDirty(true);
                    }}
                  />
                </div>
              </div>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
