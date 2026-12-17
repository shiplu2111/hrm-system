# Remaining Dummy Data Removal & Phase 2 Features Tasklist

> **Execution Rule:** Execute tasks **strictly one-by-one** upon user command (`R-01`, `R-02`, ...). Follow `AGENTS.md` (multi-tenancy, Rule Resolver chain, AES-256-GCM encryption for secrets, audit logging, sequential builds `ektar por ekta`).

---

## Summary Progress

| Category | Total | Done | Remaining |
| --- | ---: | ---: | ---: |
| 1. Admin Portal Dummy Data Removal | 3 | 3 | 0 |
| 2. Phase 2 Integrations & Enterprise Connectors | 3 | 3 | 0 |
| **Total** | **6** | **6** | **0** |

---

## 1. Admin Portal Dummy Data Removal

### [x] R-01 — Dynamic Overtime Rules (`OTRulesPage.tsx` + Rule Resolver API)
- **Scope:** `apps/api/src/attendance/` (or `apps/api/src/organization/`), `apps/admin/src/pages/attendance/OTRulesPage.tsx`, `apps/admin/src/config/shell-navigation.ts`
- **Brief:**
  - Replace hardcoded `initialRules` (`Weekday OT`, `Weekend OT`, `Holiday OT`, `Night OT`) in `OTRulesPage.tsx` with live company-scoped OT rule resolution (`Global Default → Country Rules → State/Province Rules → Company Policy`) and `PUT/PATCH` persistence to `CompanyRule` (with `effectiveFrom` / `effectiveTo` + audit log).
  - Add **Overtime Rules** to the **Attendance** sidebar menu and verify Save/Reload persistence via Playwright.

### [x] R-02 — Dynamic Scheduled Reports (`ReportsHubPage.tsx` + BullMQ/Prisma)
- **Scope:** `apps/api/src/reports/`, `apps/admin/src/lib/reports-api.ts`, `apps/admin/src/pages/reports/ReportsHubPage.tsx`, `apps/admin/src/data/reportsData.ts`
- **Brief:**
  - Add tenant-scoped `ScheduledReport` persistence + CRUD endpoints (`GET/POST/PATCH/DELETE /companies/:companyId/reports/scheduled`) with BullMQ/cron dispatch.
  - Replace `scheduledReports` and `cfo@acme.com, vp.hr@acme.com` dummy state in `ReportsHubPage.tsx` with live API calls and verify in Playwright.

### [x] R-03 — Live Data Import & Export (`ReportsHubPage.tsx` + Cleanup `reportsData.ts`)
- **Scope:** `apps/api/src/reports/` (or `apps/api/src/employees/`), `apps/admin/src/pages/reports/ReportsHubPage.tsx`, `apps/admin/src/data/reportsData.ts`
- **Brief:**
  - Connect **Data Import** wizard to real CSV/JSON upload, server-side row validation preview, and batch import execution (remove hardcoded `employee_batch_aug2024.csv`).
  - Connect **Data Export** templates to real backend CSV/JSON download endpoints (`exportTemplates` from live API catalog) and delete `apps/admin/src/data/reportsData.ts` completely.

---

## 2. Phase 2 Integrations & Enterprise Connectors

### [x] R-04 — Enterprise SAML / OIDC Single Sign-On (SSO)
- **Scope:** `apps/api/src/auth/`, `apps/api/prisma/schema.prisma`, `apps/admin/src/pages/settings/`, `apps/website/src/i18n/dictionaries/`
- **Brief:**
  - Implement tenant-scoped SSO provider configuration (OIDC / SAML 2.0 metadata, client secret encrypted with AES-256-GCM, `@RequirePermissions()`, `Enterprise` feature gate).
  - Add Company Portal **Sign in with SSO** flow and Admin SSO configuration UI; remove `Coming soon` badge from Website SSO copy once live.

### [x] R-05 — QuickBooks Online & Tally ERP/Prime Connectors
- **Scope:** `apps/api/src/accounting/`, `apps/admin/src/pages/operations/AccountingConnectionsPage.tsx`, `apps/website/src/i18n/dictionaries/`
- **Brief:**
  - Add QuickBooks Online OAuth 2.0 / journal push adapter and Tally ERP/Prime XML/JSON voucher export adapter (encrypted credentials, audit logged).
  - Wire into `AccountingConnectionsPage.tsx` and update Website integrations status from `Coming soon` to live.

### [x] R-06 — Biometric / QR Terminal Attendance Gateways
- **Scope:** `apps/api/src/attendance/`, `apps/admin/src/pages/attendance/`, `apps/website/src/i18n/dictionaries/`
- **Brief:**
  - Add Attendance Terminal Device registration (per location, hashed API key / webhook secret, `local_id` idempotency into `AttendanceSyncEvent` + server-side timestamp verification).
  - Add Admin UI for managing Biometric/QR terminals and update Website status from `Coming soon` to live.
