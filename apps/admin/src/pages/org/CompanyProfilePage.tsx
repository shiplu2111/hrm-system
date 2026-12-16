import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Upload,
  MapPin,
  Plus,
  Trash2,
  Check,
  Building2,
  CheckCircle2,
  Star,
} from 'lucide-react';
import { usePermissions } from '@hrm/portal-ui';
import type {
  CompanyBranchRecord,
  CompanyProfileRecord,
} from '@hrm/shared-types';
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/Form';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { CompanySelector } from '@/components/org/CompanySelector';
import { OrgErrorBanner } from '@/components/org/OrgScreenParts';
import { useCompany } from '@/context/CompanyContext';
import {
  createCompanyBranch,
  deleteCompanyBranch,
  fetchCompanyLogoObjectUrl,
  getCompanyProfile,
  listCompanyBranches,
  updateCompany,
  updateCompanyBranch,
  uploadCompanyLogo,
} from '@/lib/organization-api';
import { ApiError } from '@/lib/tenant-api-client';

const INDUSTRY_OPTIONS = [
  { value: '', label: 'Select industry...' },
  { value: 'tech', label: 'Technology / SaaS' },
  { value: 'finance', label: 'Finance & Banking' },
  { value: 'retail', label: 'Retail & E-Commerce' },
  { value: 'mfg', label: 'Manufacturing' },
  { value: 'healthcare', label: 'Healthcare' },
  { value: 'education', label: 'Education' },
  { value: 'services', label: 'Professional Services' },
  { value: 'other', label: 'Other' },
];

const SIZE_OPTIONS = [
  { value: '', label: 'Select company size...' },
  { value: '1-49', label: '1-49 employees' },
  { value: '50-99', label: '50-99 employees' },
  { value: '100-499', label: '100-499 employees' },
  { value: '500-999', label: '500-999 employees' },
  { value: '1000-4999', label: '1000-4999 employees' },
  { value: '5000+', label: '5000+ employees' },
];

export function CompanyProfilePage() {
  const { can } = usePermissions();
  const canCreate = can('settings', 'create');
  const canEdit = can('settings', 'edit');
  const canDelete = can('settings', 'delete');

  const { companyId, loading: companyLoading, refresh: refreshCompanies } = useCompany();

  const [profile, setProfile] = useState<CompanyProfileRecord | null>(null);
  const [branches, setBranches] = useState<CompanyBranchRecord[]>([]);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const logoObjectUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Editable profile fields
  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [industry, setIndustry] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [foundedYear, setFoundedYear] = useState('');
  const [website, setWebsite] = useState('');

  // Branch creation state
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchAddress, setNewBranchAddress] = useState('');
  const [newBranchIsHq, setNewBranchIsHq] = useState(false);
  const [branchBusy, setBranchBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CompanyBranchRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const revokeLogoUrl = useCallback(() => {
    if (logoObjectUrlRef.current) {
      URL.revokeObjectURL(logoObjectUrlRef.current);
      logoObjectUrlRef.current = null;
    }
  }, []);

  useEffect(() => () => revokeLogoUrl(), [revokeLogoUrl]);

  const applyProfileToForm = useCallback((p: CompanyProfileRecord) => {
    setProfile(p);
    setName(p.name);
    setLegalName(p.legalName ?? '');
    setIndustry(p.industry ?? '');
    setCompanySize(p.companySize ?? '');
    setFoundedYear(p.foundedYear ? String(p.foundedYear) : '');
    setWebsite(p.website ?? '');
  }, []);

  const loadData = useCallback(async () => {
    if (!companyId) {
      setProfile(null);
      setBranches([]);
      revokeLogoUrl();
      setLogoPreviewUrl(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [profileData, branchRows] = await Promise.all([
        getCompanyProfile(companyId),
        listCompanyBranches(companyId),
      ]);
      applyProfileToForm(profileData);
      setBranches(branchRows);

      revokeLogoUrl();
      if (profileData.hasLogo) {
        const objUrl = await fetchCompanyLogoObjectUrl(companyId).catch(() => null);
        logoObjectUrlRef.current = objUrl;
        setLogoPreviewUrl(objUrl);
      } else {
        setLogoPreviewUrl(null);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load company profile',
      );
    } finally {
      setLoading(false);
    }
  }, [companyId, applyProfileToForm, revokeLogoUrl]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveProfile = async () => {
    if (!companyId) return;
    if (!name.trim()) {
      setError('Company name is required.');
      return;
    }

    const parsedYear = foundedYear.trim() ? Number(foundedYear.trim()) : null;
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 1800 || parsedYear > 2100)
    ) {
      setError('Founded year must be a valid year between 1800 and 2100.');
      return;
    }

    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const updated = await updateCompany(companyId, {
        name: name.trim(),
        legalName: legalName.trim() || null,
        industry: industry || null,
        companySize: companySize || null,
        foundedYear: parsedYear,
        website: website.trim() || null,
      });
      applyProfileToForm(updated);
      await refreshCompanies();
      setSavedNotice('Company profile updated');
      setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to save company profile',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    if (profile) applyProfileToForm(profile);
    setError(null);
  };

  const handleLogoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !companyId) return;

    if (file.size > 1024 * 1024) {
      setError('Logo file must be 1MB or smaller.');
      return;
    }

    setUploadingLogo(true);
    setError(null);
    try {
      const updated = await uploadCompanyLogo(companyId, file);
      applyProfileToForm(updated);
      revokeLogoUrl();
      const objUrl = await fetchCompanyLogoObjectUrl(companyId).catch(() => null);
      logoObjectUrlRef.current = objUrl;
      setLogoPreviewUrl(objUrl);
      setSavedNotice('Company logo uploaded');
      setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Logo upload failed');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleAddBranch = async () => {
    if (!companyId || !newBranchName.trim()) return;
    setBranchBusy(true);
    setError(null);
    try {
      await createCompanyBranch(companyId, {
        name: newBranchName.trim(),
        address: newBranchAddress.trim() || null,
        isHq: newBranchIsHq,
      });
      setNewBranchName('');
      setNewBranchAddress('');
      setNewBranchIsHq(false);
      setShowAddBranch(false);
      setBranches(await listCompanyBranches(companyId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add branch');
    } finally {
      setBranchBusy(false);
    }
  };

  const handleSetHq = async (branch: CompanyBranchRecord) => {
    if (!companyId || branch.isHq) return;
    setBranchBusy(true);
    setError(null);
    try {
      await updateCompanyBranch(companyId, branch.id, { isHq: true });
      setBranches(await listCompanyBranches(companyId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to set HQ branch');
    } finally {
      setBranchBusy(false);
    }
  };

  const handleConfirmDeleteBranch = async () => {
    if (!companyId || !deleteTarget) return;
    await deleteCompanyBranch(companyId, deleteTarget.id);
    setDeleteTarget(null);
    setBranches(await listCompanyBranches(companyId));
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary">Company Profile</h1>
          <p className="text-sm text-secondary mt-0.5">
            Manage your organization&apos;s core information, logo, and physical branches.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <CompanySelector />
          {savedNotice && (
            <span className="text-xs font-medium text-success-600 dark:text-success-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" /> {savedNotice}
            </span>
          )}
        </div>
      </div>

      {error && <OrgErrorBanner message={error} />}

      {loading || companyLoading ? (
        <div className="space-y-6">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : !companyId ? (
        <EmptyState
          icon={Building2}
          title="No Company Selected"
          description="Select or create a company to manage its profile and branch locations."
        />
      ) : (
        <>
          {/* Logo + basic info */}
          <Card>
            <CardHeader>
              <CardTitle>Organization Identity</CardTitle>
            </CardHeader>
            <CardBody>
              <div className="flex flex-col sm:flex-row gap-6">
                {/* Logo upload */}
                <div className="flex flex-col items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleLogoSelected}
                  />
                  <button
                    type="button"
                    disabled={!canEdit || uploadingLogo}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-24 w-24 rounded-2xl border-2 border-dashed border-strong flex items-center justify-center bg-[rgb(var(--bg-muted))] hover:border-accent-500 transition-colors cursor-pointer group overflow-hidden disabled:opacity-60 disabled:cursor-not-allowed"
                    title={canEdit ? 'Click to upload company logo' : 'Company logo'}
                  >
                    {logoPreviewUrl ? (
                      <img
                        src={logoPreviewUrl}
                        alt={name || 'Company logo'}
                        className="h-full w-full object-contain p-1.5"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-muted group-hover:text-accent-600 transition-colors">
                        <Upload className="h-6 w-6" />
                        <span className="text-[10px] font-medium">
                          {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                        </span>
                      </div>
                    )}
                  </button>
                  <p className="text-[11px] text-muted text-center max-w-[130px]">
                    {uploadingLogo
                      ? 'Uploading to storage...'
                      : 'PNG, JPEG, or WebP (max 1MB)'}
                  </p>
                </div>

                {/* Form */}
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Company Name *</Label>
                    <Input
                      value={name}
                      disabled={!canEdit}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Demo Corp"
                    />
                  </div>
                  <div>
                    <Label>Legal Entity Name</Label>
                    <Input
                      value={legalName}
                      disabled={!canEdit}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="e.g. Demo Corp Pty Ltd"
                    />
                  </div>
                  <div>
                    <Label>Industry</Label>
                    <Select
                      value={industry}
                      disabled={!canEdit}
                      onChange={(e) => setIndustry(e.target.value)}
                    >
                      {INDUSTRY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Company Size</Label>
                    <Select
                      value={companySize}
                      disabled={!canEdit}
                      onChange={(e) => setCompanySize(e.target.value)}
                    >
                      {SIZE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Founded Year</Label>
                    <Input
                      type="number"
                      min={1800}
                      max={2100}
                      value={foundedYear}
                      disabled={!canEdit}
                      onChange={(e) => setFoundedYear(e.target.value)}
                      placeholder="e.g. 2020"
                    />
                  </div>
                  <div>
                    <Label>Website</Label>
                    <Input
                      value={website}
                      disabled={!canEdit}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://company.com"
                    />
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>

          {/* Branches */}
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div>
                <CardTitle>Branches & Locations</CardTitle>
                <p className="text-xs text-muted mt-0.5">
                  Physical offices and locations for this organization
                </p>
              </div>
              {canCreate && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setShowAddBranch((s) => !s)}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Branch
                </Button>
              )}
            </CardHeader>
            <CardBody className="p-0">
              {showAddBranch && canCreate && (
                <div className="px-5 py-4 border-b border-base bg-[rgb(var(--bg-muted))]">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <Label>Branch Name *</Label>
                      <Input
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="e.g. Dhaka Gulshan Office"
                      />
                    </div>
                    <div>
                      <Label>Address / City</Label>
                      <Input
                        value={newBranchAddress}
                        onChange={(e) => setNewBranchAddress(e.target.value)}
                        placeholder="e.g. Road 71, Gulshan-2, Dhaka"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="md"
                        disabled={branchBusy || !newBranchName.trim()}
                        onClick={handleAddBranch}
                      >
                        <Check className="h-4 w-4" /> Save
                      </Button>
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => setShowAddBranch(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                  <label className="mt-3 inline-flex items-center gap-2 text-xs text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newBranchIsHq}
                      onChange={(e) => setNewBranchIsHq(e.target.checked)}
                    />
                    Set as company Headquarters (HQ)
                  </label>
                </div>
              )}

              {branches.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Building2}
                    title="No Branches Configured"
                    description="Add your company headquarters or office branches to assign employees and configure geofencing."
                    compact
                  />
                </div>
              ) : (
                <div className="divide-y divide-[rgb(var(--border-base))]">
                  {branches.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center gap-3 px-5 py-3.5 hover:bg-[rgb(var(--bg-hover))] transition-colors group"
                    >
                      <div className="h-10 w-10 rounded-lg bg-accent-50 dark:bg-accent-950/40 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5 text-accent-600 dark:text-accent-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-primary">
                            {b.name}
                          </span>
                          {b.isHq && <Badge tone="accent">Headquarters</Badge>}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-secondary mt-0.5">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>{b.address || 'No address specified'}</span>
                        </div>
                      </div>
                      <Badge tone="neutral">{b.employeeCount} employees</Badge>
                      {!b.isHq && canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={branchBusy}
                          onClick={() => handleSetHq(b)}
                          title="Set as Headquarters"
                        >
                          <Star className="h-3.5 w-3.5 mr-1" />
                          Set HQ
                        </Button>
                      )}
                      {!b.isHq && canDelete && (
                        <button
                          type="button"
                          disabled={branchBusy}
                          onClick={() => setDeleteTarget(b)}
                          aria-label={`Delete ${b.name}`}
                          className="text-muted hover:text-error-600 p-1.5 rounded-lg hover:bg-error-50 dark:hover:bg-error-950/40 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          {/* Save bar */}
          {canEdit && (
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={handleCancelEdit} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSaveProfile} disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Branch"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Branches with assigned employees cannot be deleted.`
            : undefined
        }
        confirmLabel="Delete Branch"
        tone="danger"
        onConfirm={handleConfirmDeleteBranch}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
