import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import type { CompanyBranchRecord } from '@hrm/shared-types';
import { useCompany } from '@/context/CompanyContext';
import {
  createCompanyBranch,
  deleteCompanyBranch,
  listCompanyBranches,
  updateCompanyBranch,
} from '@/lib/organization-api';
import { Card, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Label } from '@/components/ui/Form';
import { Toggle } from '@/components/ui/Toggle';

export function GeofencePage() {
  const { companyId } = useCompany();
  const [locations, setLocations] = useState<CompanyBranchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'All' | 'Geofenced' | 'Unconfigured'>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyBranchRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form State
  const [formName, setFormName] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formTimezone, setFormTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );
  const [formLat, setFormLat] = useState('');
  const [formLng, setFormLng] = useState('');
  const [formRadius, setFormRadius] = useState('150');
  const [formIsHq, setFormIsHq] = useState(false);

  const loadLocations = useCallback(async () => {
    if (!companyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await listCompanyBranches(companyId);
      setLocations(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load company locations.');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  const openCreateModal = () => {
    setEditing(null);
    setFormName('');
    setFormAddress('');
    setFormTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    setFormLat('');
    setFormLng('');
    setFormRadius('150');
    setFormIsHq(locations.length === 0);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (loc: CompanyBranchRecord) => {
    setEditing(loc);
    setFormName(loc.name);
    setFormAddress(loc.address ?? '');
    setFormTimezone(loc.timezone ?? '');
    setFormLat(loc.lat !== null && loc.lat !== undefined ? String(loc.lat) : '');
    setFormLng(loc.lng !== null && loc.lng !== undefined ? String(loc.lng) : '');
    setFormRadius(
      loc.geofenceRadiusM !== null && loc.geofenceRadiusM !== undefined
        ? String(loc.geofenceRadiusM)
        : '150',
    );
    setFormIsHq(loc.isHq);
    setFormError(null);
    setModalOpen(true);
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFormError('Geolocation is not supported by your browser.');
      return;
    }
    setLocatingGps(true);
    setFormError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFormLat(pos.coords.latitude.toFixed(6));
        setFormLng(pos.coords.longitude.toFixed(6));
        setLocatingGps(false);
      },
      (geoErr) => {
        setFormError(
          geoErr.message || 'Unable to retrieve your current GPS coordinates.',
        );
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSave = async () => {
    if (!companyId) return;
    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormError('Location name is required.');
      return;
    }

    const parsedLat = formLat.trim() ? Number(formLat) : null;
    const parsedLng = formLng.trim() ? Number(formLng) : null;
    const parsedRadius = formRadius.trim() ? Math.round(Number(formRadius)) : null;

    if (parsedLat !== null && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) {
      setFormError('Latitude must be between -90 and 90.');
      return;
    }
    if (parsedLng !== null && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)) {
      setFormError('Longitude must be between -180 and 180.');
      return;
    }
    if ((parsedLat !== null) !== (parsedLng !== null)) {
      setFormError('Provide both Latitude and Longitude, or leave both blank.');
      return;
    }
    if (
      parsedRadius !== null &&
      (!Number.isFinite(parsedRadius) || parsedRadius < 10 || parsedRadius > 50000)
    ) {
      setFormError('Geofence radius must be between 10 and 50,000 meters.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: trimmedName,
        address: formAddress.trim() || null,
        timezone: formTimezone.trim() || null,
        lat: parsedLat,
        lng: parsedLng,
        geofenceRadiusM: parsedLat !== null ? parsedRadius ?? 150 : parsedRadius,
        isHq: formIsHq,
      };

      if (editing) {
        await updateCompanyBranch(companyId, editing.id, payload);
      } else {
        await createCompanyBranch(companyId, payload);
      }

      setModalOpen(false);
      await loadLocations();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save location.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (loc: CompanyBranchRecord) => {
    if (!companyId) return;
    if (loc.employeeCount > 0) {
      setError(`Cannot delete "${loc.name}" while ${loc.employeeCount} employee(s) are assigned.`);
      return;
    }
    try {
      await deleteCompanyBranch(companyId, loc.id);
      await loadLocations();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete location.');
    }
  };

  const isGeofenced = (loc: CompanyBranchRecord) =>
    loc.lat !== null && loc.lng !== null && (loc.geofenceRadiusM ?? 0) > 0;

  const filteredLocations = useMemo(() => {
    const q = search.toLowerCase().trim();
    return locations.filter((loc) => {
      const matchSearch =
        !q ||
        loc.name.toLowerCase().includes(q) ||
        (loc.address ?? '').toLowerCase().includes(q) ||
        (loc.timezone ?? '').toLowerCase().includes(q);
      const geofenced = isGeofenced(loc);
      const matchFilter =
        filterMode === 'All' ||
        (filterMode === 'Geofenced' && geofenced) ||
        (filterMode === 'Unconfigured' && !geofenced);
      return matchSearch && matchFilter;
    });
  }, [locations, search, filterMode]);

  const geofencedList = locations.filter(isGeofenced);
  const totalAssignedStaff = locations.reduce((acc, l) => acc + (l.employeeCount || 0), 0);
  const avgRadius =
    geofencedList.length > 0
      ? Math.round(
          geofencedList.reduce((acc, l) => acc + (l.geofenceRadiusM ?? 0), 0) /
            geofencedList.length,
        )
      : 0;

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-primary">Locations &amp; Geo-Fence Settings</h1>
          <p className="text-sm text-secondary mt-0.5">
            Configure office branches, GPS coordinates, and geofence perimeter radii for mobile attendance verification.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Add Location / Zone
        </Button>
      </div>

      {/* Live Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardBody className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-accent-50 dark:bg-accent-950/50 text-accent-600 dark:text-accent-400">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-bold text-primary">{locations.length}</div>
              <div className="text-xs text-muted">Total Locations</div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-bold text-primary">{geofencedList.length}</div>
              <div className="text-xs text-muted">Geo-Fenced Active</div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-bold text-primary">{totalAssignedStaff}</div>
              <div className="text-xs text-muted">Assigned Employees</div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-bold text-primary">
                {avgRadius > 0 ? `${avgRadius}m` : '—'}
              </div>
              <div className="text-xs text-muted">Avg. Geofence Radius</div>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search branch name, address, or timezone..."
            className="w-full h-9 pl-9 pr-3 text-sm rounded-lg surface border border-base focus:outline-none focus:border-accent-500 text-primary placeholder:text-muted"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-[rgb(var(--bg-muted))] p-1 rounded-lg">
          {(['All', 'Geofenced', 'Unconfigured'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterMode(tab)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                filterMode === tab
                  ? 'surface text-primary shadow-sm'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-300 bg-error-50 dark:border-error-800 dark:bg-error-950/30 px-4 py-3 text-sm text-error-700 dark:text-error-300">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-secondary gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading company locations...</span>
        </div>
      ) : filteredLocations.length === 0 ? (
        <Card>
          <CardBody className="py-12 text-center space-y-2">
            <MapPin className="h-8 w-8 mx-auto text-muted" />
            <div className="text-sm font-semibold text-primary">No locations found</div>
            <p className="text-xs text-muted">
              Add an office location with GPS coordinates and a geofence radius to enforce location-based attendance.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredLocations.map((loc) => {
            const fenced = isGeofenced(loc);
            return (
              <Card key={loc.id} className="hover:border-accent-300 dark:hover:border-accent-700 transition-colors">
                <CardBody className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-primary truncate">{loc.name}</h3>
                        {loc.isHq ? <Badge tone="info">HQ</Badge> : null}
                        <Badge tone={fenced ? 'success' : 'warning'}>
                          {fenced ? 'Geo-Fence Active' : 'No GPS Set'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted truncate">
                        {loc.address || 'No street address configured'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(loc)}
                        className="p-1.5 rounded-lg text-muted hover:text-primary hover:bg-[rgb(var(--bg-hover))] transition-colors cursor-pointer"
                        title="Edit location & geofence"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(loc)}
                        className="p-1.5 rounded-lg text-muted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        title="Delete location"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Coordinate & Radius Box */}
                  <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-[rgb(var(--bg-muted))] text-xs">
                    <div className="flex items-center gap-2">
                      <Navigation className="h-4 w-4 text-accent-500 shrink-0" />
                      <div>
                        <div className="text-muted">GPS Coordinates</div>
                        <div className="font-mono font-medium text-primary">
                          {loc.lat !== null && loc.lng !== null
                            ? `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`
                            : 'Not configured'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Compass className="h-4 w-4 text-purple-500 shrink-0" />
                      <div>
                        <div className="text-muted">Perimeter Radius</div>
                        <div className="font-semibold text-primary">
                          {loc.geofenceRadiusM ? `${loc.geofenceRadiusM} meters` : 'Not set'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-base text-xs">
                    <div className="flex items-center gap-3 text-secondary">
                      <span>
                        Assigned: <strong className="text-primary">{loc.employeeCount} staff</strong>
                      </span>
                      {loc.timezone ? <span>· {loc.timezone}</span> : null}
                    </div>
                    {loc.lat !== null && loc.lng !== null ? (
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=17/${loc.lat}/${loc.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-accent-600 hover:underline dark:text-accent-400"
                      >
                        View Map
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? `Edit Location: ${editing.name}` : 'Add Office Location & Geo-Fence'}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Location'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div className="rounded-lg border border-error-300 bg-error-50 dark:border-error-800 dark:bg-error-950/30 px-3 py-2 text-xs text-error-700 dark:text-error-300">
              {formError}
            </div>
          ) : null}

          <div>
            <Label>Location / Branch Name *</Label>
            <Input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Dhaka HQ"
            />
          </div>

          <div>
            <Label>Physical Street Address</Label>
            <Input
              value={formAddress}
              onChange={(e) => setFormAddress(e.target.value)}
              placeholder="e.g. Gulshan Avenue, Dhaka 1212"
            />
          </div>

          <div>
            <Label>Timezone</Label>
            <Input
              value={formTimezone}
              onChange={(e) => setFormTimezone(e.target.value)}
              placeholder="e.g. Asia/Dhaka"
            />
          </div>

          <div className="rounded-xl border border-base p-3.5 space-y-3 bg-[rgb(var(--bg-muted))]/40">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-primary">Geo-Location Coordinates</div>
                <div className="text-[11px] text-muted">
                  Used for mobile check-in radius validation
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleUseCurrentGps}
                disabled={locatingGps}
                className="gap-1.5"
              >
                {locatingGps ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Navigation className="h-3.5 w-3.5" />
                )}
                Use Current GPS
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label>Latitude</Label>
                <Input
                  type="number"
                  step="any"
                  value={formLat}
                  onChange={(e) => setFormLat(e.target.value)}
                  placeholder="23.8103"
                />
              </div>
              <div>
                <Label>Longitude</Label>
                <Input
                  type="number"
                  step="any"
                  value={formLng}
                  onChange={(e) => setFormLng(e.target.value)}
                  placeholder="90.4125"
                />
              </div>
              <div>
                <Label>Radius (Meters)</Label>
                <Input
                  type="number"
                  min={10}
                  max={50000}
                  value={formRadius}
                  onChange={(e) => setFormRadius(e.target.value)}
                  placeholder="150"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-base">
            <div>
              <div className="text-sm font-medium text-primary">Primary Headquarters (HQ)</div>
              <div className="text-xs text-muted">Mark this branch as the company&apos;s main HQ</div>
            </div>
            <Toggle checked={formIsHq} onChange={setFormIsHq} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
