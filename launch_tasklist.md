# MonoHR Launch Readiness & Early Access Tasklist

> **Execution Rule:** Execute tasks **strictly one-by-one** upon user command (`L-01`, `L-02`, ...). Follow `AGENTS.md` (multi-tenancy, Rule Resolver chain, AES-256-GCM encryption for secrets, audit logging, sequential builds `ektar por ekta`).

---

## Summary Progress

| Category | Total | Done | Remaining |
| --- | ---: | ---: | ---: |
| 1. Early Access Approval & 90-Day Pilot Lifecycle | 2 | 2 | 0 |
| 2. Website Launch Readiness, Screenshots & Bangladesh-First Positioning | 3 | 3 | 0 |
| 3. Bangladesh Statutory Payroll Audit & Verification | 1 | 1 | 0 |
| **Total** | **6** | **6** | **0** |

---

## 1. Early Access Approval & 90-Day Pilot Lifecycle

### [x] L-01 — Gated "Join Early Access" Registration & Platform Admin Approval Flow
- **Scope:** `apps/api/prisma/schema.prisma`, `apps/api/src/platform/signup/`, `apps/api/src/platform/tenants/`, `apps/platform/src/`, `apps/website/src/components/signup/`
- **Brief:**
  - Prevent instant self-service workspace creation on public signup by switching the default signup mode to **Early Access Approval Required** (configurable toggle in Platform Settings).
  - After email verification, set `PendingSignup.status = pending_approval` instead of auto-provisioning; show a clean *"Application verified & awaiting admin approval"* screen on `@hrm/website` and send an acknowledgment email to the applicant.
  - Add a **Pending Early Access Approvals** queue in Platform Portal (`@hrm/platform`) where Super Admin can review applicant details (company, country, employee band, email) and click **Approve** (provisions workspace, creates 90-day pilot, sends welcome email with `<subdomain>.monohr.io/login`) or **Reject** (records reason + audit log + notifies applicant).

### [x] L-02 — 90-Day Free Pilot Trial & 15-Day Pre-Expiry Reminder Engine
- **Scope:** `apps/api/src/platform/signup/public-signup.service.ts`, `apps/api/src/billing/subscription-billing-queue.service.ts`, `apps/api/src/billing/subscription.service.ts`, `apps/admin/src/pages/billing/BillingPage.tsx`, `apps/admin/src/components/layout/`
- **Brief:**
  - Update default trial/pilot length to **90 days (`3 Months Free Pilot`)** in signup/provisioning defaults and Platform Settings (`trial.trialDays`).
  - Add a BullMQ scheduled check in `SubscriptionBillingQueueService` that detects trials expiring within **15 days** (and 7-day / 1-day milestones) with idempotent tracking (`trialReminderSentAt`) so clients receive advance upgrade emails well before their 90-day pilot ends.
  - Expose `trialEndsAt` and `trialDaysRemaining` in `GET /billing/subscription` and render a clear in-app **Trial Ending Soon** banner in `@hrm/admin` (when `<= 15 days` left) prompting the Company Owner to select a Paid Plan (`Starter`, `Business`, `Enterprise`) without sudden lockouts.

---

## 2. Website Launch Readiness, Screenshots & Bangladesh-First Positioning

### [x] L-03 — Remove All `[SCREENSHOT PENDING]` Placeholders & Add Real Dashboard Screenshots
- **Scope:** `apps/website/public/images/`, `apps/website/src/i18n/dictionaries/en.ts`, `apps/website/src/i18n/dictionaries/bn.ts`, `apps/website/src/i18n/dictionaries/features.en.ts`, `apps/website/src/i18n/dictionaries/features.bn.ts`, `apps/website/src/app/[locale]/page.tsx`, `apps/website/src/components/home/`, `apps/website/src/components/features/`
- **Brief:**
  - Replace `[ADMIN PANEL SCREENSHOT PENDING]`, `"Illustrative layout placeholder. Real Admin Panel capture will replace this frame."`, and all `[SCREENSHOT PENDING · ...]` badges across Homepage and Features pages with real, high-resolution, optimized screenshots (`webp`/`png`) of the live Admin Dashboard, Payroll Run, Attendance/Geofence, Leave Approvals, My Space ESS, and Reports Hub.
  - Verify `npm --prefix apps/website run perf:budget` passes with zero layout shifts (`CLS`).

### [x] L-04 — Bangladesh-First Positioning, "Join Early Access" CTAs, How It Works, FAQ & WhatsApp Contact
- **Scope:** `apps/website/src/i18n/dictionaries/`, `apps/website/src/components/home/`, `apps/website/src/components/leads/`, `apps/website/src/components/layout/`, `apps/platform/src/pages/platform/SiteSettingsPage.tsx`
- **Brief:**
  - Reframe Homepage Hero & value proposition to **Bangladesh-first HR & Payroll** (clear message on simplifying HR, attendance, leave & payroll for Bangladeshi companies, while retaining multi-country capability).
  - Replace `"Start Free Trial"` CTAs with **`Join Early Access`** (highlighting **3 Months / 90-Day Free Pilot** with admin approval).
  - Ensure Homepage cleanly presents: **Hero**, **Real Screenshots**, **How It Works (3 simple steps)**, **Pricing & 90-Day Pilot**, **FAQ**, **Customer Trust** (live demo walkthrough, direct local support, pilot testimonials), and **WhatsApp Direct Chat + Demo Booking** on Contact & floating support widget.

### [x] L-05 — Commercial Pricing Tier Calibration (`Starter`, `Business`, `Enterprise`, `Custom`)
- **Scope:** `apps/api/prisma/seed.ts`, `apps/platform/src/pages/platform/PlatformBillingPage.tsx`, `apps/website/src/components/pricing/`, `apps/website/src/i18n/dictionaries/`
- **Brief:**
  - Calibrate **Starter** (small companies), **Business** (growing companies), **Enterprise** (large organizations), and **Custom** tiers considering employee seat limits, payroll/statutory modules, document storage GB, support level, and VPS/Cloudflare infrastructure costs (BDT & USD pricing).
  - Sync updated plan prices, limits, and feature matrix across Platform Plans and `@hrm/website` `/pricing` (with direct `"Contact for Custom Plan"` flow for Custom tier).

---

## 3. Bangladesh Statutory Payroll Audit & Verification

### [x] L-06 — Bangladesh Payroll Calculation Audit (`Income Tax`, `PF`, `Gratuity`, `Festival Bonus`, `Labour Law`)
- **Scope:** `packages/shared-types/src/country-config.ts`, `apps/api/src/payroll/`, `apps/api/prisma/seed.ts`, `apps/website/src/i18n/dictionaries/`
- **Brief:**
  - Audit and verify real-world calculation accuracy for Bangladesh (`BGD`) rules:
    1. **Income Tax:** Current NBR fiscal year tax slabs, gender/senior exemption thresholds, 1/3rd / max-cap exempted allowance formula, and investment tax rebate.
    2. **Provident Fund (PF):** Employee + employer contribution percentage on Basic salary, PF ledger tracking, and taxable perquisite rules.
    3. **Gratuity:** Bangladesh Labour Act 2006 (§26/§27) accrual/settlement (30 days basic per year, 45 days for 10+ years tenure).
    4. **Festival Bonus:** Eid/Festival bonus calculation (Basic-based / pro-rata eligibility after probation).
    5. **Labour Law Overtime & Leave Encashment:** `2.0×` ordinary basic hourly rate (`§108`), weekly max hours, and final settlement rules.
  - Add Jest regression test cases covering full BD payslips (Basic + House Rent + Medical + Conveyance − PF − NBR Tax + Festival Bonus + OT) and ensure all pass before claiming full *"Bangladesh-compliant Payroll"* on `@hrm/website` (keep wording as *"Country-configurable Payroll"* until every test case is verified).
