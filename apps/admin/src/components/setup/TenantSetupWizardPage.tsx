import { useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  Palette,
  Plus,
  Rocket,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  TenantSetupStatusView,
  TenantSetupStepKey,
  TenantSetupWorkDay,
} from '@hrm/shared-types';
import {
  completeTenantSetup,
  saveSetupBranding,
  saveSetupCompanyProfile,
  saveSetupLocationsDepartments,
  saveSetupWorkSchedule,
} from '@/lib/organization-api';
import { ApiError } from '@/lib/tenant-api-client';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Form';

interface Props {
  initialStatus: TenantSetupStatusView;
  onCompleted: (finalStatus: TenantSetupStatusView) => Promise<void> | void;
  onLogout: () => void;
}

const STEP_ICONS: Record<TenantSetupStepKey, typeof Building2> = {
  company_profile: Building2,
  locations_departments: MapPin,
  work_schedule: Clock,
  branding: Palette,
  team_invite: UserPlus,
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const TIMEZONES = [
  'Asia/Dhaka',
  'Asia/Singapore',
  'Australia/Sydney',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
];

const WORK_DAY_OPTIONS: Array<{ key: TenantSetupWorkDay; label: string }> = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

const DEPARTMENT_PRESETS = [
  'Human Resources',
  'Engineering',
  'Operations',
  'Finance',
  'Sales & Marketing',
];

const COLOR_PRESETS = ['#2563EB', '#0F766E', '#4F46E5', '#D97706', '#DC2626', '#0F172A'];

function errText(err: unknown, fallback: string): string {
  if (err instanceof ApiError || err instanceof Error) return err.message;
  return fallback;
}

export function TenantSetupWizardPage({ initialStatus, onCompleted, onLogout }: Props) {
  const [status, setStatus] = useState<TenantSetupStatusView>(initialStatus);
  const [activeStepIndex, setActiveStepIndex] = useState(() => {
    const idx = initialStatus.steps.findIndex(
      (s) => s.key === initialStatus.progress.currentStep,
    );
    return idx >= 0 ? idx : 0;
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Company Profile
  const [tenantName, setTenantName] = useState(initialStatus.tenant.name);
  const [companyName, setCompanyName] = useState(initialStatus.company.name);
  const [financialYearStart, setFinancialYearStart] = useState(
    initialStatus.company.financialYearStart || 1,
  );
  const [timezone, setTimezone] = useState(initialStatus.company.timezone || 'UTC');
  const [dateFormat, setDateFormat] = useState(
    initialStatus.company.dateFormat || 'DD/MM/YYYY',
  );
  const [numberFormat, setNumberFormat] = useState(
    initialStatus.company.numberFormat || '1,234.56',
  );
  const [defaultLanguage, setDefaultLanguage] = useState(
    initialStatus.company.defaultLanguage || 'en',
  );

  // Step 2: Location & Departments
  const [locationName, setLocationName] = useState(
    initialStatus.locations[0]?.name || 'Headquarters',
  );
  const [locationAddress, setLocationAddress] = useState(
    initialStatus.locations[0]?.address || '',
  );
  const [departments, setDepartments] = useState<string[]>(
    initialStatus.departments.length > 0
      ? initialStatus.departments.map((d) => d.name)
      : ['Human Resources', 'Operations'],
  );
  const [newDepartment, setNewDepartment] = useState('');

  // Step 3: Work Schedule
  const [shiftName, setShiftName] = useState(
    initialStatus.workSchedule.shiftName || 'Standard Office Shift',
  );
  const [startTime, setStartTime] = useState(initialStatus.workSchedule.startTime || '09:00');
  const [endTime, setEndTime] = useState(initialStatus.workSchedule.endTime || '18:00');
  const [graceMinutes, setGraceMinutes] = useState(
    initialStatus.workSchedule.graceMinutes ?? 15,
  );
  const [workDays, setWorkDays] = useState<TenantSetupWorkDay[]>(
    initialStatus.workSchedule.workDays?.length
      ? initialStatus.workSchedule.workDays
      : ['mon', 'tue', 'wed', 'thu', 'fri'],
  );

  // Step 4: Branding (Optional)
  const [appTitle, setAppTitle] = useState(
    initialStatus.branding.appTitle || initialStatus.tenant.name,
  );
  const [primaryColor, setPrimaryColor] = useState(
    initialStatus.branding.primaryColor || '#2563EB',
  );
  const [emailSenderName, setEmailSenderName] = useState(
    initialStatus.branding.emailSenderName || initialStatus.tenant.name,
  );

  // Step 5: Optional First Employee + Launch
  const [empFirstName, setEmpFirstName] = useState('');
  const [empLastName, setEmpLastName] = useState('');
  const [empWorkEmail, setEmpWorkEmail] = useState('');
  const [empDepartment, setEmpDepartment] = useState('');

  const currentStep = status.steps[activeStepIndex] ?? status.steps[0];
  const mandatorySteps = status.steps.filter((s) => s.required);
  const mandatoryCompletedCount = mandatorySteps.filter((s) => s.completed).length;

  const goToStep = (index: number) => {
    setError(null);
    setActiveStepIndex(index);
  };

  const handleSaveCompanyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantName.trim() || !companyName.trim()) {
      setError('Workspace name and primary company name are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await saveSetupCompanyProfile({
        tenantName: tenantName.trim(),
        companyName: companyName.trim(),
        financialYearStart,
        timezone,
        dateFormat,
        numberFormat,
        defaultLanguage,
      });
      setStatus(updated);
      setActiveStepIndex(1);
    } catch (err) {
      setError(errText(err, 'Failed to save company profile.'));
    } finally {
      setSaving(false);
    }
  };

  const addDepartment = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    if (departments.some((d) => d.toLowerCase() === clean.toLowerCase())) return;
    setDepartments((prev) => [...prev, clean]);
    setNewDepartment('');
  };

  const handleSaveLocationsDepartments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationName.trim()) {
      setError('Primary office / branch name is required.');
      return;
    }
    if (departments.length === 0) {
      setError('Add at least one department to continue.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await saveSetupLocationsDepartments({
        locationName: locationName.trim(),
        locationAddress: locationAddress.trim() || undefined,
        locationTimezone: timezone,
        departments,
      });
      setStatus(updated);
      if (!empDepartment && updated.departments[0]) {
        setEmpDepartment(updated.departments[0].name);
      }
      setActiveStepIndex(2);
    } catch (err) {
      setError(errText(err, 'Failed to save office location and departments.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleWorkDay = (day: TenantSetupWorkDay) => {
    setWorkDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleSaveWorkSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftName.trim()) {
      setError('Default shift name is required.');
      return;
    }
    if (workDays.length === 0) {
      setError('Select at least one standard working day.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await saveSetupWorkSchedule({
        shiftName: shiftName.trim(),
        startTime,
        endTime,
        graceMinutes,
        workDays,
      });
      setStatus(updated);
      setActiveStepIndex(3);
    } catch (err) {
      setError(errText(err, 'Failed to save work schedule.'));
    } finally {
      setSaving(false);
    }
  };

  const handleBrandingSubmit = async (skip: boolean) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await saveSetupBranding(
        skip
          ? { skip: true }
          : {
              skip: false,
              appTitle: appTitle.trim() || undefined,
              primaryColor,
              emailSenderName: emailSenderName.trim() || undefined,
            },
      );
      setStatus(updated);
      setActiveStepIndex(4);
    } catch (err) {
      setError(errText(err, 'Failed to save workspace branding.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteSetup = async (skipInvite: boolean) => {
    if (!skipInvite && (!empFirstName.trim() || !empLastName.trim())) {
      setError('Enter both First Name and Last Name for your first employee, or click Skip & Open Dashboard.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await completeTenantSetup(
        skipInvite
          ? { skipInvite: true }
          : {
              skipInvite: false,
              firstEmployee: {
                firstName: empFirstName.trim(),
                lastName: empLastName.trim(),
                workEmail: empWorkEmail.trim() || undefined,
                departmentName: empDepartment || status.departments[0]?.name,
              },
            },
      );
      setStatus(updated);
      await onCompleted(updated);
    } catch (err) {
      setError(errText(err, 'Could not complete setup. Make sure all required steps are saved.'));
    } finally {
      setSaving(false);
    }
  };

  const StepField = ({
    label,
    required,
    children,
  }: {
    label: string;
    required?: boolean;
    children: ReactNode;
  }) => (
    <div className="space-y-1.5">
      <Label>
        {label}
        {required ? <span className="text-error-600 ml-0.5">*</span> : null}
      </Label>
      {children}
    </div>
  );

  return (
    <div
      data-testid="tenant-setup-wizard"
      className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/20 flex flex-col"
    >
      {/* Top Bar */}
      <header className="h-16 border-b border-base surface px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-accent-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-primary truncate">
              {status.tenant.name} — Initial Company Setup
            </div>
            <div className="text-xs text-muted truncate">
              Complete mandatory steps ({mandatoryCompletedCount}/{mandatorySteps.length}) to unlock your dashboard
            </div>
          </div>
        </div>

        <Button variant="ghost" size="sm" onClick={onLogout}>
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Stepper Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          {status.steps.map((step, idx) => {
            const Icon = STEP_ICONS[step.key];
            const isActive = idx === activeStepIndex;
            const firstIncompleteMandatoryIdx = status.steps.findIndex(
              (s) => s.required && !s.completed,
            );
            const canJump =
              idx <= activeStepIndex ||
              step.completed ||
              step.skipped ||
              firstIncompleteMandatoryIdx === -1 ||
              idx <= firstIncompleteMandatoryIdx;

            return (
              <button
                key={step.key}
                type="button"
                disabled={!canJump || saving}
                onClick={() => canJump && goToStep(idx)}
                className={`text-left rounded-xl border p-3 transition-all ${
                  isActive
                    ? 'border-accent-500 bg-accent-50/70 dark:bg-accent-950/30 shadow-sm'
                    : step.completed
                      ? 'border-success-300 dark:border-success-800 surface'
                      : 'border-base surface opacity-80'
                } ${canJump ? 'cursor-pointer hover:border-accent-400' : 'cursor-not-allowed opacity-50'}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div
                    className={`h-6 w-6 rounded-lg flex items-center justify-center text-xs font-bold ${
                      step.completed
                        ? 'bg-success-600 text-white'
                        : isActive
                          ? 'bg-accent-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-secondary'
                    }`}
                  >
                    {step.completed ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </div>
                  <Badge tone={step.required ? 'warning' : 'neutral'} className="text-[10px]">
                    {step.required ? 'Required' : step.skipped ? 'Skipped' : 'Optional'}
                  </Badge>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-primary truncate">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-secondary" />
                  <span className="truncate">{step.title}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Step Card */}
        <Card className="shadow-lg">
          <CardBody className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-base">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent-600">
                    Step {activeStepIndex + 1} of {status.steps.length}
                  </span>
                  <Badge tone={currentStep.required ? 'warning' : 'neutral'}>
                    {currentStep.required ? 'Mandatory Step' : 'Optional · Skippable'}
                  </Badge>
                </div>
                <h1 className="text-xl font-bold text-primary">{currentStep.title}</h1>
                <p className="text-sm text-secondary mt-0.5">{currentStep.description}</p>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-error-300 bg-error-50 dark:bg-error-950/30 dark:border-error-800 px-4 py-3 text-sm text-error-700 dark:text-error-300 flex items-start gap-2.5"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1: COMPANY PROFILE */}
            {currentStep.key === 'company_profile' && (
              <form onSubmit={(e) => void handleSaveCompanyProfile(e)} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <StepField label="Workspace Name" required>
                    <Input
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      placeholder="Acme Logistics Pty Ltd"
                      required
                    />
                  </StepField>

                  <StepField label="Primary Company / Entity Name" required>
                    <Input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Acme Logistics HQ"
                      required
                    />
                  </StepField>

                  <StepField label="Operating Country & Payroll Currency">
                    <Input
                      readOnly
                      disabled
                      value={
                        status.tenant.countryName
                          ? `${status.tenant.countryName} (${status.tenant.countryIso ?? ''}) · ${status.company.payrollBaseCurrency ?? status.tenant.currency ?? ''}`
                          : status.company.payrollBaseCurrency ?? 'Configured from country baseline'
                      }
                    />
                  </StepField>

                  <StepField label="Fiscal Year Start Month" required>
                    <Select
                      value={String(financialYearStart)}
                      onChange={(e) => setFinancialYearStart(Number(e.target.value))}
                    >
                      {MONTHS.map((m, i) => (
                        <option key={m} value={i + 1}>
                          {m}
                        </option>
                      ))}
                    </Select>
                  </StepField>

                  <StepField label="Company Timezone" required>
                    <Select
                      value={TIMEZONES.includes(timezone) ? timezone : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') setTimezone(e.target.value);
                      }}
                    >
                      {!TIMEZONES.includes(timezone) && (
                        <option value="custom">{timezone}</option>
                      )}
                      {TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </Select>
                  </StepField>

                  <StepField label="Date Format" required>
                    <Select
                      value={dateFormat}
                      onChange={(e) => setDateFormat(e.target.value)}
                    >
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </Select>
                  </StepField>

                  <StepField label="Number Format" required>
                    <Select
                      value={numberFormat}
                      onChange={(e) => setNumberFormat(e.target.value)}
                    >
                      <option value="1,234.56">1,234.56</option>
                      <option value="1.234,56">1.234,56</option>
                    </Select>
                  </StepField>

                  <StepField label="Default Portal Language" required>
                    <Select
                      value={defaultLanguage}
                      onChange={(e) => setDefaultLanguage(e.target.value)}
                    >
                      <option value="en">English (en)</option>
                      <option value="bn">বাংলা (bn)</option>
                    </Select>
                  </StepField>
                </div>

                <div className="flex justify-end pt-3 border-t border-base">
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Save & Continue
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            )}

            {/* STEP 2: LOCATIONS & DEPARTMENTS */}
            {currentStep.key === 'locations_departments' && (
              <form
                onSubmit={(e) => void handleSaveLocationsDepartments(e)}
                className="space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <StepField label="Primary Office / Branch Name" required>
                    <Input
                      value={locationName}
                      onChange={(e) => setLocationName(e.target.value)}
                      placeholder="Headquarters"
                      required
                    />
                  </StepField>

                  <StepField label="Office Address (Optional)">
                    <Input
                      value={locationAddress}
                      onChange={(e) => setLocationAddress(e.target.value)}
                      placeholder="Street, City, Postal Code"
                    />
                  </StepField>
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <Label>
                      Initial Departments <span className="text-error-600">*</span>
                    </Label>
                    <span className="text-xs text-muted">
                      {departments.length} department{departments.length === 1 ? '' : 's'} added
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      value={newDepartment}
                      onChange={(e) => setNewDepartment(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addDepartment(newDepartment);
                        }
                      }}
                      placeholder="Add department name (e.g. Engineering)"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => addDepartment(newDepartment)}
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {DEPARTMENT_PRESETS.filter(
                      (p) => !departments.some((d) => d.toLowerCase() === p.toLowerCase()),
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => addDepartment(preset)}
                        className="text-xs px-2.5 py-1 rounded-full border border-dashed border-strong text-secondary hover:text-primary hover:border-accent-500 transition-colors"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {departments.map((dept) => (
                      <span
                        key={dept}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-50 dark:bg-accent-950/40 border border-accent-200 dark:border-accent-800 text-xs font-semibold text-accent-700 dark:text-accent-300"
                      >
                        {dept}
                        <button
                          type="button"
                          aria-label={`Remove ${dept}`}
                          onClick={() =>
                            setDepartments((prev) => prev.filter((item) => item !== dept))
                          }
                          className="hover:text-error-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-base">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => goToStep(0)}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Save & Continue
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            )}

            {/* STEP 3: WORK SCHEDULE */}
            {currentStep.key === 'work_schedule' && (
              <form onSubmit={(e) => void handleSaveWorkSchedule(e)} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <StepField label="Default Shift Name" required>
                    <Input
                      value={shiftName}
                      onChange={(e) => setShiftName(e.target.value)}
                      placeholder="Standard Office Shift"
                      required
                    />
                  </StepField>

                  <StepField label="Late Arrival Grace Period (Minutes)" required>
                    <Input
                      type="number"
                      min={0}
                      max={180}
                      value={graceMinutes}
                      onChange={(e) => setGraceMinutes(Number(e.target.value) || 0)}
                    />
                  </StepField>

                  <StepField label="Shift Start Time" required>
                    <Input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      required
                    />
                  </StepField>

                  <StepField label="Shift End Time" required>
                    <Input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      required
                    />
                  </StepField>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>
                      Standard Working Days <span className="text-error-600">*</span>
                    </Label>
                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setWorkDays(['mon', 'tue', 'wed', 'thu', 'fri'])}
                        className="text-accent-600 hover:underline font-medium"
                      >
                        Mon–Fri
                      </button>
                      <button
                        type="button"
                        onClick={() => setWorkDays(['sun', 'mon', 'tue', 'wed', 'thu'])}
                        className="text-accent-600 hover:underline font-medium"
                      >
                        Sun–Thu
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {WORK_DAY_OPTIONS.map((d) => {
                      const active = workDays.includes(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => toggleWorkDay(d.key)}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                            active
                              ? 'bg-accent-600 text-white border-accent-600'
                              : 'surface border-base text-secondary hover:text-primary'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-base">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => goToStep(1)}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Save & Continue
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            )}

            {/* STEP 4: BRANDING (OPTIONAL / SKIPPABLE) */}
            {currentStep.key === 'branding' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <StepField label="Portal Display Title">
                    <Input
                      value={appTitle}
                      onChange={(e) => setAppTitle(e.target.value)}
                      placeholder="Acme HR Portal"
                    />
                  </StepField>

                  <StepField label="Outbound Email Sender Name">
                    <Input
                      value={emailSenderName}
                      onChange={(e) => setEmailSenderName(e.target.value)}
                      placeholder="People & Culture"
                    />
                  </StepField>
                </div>

                <div className="space-y-2">
                  <Label>Primary Accent Color</Label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-9 w-12 rounded border border-base cursor-pointer"
                    />
                    {COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Color ${hex}`}
                        onClick={() => setPrimaryColor(hex)}
                        style={{ backgroundColor: hex }}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          primaryColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-slate-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-base">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => goToStep(2)}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>
                  <div className="flex items-center gap-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => void handleBrandingSubmit(true)}
                    >
                      Skip for now
                    </Button>
                    <Button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleBrandingSubmit(false)}
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Save & Continue
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: TEAM KICKSTART & FINISH (OPTIONAL / SKIPPABLE) */}
            {currentStep.key === 'team_invite' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-success-200 dark:border-success-900 bg-success-50/70 dark:bg-success-950/20 p-4 space-y-2">
                  <div className="text-sm font-bold text-success-800 dark:text-success-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    Mandatory company setup is complete!
                  </div>
                  <p className="text-xs text-success-700 dark:text-success-400">
                    Your workspace has {status.counts.locations} location(s), {status.counts.departments} department(s), and {status.counts.shifts} work shift configured. Optionally add your first employee below, or skip straight to your dashboard.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <StepField label="Employee First Name (Optional)">
                    <Input
                      value={empFirstName}
                      onChange={(e) => setEmpFirstName(e.target.value)}
                      placeholder="Nadia"
                    />
                  </StepField>

                  <StepField label="Employee Last Name (Optional)">
                    <Input
                      value={empLastName}
                      onChange={(e) => setEmpLastName(e.target.value)}
                      placeholder="Rahman"
                    />
                  </StepField>

                  <StepField label="Work Email (Optional)">
                    <Input
                      type="email"
                      value={empWorkEmail}
                      onChange={(e) => setEmpWorkEmail(e.target.value)}
                      placeholder="nadia@company.com"
                    />
                  </StepField>

                  <StepField label="Department">
                    <Select
                      value={empDepartment || status.departments[0]?.name || ''}
                      onChange={(e) => setEmpDepartment(e.target.value)}
                    >
                      {status.departments.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </Select>
                  </StepField>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-base">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => goToStep(3)}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </Button>
                  <div className="flex items-center gap-2.5">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving}
                      onClick={() => void handleCompleteSetup(true)}
                    >
                      Skip & Open Dashboard
                    </Button>
                    {(empFirstName.trim() || empLastName.trim()) && (
                      <Button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleCompleteSetup(false)}
                      >
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
                        Add Employee & Open Dashboard
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </main>
    </div>
  );
}
