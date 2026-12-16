# Dummy & Mock Data Removal Tasklist

> Goal: Remove all remaining hardcoded/mock/dummy data across the monorepo and wire every screen to real multi-tenant, database-backed, rule-resolved APIs (`tenanted`, `audit-logged`, and with honest empty/error states).
>
> Execute tasks **strictly one-by-one** upon user command. Keep `AGENTS.md` rules (multi-tenancy, Rule Resolver chain, effective dating, sequential builds `ektar por ekta`).

---

## Summary Progress

| Group | Total | Done | Remaining |
| --- | ---: | ---: | ---: |
| 1. Admin / Company Portal (`apps/admin`) | 12 | 9 | 3 |
| 2. Super Admin Platform (`apps/platform`) | 6 | 4 | 2 |
| 3. Backend API (`apps/api`) | 1 | 1 | 0 |
| 4. "Coming Soon" Modules & Integrations | 7 | 7 | 0 |
| 5. Platform Global Defaults (Country / Currency / Language) | 1 | 1 | 0 |
| **Total** | **27** | **22** | **5** |

---

## Group 1: Admin / Company Portal (`apps/admin`)

### [x] T-01 — Pay Schedules & Payroll Calendar (`/payroll/schedules`)
- **UI File:** `apps/admin/src/pages/payroll/PaySchedulePage.tsx`
- **Status:** Completed — Added multi-tenant `PaySchedule` Prisma model & migration (`20261216000000_add_pay_schedules`), `PaySchedulesController` / `PaySchedulesService` with audit logging & RBAC, shared `@hrm/shared-types` contracts, live KPI calculation (`Active Pay Schedules`, `Covered Employees`, `Next Cut-off Milestone`, `Next Pay Disbursement`), real `PayrollPeriods` calendar + period creation modal, and honest empty states with zero dummy data.

---

### [x] T-02 — Payroll Formula Builder (`/payroll/formulas`)
- **UI File:** `apps/admin/src/pages/payroll/FormulaBuilderPage.tsx`
- **Status:** Completed — Built recursive-descent sandbox AST parser (`formula-expression-parser.ts`) compiling human-readable expressions directly into `PayFormulaRule` AST, CRUD & Decimal sandbox evaluation endpoints (`/companies/:companyId/payroll-rules`) on `PayrollRule` (`payroll_rules`) with effective dating (`effectiveFrom`, `effectiveTo`), version auto-bumping (`v1.0` → `v1.1`), read-only Country Rule inheritance + Company Override flow, RBAC & audit logging, and wired `FormulaBuilderPage.tsx` cleanly to live APIs.

---

### [x] T-03 — Payroll Tax Profiles (`/payroll/tax-profiles`)
- **UI File:** `apps/admin/src/pages/payroll/TaxProfilesPage.tsx`
- **Status:** Completed — Built `PayrollTaxProfilesController` / `PayrollTaxProfilesService` (`/companies/:companyId/tax-profiles`, `export.csv`, `PATCH :employeeId`) resolving published country/state `TaxBracket` slabs via `Country` / `StateProvince`, computing projected annual gross from active `SalaryStructure` earnings and progressive `Decimal` tax liability, enforcing AES field-level encryption & masked Tax IDs (`****`), adding audited CSV export & printable withholding statement, and removing all `taxProfiles` mock data and US Federal IRS dummy brackets from `TaxProfilesPage.tsx`.

---

### [x] T-04 — Payroll Payment Batches (`/payroll/payment-batches`)
- **UI File:** `apps/admin/src/pages/payroll/PaymentBatchPage.tsx`
- **Status:** Completed — Extended `PaymentBatchesService` / `PaymentBatchesController` with company currency, payroll period metadata, masked bank account (`****`) lookup, and SHA-256 audited CSV export (`/companies/:companyId/payment-batches/:batchId/export.csv`); wired `PaymentBatchPage.tsx` to live batch creation, submit (`draft → pending`), mark paid/failed transitions, itemized search/filter, and CSV download; deleted `apps/admin/src/data/payrollData.ts` completely after verifying zero remaining references across the repo.

---

### [x] T-05 — Biometric & Attendance Devices (`/attendance/devices`)
- **UI File:** `apps/admin/src/pages/attendance/DevicesPage.tsx`
- **Status:** Completed — Added multi-tenant `AttendanceDevice` Prisma model & migration (`20261216010000_add_attendance_devices`), registered `'AttendanceDevice'` in `TENANT_SCOPED_MODELS`, added shared contracts in `@hrm/shared-types`, implemented `AttendanceDevicesController` / `AttendanceDevicesService` (`/companies/:companyId/attendance-devices`, `heartbeat`, AES-encrypted & masked `deviceToken` via `SensitiveFieldService`, RBAC `@RequirePermission`, audit logs), wired `DevicesPage.tsx` to live APIs + real company employees/locations with honest empty state, and deleted `apps/admin/src/data/attendanceData.ts`.

---

### [ ] T-06 — Geofence Zones (`/attendance/geofence`)
- **UI File:** `apps/admin/src/pages/attendance/GeofencePage.tsx`
- **Dummy Data Found:** Inline `initialZones` array (`San Francisco HQ`, `New York Office`, `Acme-Corp-5G`).
- **Implementation Task:** Add/connect tenant-scoped geofence zones & allowed Wi-Fi/GPS rules API per branch/department; remove `initialZones`.

---

### [x] T-07 — Attendance Clock-In Methods (`/attendance/methods`)
- **UI File:** `apps/admin/src/pages/attendance/AttendanceMethodsPage.tsx`
- **Status:** Completed — Added multi-tenant `AttendanceCapturePolicy` Prisma model & migration (`20261216020000_add_attendance_capture_policies`), registered `'AttendanceCapturePolicy'` in `TENANT_SCOPED_MODELS`, added shared contracts in `@hrm/shared-types`, built `AttendanceCapturePolicyController` / `AttendanceCapturePolicyService` (`/companies/:companyId/attendance-capture-policy`, RBAC `@RequirePermission`, audit logging, plus live active `AttendanceDevice` & geofenced `Location` counts), and wired `AttendanceMethodsPage.tsx` to load/persist channels, anti-fraud toggles, biometric threshold, QR expiry, and GPS tolerance meters in Postgres.

---

### [ ] T-08 — Overtime Rules (`/attendance/ot-rules`)
- **UI File:** `apps/admin/src/pages/attendance/OTRulesPage.tsx`
- **Dummy Data Found:** Inline `initialRules` local state and non-persisting `Save Changes` button.
- **Implementation Task:** Wire OT multipliers and caps to the effective-dated Rule Resolver (`Country Rules → Company Policy`) API.

---

### [x] T-09 — Company Profile & Branches (`apps/admin/src/pages/org/CompanyProfilePage.tsx`)
- **UI File:** `apps/admin/src/pages/org/CompanyProfilePage.tsx`
- **Status:** Completed — Extended `Company` (`legal_name`, `industry`, `company_size`, `founded_year`, `website`, `logo_storage_key`) and `Location` (`is_hq`) via migration `20261216030000_add_company_profile_and_branch_hq`; added `@hrm/shared-types` contracts, `OrganizationController` / `OrganizationService` endpoints (`/organization/companies/:companyId/profile`, `/logo` upload & authenticated read via `StorageService` with PNG/JPEG/WebP magic-byte validation, and `/locations` CRUD with HQ & active-employee delete protection and audit logs); wired `CompanyProfilePage.tsx` to live APIs and removed all hardcoded `Acme Corporation` & `branches` dummy data.

---

### [ ] T-10 — Scheduled Reports & Export Templates (`/reports`, `/reports/scheduled`, `/reports/export`)
- **UI File:** `apps/admin/src/pages/reports/ReportsHubPage.tsx`
- **Dummy Data Found:** Imports `scheduledReports` and `exportTemplates` from `apps/admin/src/data/reportsData.ts` plus hardcoded recipient placeholder `cfo@acme.com, vp.hr@acme.com` (note: `getReportCatalog()` is already wired).
- **Implementation Task:** Persist scheduled report jobs and export templates via backend API; delete `apps/admin/src/data/reportsData.ts`.

---

### [x] T-11 — Settings Hub Security, Integrations & Backup Tabs (`/settings/security`, `/settings/integrations`, `/settings/backup`)
- **UI File:** `apps/admin/src/pages/settings/SettingsHubPage.tsx`
- **Status:** Completed — Built `TenantHubSettingsController` / `TenantHubSettingsService` (`/settings/hub/security`, `/settings/hub/integrations`, `/settings/hub/backups`, `/settings/hub/backups/export`) backed by `TenantSetting`, `AuditLog` (`module: 'auth'`), `DataRequest` (`type: 'tenant_export'`), `BackupRun`, and AES-encrypted connector webhook URLs (`SensitiveFieldService`); wired General System Settings (`timezone`, `dateFormat`, `numberFormat`) to `Company`; removed all mock state & fake `alert()` calls; and deleted `apps/admin/src/data/settingsData.ts` after verifying zero references.

---

### [x] T-12 — Dead Mock Data Files Cleanup (`apps/admin/src/data/`)
- **Status:** Completed — Deleted unused `apps/admin/src/data/essData.ts` and `apps/admin/src/data/mockData.ts` (along with `payrollData.ts`, `attendanceData.ts`, and `settingsData.ts` already deleted in T-04/T-05/T-11), verified zero remaining TypeScript references, and confirmed `@hrm/admin` typecheck & Vite build pass cleanly. Only `reportsData.ts` remains in `apps/admin/src/data/` for **T-10**.

---

## Group 2: Super Admin Platform (`apps/platform`)

### [ ] T-13 — Platform Billing Workspace (`/billing`)
- **UI File:** `apps/platform/src/pages/platform/PlatformBillingPage.tsx` (rendered by `PlatformShell.tsx` for `case 'billing'`)
- **Dummy Data Found:** Hardcoded `mockInvoices` array (`Acme Corporation`, `TechFlow Labs`, `INV-2026-1082`, etc.).
- **Implementation Task:** Replace `mockInvoices` and static billing metrics with live `/platform/invoices`, `/platform/subscriptions`, and `/platform/payments` API calls.

---

### [x] T-14 — Tenant Isolation & Data Residency (`/tenant-isolation`)
- **UI File:** `apps/platform/src/pages/platform/TenantIsolationPage.tsx`
- **Status:** Completed — Implemented `PlatformIsolationController` / `PlatformIsolationService` (`/platform/isolation`, `PUT /platform/isolation/defaults`, `POST /platform/isolation/:tenantId/verify`) backed by live `Tenant`, `BackupRun`, and `PlatformSetting` (`provisioning_defaults`) with audit logging; added `@hrm/shared-types` contracts; and wired `TenantIsolationPage.tsx` to real isolation metrics, dynamic `/platform/countries`, persisted module/trial defaults, and live boundary verification checks (removing all `tn_acme_8f21` / `tn_techflow_49aa` mock data).

---

### [x] T-15 — Tenants Directory Mock Initialization & Fallback (`/tenants`)
- **UI File:** `apps/platform/src/pages/platform/TenantsPage.tsx`
- **Status:** Completed — Added real `ownerEmail` & `ownerName` lookup to `PlatformTenantsService.listTenantsPaged()` and `PlatformTenantSummary` (`@hrm/shared-types`); removed `initialTenants` mock list, synthesized `admin@${ct.subdomain}.com`, and static country fallback from `TenantsPage.tsx`; wired `isLoading` loading state, honest empty state, and dynamic `/platform/countries` filtering.

---

### [x] T-16 — Platform Announcements Targeting & Simulator Presets (`/platform-announcements`)
- **UI File:** `apps/platform/src/pages/platform/PlatformAnnouncementsPage.tsx`
- **Status:** Completed — Removed hardcoded `AVAILABLE_PLANS`, `AVAILABLE_COUNTRIES`, and `SAMPLE_TENANTS` (`MONO Bangladesh Ltd`, `Acme Australia Pty`, `Globex Software US`); wired announcement targeting, push broadcast targeting, and the Tenant Admin Viewport Simulator to live `listPlatformPlans()`, `listCountries()`, and `usePlatformTenant().tenants` APIs.

---

### [ ] T-17 — Sandbox Tenants & Platform Client Mock Fallbacks (`/sandbox-tenants`, `/dashboard`)
- **Files Found:**
  - `apps/platform/src/pages/platform/SandboxTenantsPage.tsx` (`SAMPLE_COUNTRIES`)
  - `apps/platform/src/lib/api-client.ts` (`MOCK_SANDBOX_TENANTS` / `sandboxTenantsStore` + `MOCK_PLATFORM_DASHBOARD` silent fallback on API failure)
- **Implementation Task:** Load countries from `/platform/countries`, remove silent mock fallback arrays (`MOCK_SANDBOX_TENANTS`, `MOCK_PLATFORM_DASHBOARD`), and surface clear error + retry UI when API calls fail.

---

### [x] T-18 — Legacy Mock Auth Fallback & Unused Control Panel (`apps/platform`)
- **Status:** Completed — Removed `SEEDED_MOCK_PLATFORM_USERS`, `mock_platform_token_*` fallbacks, and unused `isProductionMode` import from `apps/platform/src/lib/api-client.ts` so `platformLogin()` and `platformVerify2fa()` strictly require real backend JWT/2FA auth; deleted unused `apps/platform/src/pages/platform/PlatformControlPanelPage.tsx`; and verified `@hrm/platform` typecheck & build pass cleanly.

---

## Group 3: Backend API (`apps/api`)

### [x] T-19 — Stripe Mock Payment Provider & Data-Request Placeholder Archive URLs
- **Status:** Completed — Updated `StripePaymentProvider` (`apps/api/src/billing/payment-provider/stripe-payment.provider.ts`) to resolve Stripe credentials from env or encrypted DB `PlatformSetting` (`PlatformSettingCategory.billing`), rejecting unconfigured customer/charge requests with `PAYMENT_GATEWAY_NOT_CONFIGURED` / `gateway_not_configured` in production/strict mode instead of faking `cus_mock_*` / `pi_mock_*`; updated `PlatformBackupsService` & `PlatformBackupsController` (`apps/api/src/platform/backups/`) to compile real tenant export archives, store them via `StorageService` with exact byte sizes and real `/api/v1/platform/backups/data-requests/:id/download` URLs (zero `'placeholder'` URLs), and serve the real stored/compiled archive on download.

---

## Group 4: "Coming Soon" Modules, Placeholders & Roadmap Connectors

### [x] T-20 — Statutory Baselines Matrix (`/statutory-rules` in Platform Portal)
- **Found In:**
  - `apps/platform/src/config/navigation.ts` (lines 394–404: `key: 'statutory-rules'`, `label: 'Statutory Baselines'`, `isPlaceholder: true`, `badge: 'Coming soon'`)
  - `apps/platform/src/components/layout/PlatformShell.tsx` (lines 172 & 285: renders `<ComingSoonPlaceholder />`)
- **Implementation Task:** Build a live Cross-Jurisdiction Labor Compliance Matrix & Overtime/Leave/Tax Baseline viewer & editor backed by `CountryRule` & `RuleVersion` APIs (`apps/api/src/platform/countries/`), remove `isPlaceholder: true` and `Coming soon` badge, and wire its route in `PlatformShell.tsx`.

---

### [x] T-21 — QuickBooks Online & Tally Direct Accounting Connectors (`AccountingConnectionsPage.tsx`)
- **Found In:**
  - `apps/admin/src/pages/operations/AccountingConnectionsPage.tsx` (lines 251–265 & line 550: `QuickBooks` card using default `badge = 'Coming soon'`; `Tally` currently CSV-only)
  - `apps/website/src/data/integrations.ts` (`quickbooks-online`, `tally` marked `status: 'coming_soon'`)
- **Implementation Task:** Implement QuickBooks Online OAuth 2.0 + COA account mapping & journal sync service (alongside Xero), add Tally XML/API export/sync support, remove `"Coming soon"` badges, and update live connector status.

---

### [x] T-22 — Direct Bank Transfer Rails & Payment Batch File Export
- **Found In:**
  - `apps/website/src/data/integrations.ts` (line 100: `bank-transfer-rails` — `Direct Bank Transfer APIs (NACHA / Local Rails)` marked `'coming_soon'`)
  - Pairs with **T-04** (`apps/admin/src/pages/payroll/PaymentBatchPage.tsx`)
- **Implementation Task:** Add real bank disbursement export generators (NACHA ACH / BACS / SEPA / local Bangladesh BEFTN/EFT CSV) and webhook/reconciliation status tracking for finalized payroll runs.

---

### [x] T-23 — Biometric Terminals Hardware Gateway & Push/Pull Sync Agent
- **Found In:**
  - `apps/website/src/data/integrations.ts` (line 182: `biometric-hardware` marked `'coming_soon'`)
  - Pairs with **T-05** (`apps/admin/src/pages/attendance/DevicesPage.tsx`)
- **Implementation Task:** Implement authenticated biometric/RFID device webhook ingestion + ZKTeco/push-protocol punch normalization into `AttendanceRecord` with `local_id` idempotency and clock-skew anomaly detection.

---

### [x] T-24 — Enterprise SSO (SAML 2.0 / OIDC) Authentication
- **Found In:**
  - `apps/website/src/data/integrations.ts` (line 251: `enterprise-sso` marked `'coming_soon'`)
  - Pairs with **T-11** (`apps/admin/src/pages/settings/SettingsHubPage.tsx` — hardcoded `ssoEnabled` toggle)
- **Implementation Task:** Add tenant-scoped SAML 2.0 / OIDC IdP configuration (encrypted client secret / metadata XML), SSO login callback endpoints in `@hrm/api`, and tenant portal SSO sign-in button & settings panel.

---

### [x] T-25 — Google Calendar & Microsoft Outlook Leave/Shift Sync
- **Found In:**
  - `apps/website/src/data/integrations.ts` (line 238: `calendar-sync` marked `'coming_soon'`)
- **Implementation Task:** Implement tenant/employee OAuth or iCal `.ics` calendar feed + optional Google/Microsoft Graph sync for approved leaves, holidays, and shift schedules.

---

### [x] T-26 — Website & In-App "Coming Soon" Status Sync & Cleanup
- **Found In:**
  - `apps/admin/src/pages/ComingSoonPage.tsx` & `apps/admin/src/pages/ConstructionPage.tsx` (currently orphaned placeholder components with zero routes)
  - `apps/website/src/i18n/dictionaries/en.ts` (lines 438 & 447), `bn.ts` (lines 436 & 445), `features.en.ts` (lines 181, 303, 438–513, 618, 722, 753–810), and `integrations.ts` (line 154 `sms-gateway` — check against live platform SMS provider config) — several features already built in Admin/API (ATS/Recruitment, Interviews, Offers, Onboarding Checklists, Assets, Expenses, Help Center, Visual Workflow Builder, Project Timesheets) are still labeled `coming_soon` on the marketing website!
- **Implementation Task:**
  1. Remove orphaned `ComingSoonPage.tsx`, `ConstructionPage.tsx`, and `ComingSoonPlaceholder.tsx` (once **T-20** is live).
  2. Flip already-implemented features & SMS/integrations in `apps/website` dictionaries (`en.ts`, `bn.ts`, `features.en.ts`, `features.bn.ts`, `integrations.ts`, plus CMS synced pages) from `'coming_soon'` to `'live'` and add `Live` status for newly finished modules from **T-20 → T-25**.

---

## Group 5: Platform Global Defaults (Country / Currency / Language)

### [x] T-27 — Platform-Configurable Default Country, Currency & Language (Replace Hardcoded `AUS` / `AUD` / `'en'`)
- **Problem:** Currently `AUS` / `AU`, `AUD`, and `'en'` are hardcoded as defaults across backend services, new tenant provisioning, exchange rates, and Admin UI fallbacks instead of being configurable by the Platform Admin.
- **Exact Places Found:**
  - **Platform Settings (`apps/platform` & `apps/api/src/platform/settings/`):** Add a **Localization & Regional Defaults** configuration in `PlatformSettings` (`defaultCountryIso`, `defaultCurrencyCode`, `defaultLanguage`, audit-logged) + public/authenticated settings endpoints.
  - **Backend Fallbacks (`apps/api`):**
    - `apps/api/src/currency/currency-payroll.service.ts` (lines 71 & 103 returning `'AUD'`)
    - `apps/api/src/platform/exchange-rates/platform-exchange-rates.service.ts` & `platform-exchange-rates.controller.ts` (hardcoded `'AUD'`)
    - `apps/api/src/platform/countries/platform-default-templates.service.ts` (line 462 `isoCode: 'AUS'`)
    - `apps/api/src/organization/setup/tenant-setup.service.ts` (line 259 `?? 'en'`)
    - `apps/api/src/accounting/contractor-accounting.service.ts`, `apps/api/src/assets/company-assets.service.ts`, `apps/api/src/contractors/contractor-contracts.service.ts`, `apps/api/src/contractors/contractor-payment-batches.service.ts`, `apps/api/src/contracts/employment-contracts.service.ts`, `apps/api/src/expenses/expense-claims.service.ts` (`?? 'AUD'` fallbacks should resolve `Company.currency` → `PlatformSettings.defaultCurrencyCode`)
  - **Platform UI (`apps/platform`):**
    - `apps/platform/src/pages/platform/PlatformSettingsPage.tsx` (add **Regional & Defaults** tab to select default country, currency, and language from live platform lists)
    - `apps/platform/src/components/tenants/CreateTenantWizard.tsx` (lines 95–96 `isoCode: 'AUS'`, `currency: 'AUD'`)
    - `apps/platform/src/pages/platform/PlatformExchangeRatesPage.tsx`, `ComplianceCalendarPage.tsx`, `RuleSandboxPage.tsx` (currently auto-select `'AU'` / `'AUS'` / `'AUD'`)
  - **Admin UI (`apps/admin`):**
    - Read tenant/company currency & language instead of hardcoded `'AUD'` / `'en-AU'` / `'en'` in: `TenantSetupWizardPage.tsx` (line 130), `AccountingIntegrationPage.tsx` (line 112 `'en-AU'` / `'AUD'`), `MyExpensesPage.tsx`, `AssetManagementPage.tsx`, `BenefitsPage.tsx`, `CurrencySettingsPage.tsx`, `VendorContractorPage.tsx`, `ContractorContractModal.tsx`, `ContractorInvoiceFormModal.tsx`, `ContractorPaymentTermsModal.tsx`, `ExpenseClaimSubmitModal.tsx`, `LifecycleActionPanel.tsx`, `OffboardingAssetsCard.tsx`, `contract-form.ts`, `lifecycle-actions.ts`
  - **Website & Shared Types (`apps/website`, `packages/shared-types`):**
    - `apps/website/src/api/client.ts` (line 221 `'USD'` fallback), `apps/website/src/lib/cms-site-settings.ts` (`'en'` fallback), `packages/shared-types/src/country-config.ts` (line 3508 `|| 'AUS'`)
- **Implementation Task:**
  1. Add `defaultCountryIso`, `defaultCurrencyCode`, and `defaultLanguage` to Platform Settings DB/service/API (with safe initial seed fallback & audit log).
  2. Build UI controls in `PlatformSettingsPage.tsx` so Super Admin can change the default Country, Currency, and Language anytime.
  3. Update new-tenant signup, `CreateTenantWizard`, `TenantSetupWizard`, API currency/template fallbacks, Admin money formatters, and Website fallback metadata to resolve `Company setting → Platform setting` instead of hardcoded `AUS`/`AUD`/`en`.


