# Payment Gateways, Strict Paywall & Recurring Billing Tasklist

> **Goal:** Replace mock/auto-upgrade billing with real multi-gateway payment processing, currency-aware gateway visibility, strict payment verification before unlocking paid features, and configurable Auto-Pay + 3-day advance invoice reminder emails.
>
> **Execution Rule:** Execute tasks **strictly one-by-one** upon user command. Follow `AGENTS.md` (multi-tenancy, AES-256-GCM credential encryption, audit logging, sequential builds `ektar por ekta`).

---

## Summary Progress

| Phase | Total | Done | Remaining |
| --- | ---: | ---: | ---: |
| 1. Currency & Package Pricing Alignment | 2 | 2 | 0 |
| 2. Platform Payment Gateway Configuration (5 Gateways) | 3 | 3 | 0 |
| 3. Strict Paywall & Checkout Session Architecture | 2 | 2 | 0 |
| 4. Gateway Adapters & Server-Verified Webhooks | 5 | 5 | 0 |
| 5. Admin `/billing` Checkout UI & Feature Lock | 2 | 2 | 0 |
| 6. Auto-Pay & 3-Day Advance Email Reminder | 3 | 3 | 0 |
| **Total** | **17** | **17** | **0** |

---

## Phase 1: Currency & Package Pricing Alignment

### [x] P-01 — Package Creation Default Currency from Platform Regional Defaults
- **Scope:** `apps/platform/src/components/plans/PlanEditorModal.tsx`, `apps/platform/src/pages/platform/PlatformBillingPage.tsx`
- **Brief:**
  - Replace hardcoded `useState('USD')` in `PlanEditorModal.tsx` with `getPlatformRegionalDefaults()` (`defaultCurrencyCode`) when creating a new package/plan.
  - Ensure `PlatformBillingPage.tsx` displays plan prices matching the platform default currency (or lets Super Admin filter/inspect multi-currency prices cleanly) and removes any leftover `mockInvoices` stub.
- **Done Criteria:** Creating a new package in `/billing` (Platform) pre-selects the configured Platform Default Currency (`BDT`, `USD`, `AUD`, etc.).

### [x] P-02 — Admin `/billing` Currency-Aware Plan Pricing & Company Billing Currency
- **Scope:** `apps/api/src/billing/subscription.service.ts`, `apps/api/src/billing/billing-invoicing.service.ts`, `apps/admin/src/pages/billing/BillingPage.tsx`
- **Brief:**
  - Resolve each company's billing currency from `Company.payrollBaseCurrency ?? Company.country.currency ?? PlatformSettings.defaultCurrencyCode`.
  - Allow the company admin to view/save their preferred billing currency on `/billing` (when multi-currency prices exist on plans) and ensure `Subscription` + `PlanChangeService.previewPlanChange` return prices in that resolved currency.
- **Done Criteria:** `/billing` displays all plan prices and prorated upgrade previews in the company's saved/default currency.

---

## Phase 2: Platform Payment Gateway Configuration (Sandbox / Production + Active / Inactive)

### [x] P-03 — Shared Types & Prisma-Free Platform Gateway Settings Schema
- **Scope:** `packages/shared-types/src/platform-settings.ts`, `apps/api/src/platform/settings/dto/platform-settings.dto.ts`
- **Brief:**
  - Define strongly typed gateway settings for:
    - **Bangladesh (`BDT`)**: `sslcommerz` (`storeId`, `storePassword`), `paystation` (`merchantId`, `password`), `eps` (`merchantId`, `storeId`, `hashKey`, `username`, `password`), `uddoktapay` (`apiKey`, `baseUrl`).
    - **International (`USD`, `AUD`, `EUR`, `GBP`, etc.)**: `stripe` (`publishableKey`, `secretKey`, `webhookSecret`).
  - Every gateway config includes `isActive: boolean` and `mode: 'sandbox' | 'production'`.
  - Rebuild `@hrm/shared-types`.

### [x] P-04 — Backend Platform Payment Gateways Service & Endpoints (AES-256-GCM + Audit Log)
- **Scope:** `apps/api/src/platform/settings/platform-settings.service.ts`, `apps/api/src/platform/settings/platform-settings.controller.ts`
- **Brief:**
  - Store all 5 gateway configs in `PlatformSetting` (`category: PlatformSettingCategory.billing`, `key: 'payment_gateways'`), encrypting all secrets/passwords/API keys/hash keys with `FieldEncryptionService` (AES-256-GCM) and masking them on read.
  - Add `GET /platform/settings/payment-gateways` and `PATCH /platform/settings/payment-gateways/:gateway` (with `platform_audit_logs` entry on every change).
  - Add `POST /platform/settings/payment-gateways/:gateway/test` to verify credentials against sandbox/production endpoints.

### [x] P-05 — Platform Portal UI: Multi-Gateway Setup Panel (`PlatformSettingsPage.tsx`)
- **Scope:** `apps/platform/src/lib/platform-settings-api.ts`, `apps/platform/src/pages/platform/PlatformSettingsPage.tsx`
- **Brief:**
  - Upgrade the **Billing & Gateways** tab in `PlatformSettingsPage.tsx` to render dedicated configuration cards for **SSLCommerz**, **PayStation**, **EPS**, **UddoktaPay**, and **Stripe**.
  - Each card supports: **Active / Inactive toggle**, **Sandbox / Production mode selector**, masked secret replace inputs, and **Test Connection** button.

---

## Phase 3: Strict Paywall & Checkout Session Architecture

### [x] P-06 — `BillingCheckoutSession` Model & Prisma Migration
- **Scope:** `apps/api/prisma/schema.prisma`, new migration under `apps/api/prisma/migrations/`
- **Brief:**
  - Add `BillingCheckoutSession` table (`id`, `tenantId`, `subscriptionId`, `invoiceId`, `targetPlanId`, `gateway`, `mode`, `currency`, `amount`, `status: pending | paid | failed | expired`, `gatewayTransactionId`, `gatewaySessionKey`, `rawCallbackPayload`, `verifiedAt`, `createdAt`, `updatedAt`).
  - Add `autoPayEnabled`, `autoPayGateway`, `paymentMethodTokenEncrypted`, `lastReminderSentAt` fields on `Subscription` (for Phase 6).
  - Run Prisma migration & generate client.

### [x] P-07 — Disable Auto-Upgrade Without Verified Payment (`PlanChangeService` + `FeatureGateService`)
- **Scope:** `apps/api/src/billing/plan-change.service.ts`, `apps/api/src/billing/feature-gate.service.ts`, `apps/api/src/billing/subscription.controller.ts`
- **Brief:**
  - Stop `PlanChangeService.executePlanChange` from immediately mutating `subscription.planId` and `tenant.planId` before payment is verified.
  - Instead, create an `open` `Invoice` + `BillingCheckoutSession` (`status: 'pending'`) and return `{ requiresPayment: true, checkoutSessionId, invoiceId, amount, currency }` (downgrades remain scheduled for cycle end; $0/free plan switches can still complete directly if configured).
  - Add `GET /billing/available-gateways` returning only **Active** gateways matching the company's saved currency (`BDT` → active BD gateways; international → active `Stripe`).
  - Ensure `FeatureGateService` blocks paid features whenever `subscription.status` is `past_due`, `unpaid`, `canceled`, or trial has expired without a paid invoice.

---

## Phase 4: Gateway Adapters & Server-Verified Webhooks

### [x] P-08 — Unified Payment Gateway Router & `SSLCommerz` Adapter (Sandbox + Production)
- **Scope:** `apps/api/src/billing/gateways/payment-gateway.interface.ts`, `apps/api/src/billing/gateways/sslcommerz.gateway.ts`, `apps/api/src/billing/billing-checkout.service.ts`
- **Brief:**
  - Define unified `BillingGatewayAdapter` interface (`initiateCheckout`, `verifyCallback`, `chargeSavedToken?`).
  - Implement **SSLCommerz** Session API (`gwprocess/v4/api.php` sandbox/live) + Order Validation API (`validator/api/validationserverAPI.php`) to verify `val_id`, `amount`, and `currency` server-side before activating the plan.

### [x] P-09 — `PayStation` Gateway Adapter (Sandbox + Production)
- **Scope:** `apps/api/src/billing/gateways/paystation.gateway.ts`, `apps/api/src/billing/billing-webhook.controller.ts`
- **Brief:**
  - Implement **PayStation** payment initiation API and server-side transaction verification callback (`invoice_number` / `trx_id` status verification) for `BDT` checkouts.

### [x] P-10 — `EPS` (Easy Payment System) Gateway Adapter (Sandbox + Production)
- **Scope:** `apps/api/src/billing/gateways/eps.gateway.ts`, `apps/api/src/billing/billing-webhook.controller.ts`
- **Brief:**
  - Implement **EPS** HMAC-SHA512 `x-hash` token authentication, Initialize Payment API, and server-side Verify Transaction API (`merchantTransactionId`) before marking checkout `paid`.

### [x] P-11 — `UddoktaPay` Gateway Adapter (Sandbox + Production)
- **Scope:** `apps/api/src/billing/gateways/uddoktapay.gateway.ts`, `apps/api/src/billing/billing-webhook.controller.ts`
- **Brief:**
  - Implement **UddoktaPay** `POST /api/checkout-v2` initiation, `RT-UDDOKTAPAY-API-KEY` webhook verification, and `POST /api/verify-payment` server-side validation before activating paid plans.

### [x] P-12 — `Stripe` Checkout & Webhook Adapter (International Currencies, Sandbox + Production)
- **Scope:** `apps/api/src/billing/gateways/stripe.gateway.ts`, `apps/api/src/billing/billing-webhook.controller.ts`
- **Brief:**
  - Implement real **Stripe** Checkout Session (`mode: 'payment'` or `'subscription'` / `setup_future_usage: 'off_session'`) and cryptographic `stripe-signature` webhook verification (`checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`) using decrypted `PlatformSettings` Stripe keys.

---

## Phase 5: Admin `/billing` Checkout UI & Feature Lock Enforcement

### [x] P-13 — Admin `/billing` Gateway Picker, Checkout Redirect & Payment Verification Banner
- **Scope:** `apps/admin/src/lib/billing-api.ts`, `apps/admin/src/components/billing/PlanChangeModal.tsx`, `apps/admin/src/pages/billing/BillingPage.tsx`
- **Brief:**
  - Update `PlanChangeModal.tsx` and `BillingPage.tsx` to fetch `GET /billing/available-gateways` based on the company's saved currency.
  - Display only **Active** gateways matching that currency (e.g., SSLCommerz / PayStation / EPS / UddoktaPay for `BDT`; Stripe for `USD`/`AUD`/other). If no gateway is active for that currency, show a clear notice instead of allowing an unpaid upgrade.
  - Handle `?payment=success|failed|cancelled` callback redirects, poll/verify session status, and show pending/unpaid invoices with a **Pay Now** action.

### [x] P-14 — Strict Paid Feature Lock UI & Trial/Unpaid Paywall Guard
- **Scope:** `apps/admin/src/components/billing/PlanLimitPrompt.tsx`, `apps/admin/src/hooks/useSubscription.ts`, `apps/api/src/billing/billing-checkout.service.spec.ts`
- **Brief:**
  - Ensure all locked/unpaid/past-due states clearly block paid endpoints (`403 SUBSCRIPTION_PAYMENT_REQUIRED`) and prompt the Company Owner to complete payment on `/billing`.
  - Add unit tests verifying that unpaid upgrades do not change `tenant.planId` until a verified gateway callback succeeds.

---

## Phase 6: Auto-Pay & 3-Day Advance Email Reminder

### [x] P-15 — Client Auto-Pay Preference & Tokenized Card / Mandate Storage
- **Scope:** `apps/api/src/billing/subscription.controller.ts`, `apps/api/src/billing/subscription.service.ts`, `apps/admin/src/pages/billing/BillingPage.tsx`
- **Brief:**
  - Add an **Auto-Payment** toggle on `/billing` (`PATCH /billing/auto-pay`) so each company can opt in or opt out.
  - When opted in on **Stripe** (or tokenized BD merchant gateways where supported), save the encrypted customer/payment-method token on `Subscription` during checkout so renewals can charge off-session.

### [x] P-16 — Automated Monthly Renewal Charge & 3-Day Advance Reminder Cron (`BullMQ`)
- **Scope:** `apps/api/src/billing/subscription-billing-queue.service.ts`, `apps/api/src/billing/billing-invoicing.service.ts`, `apps/api/src/settings/mail.service.ts`
- **Brief:**
  - Daily BullMQ scheduled job:
    1. **3 Days Before Due Date (`currentPeriodEnd - 3 days`)**: If `autoPayEnabled === false` (or gateway requires manual checkout), generate the upcoming renewal `Invoice` and send an **Advance Billing Reminder Email** (via `MailService` / Platform SMTP) + **in-app notification** with a direct 1-click **Pay Now** link (`/billing?payInvoice=<id>`).
    2. **On Due Date (`currentPeriodEnd`)**: If `autoPayEnabled === true` and a saved payment token exists, attempt automatic off-session charge (`chargeSavedToken`). If off-session charge fails or Auto-Pay is off, send payment-due notice and start configurable grace period.

### [x] P-17 — Grace Period Expiry & Auto-Lock Unpaid Workspaces
- **Scope:** `apps/api/src/billing/subscription-billing-queue.service.ts`, `apps/api/src/billing/billing-invoicing.service.spec.ts`
- **Brief:**
  - After grace period (e.g., 3 days past due) without a paid invoice, automatically transition `Subscription.status` → `'past_due'` / `'unpaid'`, locking paid modules until payment is completed via `/billing`.
  - Add unit tests for the 3-day advance email trigger, auto-pay attempt, and grace-period lock.
