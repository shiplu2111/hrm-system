import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Info,
  Loader2,
  Lock,
  Users,
  X,
} from 'lucide-react';
import type {
  AvailableBillingGatewayItem,
  InvoiceView,
  PaymentGatewayId,
  PlanUsageMetric,
  SubscriptionPlanTier,
  TenantSubscriptionView,
} from '@hrm/shared-types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { ProgressBar } from '@/components/ui/Progress';
import { OrgErrorBanner } from '@/components/org/OrgScreenParts';
import { PlanLimitPrompt } from '@/components/billing/PlanLimitPrompt';
import { PlanChangeModal } from '@/components/billing/PlanChangeModal';
import { UpgradeRequestModal } from '@/components/billing/UpgradeRequestModal';
import { useSubscription } from '@/hooks/useSubscription';
import {
  getAvailableGateways,
  getCheckoutSessionStatus,
  initiateGatewayCheckout,
  listTenantInvoices,
  updateAutoPay,
  updateBillingCurrency,
} from '@/lib/billing-api';
import { billingCopy as copy, planName } from '@/lib/billing-copy';
import {
  employeeUsage,
  featuresAddedBy,
  lockedFeatures,
  planById,
  planRank,
  usagePercent,
  usageTone,
} from '@/lib/plan-usage';

function seatsLabel(metric: PlanUsageMetric): string {
  if (metric.limit === null) return copy.unlimited;
  if (metric.used > metric.limit) return copy.overBy(metric.used - metric.limit);
  const left = metric.limit - metric.used;
  return left === 0 ? copy.noSeatsLeft : copy.seatsLeft(left);
}

function PlanSummaryCard({ view }: { view: TenantSubscriptionView }) {
  const currentPlan = planById(view, view.planId);
  const limit = currentPlan?.limits.employees ?? null;
  const trialDateStr =
    view.status === 'trial' && view.trialEndsAt
      ? new Date(view.trialEndsAt).toLocaleDateString()
      : null;
  const tagline =
    (copy.plans as Record<string, { tagline: string }>)[view.planId]?.tagline ??
    currentPlan?.description ??
    copy.plans.custom.tagline;
  return (
    <Card className="p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted uppercase tracking-wide">{copy.currentPlan}</span>
        <StatusPill tone={view.status === 'active' ? 'success' : 'warning'}>{copy.status[view.status]}</StatusPill>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-lg bg-accent-50 dark:bg-accent-950/40 text-accent-600 flex items-center justify-center shrink-0">
          <CreditCard className="h-5 w-5" aria-hidden />
        </div>
        <div>
          <div className="text-2xl font-bold text-primary leading-tight">
            {currentPlan?.name ?? planName(view.planId)}
          </div>
          <div className="text-sm text-secondary">{tagline}</div>
        </div>
      </div>
      <div className="text-sm text-secondary border-t border-base pt-3 flex items-center justify-between gap-2">
        <span>{copy.employeesLimit(limit)}</span>
        {trialDateStr ? (
          <span className="text-xs font-semibold text-warning-700 dark:text-warning-300">
            {typeof view.trialDaysRemaining === 'number'
              ? `${view.trialDaysRemaining}d left (ends ${trialDateStr})`
              : `Ends ${trialDateStr}`}
          </span>
        ) : null}
      </div>
    </Card>
  );
}

function UsageCard({ metric, approachingRatio }: { metric: PlanUsageMetric; approachingRatio: number }) {
  const tone = usageTone(metric.level);
  return (
    <Card className="p-5 flex flex-col gap-4">
      <span className="text-xs font-semibold text-muted uppercase tracking-wide">{copy.usageTitle}</span>
      <div>
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <Users className="h-4 w-4 text-muted" aria-hidden /> {copy.employeesMetric}
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-primary leading-tight">
              {metric.limit === null ? metric.used.toLocaleString() : copy.usageOf(metric.used, metric.limit)}
            </div>
            <div
              className={`text-xs font-medium ${
                tone === 'error' ? 'text-error-600' : tone === 'warning' ? 'text-warning-700 dark:text-warning-300' : 'text-muted'
              }`}
            >
              {seatsLabel(metric)}
            </div>
          </div>
        </div>
        {metric.limit === null ? (
          <p className="text-sm text-secondary mt-2">{copy.usedUnlimited(metric.used)}</p>
        ) : (
          <div
            className="relative mt-3"
            role="meter"
            aria-label={copy.employeesMetric}
            aria-valuemin={0}
            aria-valuemax={metric.limit}
            aria-valuenow={metric.used}
          >
            <ProgressBar value={usagePercent(metric)} tone={tone} />
            <span
              aria-hidden
              className="absolute -top-1 h-3.5 w-px bg-[rgb(var(--border-strong))]"
              style={{ left: `${approachingRatio * 100}%` }}
            />
          </div>
        )}
      </div>
      <p className="flex items-start gap-1.5 text-xs text-muted">
        <Info className="h-3.5 w-3.5 shrink-0 mt-px" aria-hidden /> {copy.employeesHint}
      </p>
    </Card>
  );
}

function FeaturesCard({ view }: { view: TenantSubscriptionView }) {
  const locked = lockedFeatures(view);
  return (
    <Card className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[rgb(var(--border-base))]">
      <div className="p-5">
        <h2 className="text-sm font-semibold text-primary mb-3">{copy.includedTitle}</h2>
        <ul className="space-y-2.5">
          {view.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2.5">
              <Check className="h-4 w-4 shrink-0 mt-0.5 text-success-600 dark:text-success-400" aria-hidden />
              <div>
                <div className="text-sm font-medium text-primary">{copy.features[feature]?.label ?? feature}</div>
                <div className="text-xs text-muted">{copy.features[feature]?.description ?? ''}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="p-5">
        <h2 className="text-sm font-semibold text-primary mb-3">{copy.lockedTitle}</h2>
        {locked.length === 0 ? (
          <p className="text-sm text-secondary">{copy.topTier}</p>
        ) : (
          <ul className="space-y-2.5">
            {locked.map(({ feature, planId }) => (
              <li key={feature} className="flex items-start gap-2.5">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-muted" aria-hidden />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-secondary">{copy.features[feature]?.label ?? feature}</div>
                  <div className="text-xs text-muted">{copy.features[feature]?.description ?? ''}</div>
                </div>
                <StatusPill tone="accent">{copy.lockedOn(planName(planId))}</StatusPill>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function PlanComparison({
  view,
  onRequest,
}: {
  view: TenantSubscriptionView;
  onRequest: (planId: SubscriptionPlanTier) => void;
}) {
  const currentRank = planRank(view, view.planId);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-primary">{copy.compareTitle}</h2>
        <p className="text-sm text-secondary mt-0.5">{copy.compareBody}</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {view.plans.map((plan, rank) => {
          const isCurrent = rank === currentRank;
          const below = view.plans[rank - 1];
          const isCustomPlan = plan.pricingModel === 'custom' || plan.planId === 'custom' || plan.monthlyPrice == null;
          const displayTitle = plan.name ?? planName(plan.planId);
          const displayTagline =
            (copy.plans as Record<string, { tagline: string }>)[plan.planId]?.tagline ??
            plan.description ??
            '';
          const addedFeatures = featuresAddedBy(view, plan.planId);
          return (
            <Card
              key={plan.planId}
              className={`p-5 flex flex-col gap-4 ${isCurrent ? 'border-2 border-accent-500 shadow-md' : ''}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-primary">{displayTitle}</h3>
                  {isCurrent ? <StatusPill tone="accent">{copy.yourPlan}</StatusPill> : null}
                </div>
                <p className="text-xs text-secondary mt-1">{displayTagline}</p>
                {isCustomPlan ? (
                  <p className="text-lg font-extrabold text-primary mt-2">
                    Custom Pricing
                    <span className="text-xs font-normal text-muted"> · bespoke quote</span>
                  </p>
                ) : (
                  <p className="text-lg font-extrabold text-primary mt-2">
                    {new Intl.NumberFormat(undefined, {
                      style: 'currency',
                      currency: plan.currency ?? view.billingCurrency ?? 'USD',
                      maximumFractionDigits: 2,
                    }).format(plan.monthlyPrice!)}
                    <span className="text-xs font-normal text-muted"> / mo</span>
                  </p>
                )}
                <p className="text-sm font-medium text-primary mt-2">{copy.employeesLimit(plan.limits.employees)}</p>
              </div>
              <div className="flex-1 border-t border-base pt-3">
                {below ? <p className="text-xs text-muted mb-2">{copy.everythingIn(below.name ?? planName(below.planId))}</p> : null}
                {addedFeatures.length > 0 ? (
                  <ul className="space-y-1.5">
                    {addedFeatures.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-sm text-primary">
                        <Check className="h-4 w-4 shrink-0 mt-0.5 text-success-600 dark:text-success-400" aria-hidden />
                        {copy.features[feature]?.label ?? feature}
                      </li>
                    ))}
                  </ul>
                ) : isCustomPlan ? (
                  <ul className="space-y-1.5">
                    <li className="flex items-start gap-2 text-sm text-primary">
                      <Check className="h-4 w-4 shrink-0 mt-0.5 text-success-600 dark:text-success-400" aria-hidden />
                      Dedicated 24/7 SLA &amp; account engineer
                    </li>
                    <li className="flex items-start gap-2 text-sm text-primary">
                      <Check className="h-4 w-4 shrink-0 mt-0.5 text-success-600 dark:text-success-400" aria-hidden />
                      Bespoke biometric / ERP integrations
                    </li>
                  </ul>
                ) : null}
              </div>
              {isCurrent ? (
                <Button variant="secondary" className="w-full" disabled>
                  {copy.yourPlan}
                </Button>
              ) : isCustomPlan ? (
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => onRequest(plan.planId)}
                >
                  Request Custom Plan
                </Button>
              ) : rank > currentRank ? (
                <Button
                  variant={plan.planId === view.nextPlanId ? 'primary' : 'secondary'}
                  className="w-full"
                  onClick={() => onRequest(plan.planId)}
                >
                  <ArrowUpCircle className="h-4 w-4" aria-hidden /> {copy.requestUpgrade}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  className="w-full text-secondary hover:text-primary"
                  onClick={() => onRequest(plan.planId)}
                >
                  <ArrowDownCircle className="h-4 w-4" aria-hidden /> Downgrade
                </Button>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}

function BillingSkeleton() {
  return (
    <div className="space-y-6" aria-busy>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Skeleton className="h-40" />
        <Skeleton className="h-40 lg:col-span-2" />
      </div>
      <Skeleton className="h-56" />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-72" />
        ))}
      </div>
    </div>
  );
}

export function BillingPage() {
  const { view, loading, error, reload } = useSubscription();
  const [requestPlanId, setRequestPlanId] = useState<SubscriptionPlanTier | null>(null);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [paymentBanner, setPaymentBanner] = useState<{
    tone: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string;
  } | null>(null);
  const [openInvoices, setOpenInvoices] = useState<InvoiceView[]>([]);
  const [paidInvoices, setPaidInvoices] = useState<InvoiceView[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'paid' | 'void' | 'all'>('paid');
  const [activeGateways, setActiveGateways] = useState<AvailableBillingGatewayItem[]>([]);
  const [selectedInvoiceGateway, setSelectedInvoiceGateway] = useState<PaymentGatewayId | ''>('');
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [invoicePayError, setInvoicePayError] = useState<string | null>(null);
  const [showAllOpenInvoices, setShowAllOpenInvoices] = useState(false);
  const [savingAutoPay, setSavingAutoPay] = useState(false);
  const metric = view ? employeeUsage(view) : null;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutSessionId = params.get('checkoutSessionId');
    const paymentParam = params.get('payment');

    if (checkoutSessionId) {
      getCheckoutSessionStatus(checkoutSessionId)
        .then((session) => {
          if (session.status === 'paid') {
            setPaymentBanner({
              tone: 'success',
              title: 'Payment Verified',
              message: `Your ${session.currency} ${session.amount.toFixed(2)} payment via ${session.gateway.toUpperCase()} has been verified and your plan is now active.`,
            });
            void reload();
          } else if (session.status === 'failed') {
            setPaymentBanner({
              tone: 'error',
              title: 'Payment Failed',
              message: 'Your payment could not be verified. Please retry using the invoice below.',
            });
          } else {
            setPaymentBanner({
              tone: 'warning',
              title: paymentParam === 'cancelled' ? 'Payment Cancelled' : 'Payment Pending',
              message:
                paymentParam === 'cancelled'
                  ? 'Checkout was cancelled before completion. Your subscription was not changed.'
                  : 'Your payment is still pending verification.',
            });
          }
        })
        .catch(() => {
          if (paymentParam) {
            setPaymentBanner({
              tone: paymentParam === 'paid' || paymentParam === 'success' ? 'success' : 'warning',
              title: 'Payment Status',
              message: `Checkout returned with status: ${paymentParam}.`,
            });
          }
        });
    } else if (paymentParam) {
      setPaymentBanner({
        tone: paymentParam === 'paid' || paymentParam === 'success' ? 'success' : paymentParam === 'failed' ? 'error' : 'warning',
        title: paymentParam === 'paid' || paymentParam === 'success' ? 'Payment Verified' : paymentParam === 'failed' ? 'Payment Failed' : 'Payment Cancelled',
        message:
          paymentParam === 'paid' || paymentParam === 'success'
            ? 'Your payment has been verified.'
            : paymentParam === 'failed'
              ? 'Payment verification failed. Please try again.'
              : 'Payment was cancelled.',
      });
    }
  }, [reload]);

  useEffect(() => {
    if (!view) return;
    listTenantInvoices()
      .then((invs) => {
        setOpenInvoices(invs.filter((i) => i.status === 'open' || i.status === 'uncollectible'));
        setPaidInvoices(invs.filter((i) => i.status === 'paid' || i.status === 'void'));
      })
      .catch(() => {
        setOpenInvoices([]);
        setPaidInvoices([]);
      });

    getAvailableGateways(view.billingCurrency)
      .then((res) => {
        setActiveGateways(res.gateways);
        if (res.gateways.length > 0) {
          setSelectedInvoiceGateway((prev) => prev || res.gateways[0].id);
        } else {
          setSelectedInvoiceGateway('');
        }
      })
      .catch(() => {
        setActiveGateways([]);
      });
  }, [view]);

  const handlePayInvoice = async (invoiceId: string) => {
    if (!selectedInvoiceGateway) {
      setInvoicePayError('No active payment gateway is configured for this currency.');
      return;
    }
    setPayingInvoiceId(invoiceId);
    setInvoicePayError(null);
    try {
      const res = await initiateGatewayCheckout({
        invoiceId,
        gateway: selectedInvoiceGateway,
      });
      window.location.assign(res.checkoutUrl);
    } catch (err: any) {
      setInvoicePayError(err.message || 'Unable to start invoice payment.');
      setPayingInvoiceId(null);
    }
  };

  const handleToggleAutoPay = async () => {
    if (!view) return;
    setSavingAutoPay(true);
    try {
      const nextEnabled = !view.autoPayEnabled;
      await updateAutoPay(
        nextEnabled,
        nextEnabled ? (selectedInvoiceGateway || null) : null,
      );
      await reload();
    } finally {
      setSavingAutoPay(false);
    }
  };

  const handleCurrencyChange = async (nextCurrency: string) => {
    setSavingCurrency(true);
    try {
      await updateBillingCurrency(nextCurrency);
      await reload();
    } finally {
      setSavingCurrency(false);
    }
  };

  const currencyOptions = Array.from(
    new Set([
      ...(view?.availableCurrencies ?? []),
      view?.billingCurrency ?? '',
      'BDT',
      'USD',
      'AUD',
    ]),
  ).filter(Boolean);

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-primary">{copy.title}</h1>
          <p className="text-sm text-secondary mt-0.5">{copy.description}</p>
        </div>
        {view ? (
          <div className="flex items-center gap-2">
            <label htmlFor="billing-currency-select" className="text-xs font-medium text-secondary">
              Billing Currency
            </label>
            <select
              id="billing-currency-select"
              value={view.billingCurrency ?? 'USD'}
              disabled={savingCurrency}
              onChange={(e) => void handleCurrencyChange(e.target.value)}
              className="h-9 rounded-lg border border-base bg-surface px-3 text-xs font-semibold text-primary"
            >
              {currencyOptions.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {loading ? (
        <BillingSkeleton />
      ) : error ? (
        <OrgErrorBanner message={error} onRetry={() => void reload()} />
      ) : !view ? (
        <Card className="p-5 text-sm text-secondary">{copy.noTenant}</Card>
      ) : (
        <>
          {paymentBanner ? (
            <div
              className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                paymentBanner.tone === 'success'
                  ? 'border-success-300 bg-success-50 text-success-800 dark:border-success-800 dark:bg-success-950/30 dark:text-success-300'
                  : paymentBanner.tone === 'error'
                    ? 'border-error-300 bg-error-50 text-error-800 dark:border-error-800 dark:bg-error-950/30 dark:text-error-300'
                    : 'border-warning-300 bg-warning-50 text-warning-800 dark:border-warning-800 dark:bg-warning-900/20 dark:text-warning-300'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {paymentBanner.tone === 'success' ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold">{paymentBanner.title}</div>
                  <div>{paymentBanner.message}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaymentBanner(null)}
                aria-label="Dismiss payment notice"
                className="p-1 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {openInvoices.length > 0 ? (
            <Card className="p-5 space-y-3 border-warning-300 dark:border-warning-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-primary">Pending / Unpaid Invoices</h2>
                  <p className="text-xs text-secondary">
                    Complete payment to activate your pending upgrade or settle renewal dues.
                  </p>
                </div>
                {activeGateways.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <label htmlFor="invoice-gateway-select" className="text-xs font-medium text-secondary">
                      Gateway
                    </label>
                    <select
                      id="invoice-gateway-select"
                      value={selectedInvoiceGateway}
                      onChange={(e) => setSelectedInvoiceGateway(e.target.value as PaymentGatewayId)}
                      className="h-8 rounded-lg border border-base bg-surface px-2.5 text-xs font-semibold text-primary"
                    >
                      {activeGateways.map((gw) => (
                        <option key={gw.id} value={gw.id}>
                          {gw.name} ({gw.mode === 'sandbox' ? 'Sandbox' : 'Live'})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="text-xs font-medium text-warning-700 dark:text-warning-300">
                    No active gateway for {view.billingCurrency ?? 'USD'}
                  </span>
                )}
              </div>

              {invoicePayError ? (
                <div className="text-xs text-error-600 font-medium">{invoicePayError}</div>
              ) : null}

              <div className="divide-y divide-[rgb(var(--border-base))] max-h-72 overflow-y-auto">
                {(showAllOpenInvoices ? openInvoices : openInvoices.slice(0, 1)).map((inv) => (
                  <div key={inv.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-primary">
                        {inv.invoiceNumber} · {inv.currency} {inv.amountDue.toFixed(2)}
                      </div>
                      <div className="text-xs text-muted">
                        Due {new Date(inv.dueDate).toLocaleDateString()} · Reason: {inv.billingReason}
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={payingInvoiceId === inv.id || activeGateways.length === 0}
                      onClick={() => void handlePayInvoice(inv.id)}
                      className="gap-1.5"
                    >
                      {payingInvoiceId === inv.id ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Redirecting...
                        </>
                      ) : (
                        <>
                          <CreditCard className="h-3.5 w-3.5" />
                          Pay Now
                        </>
                      )}
                    </Button>
                  </div>
                ))}
              </div>

              {openInvoices.length > 1 ? (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAllOpenInvoices((v) => !v)}
                    className="text-xs font-semibold text-accent-600 hover:text-accent-700 dark:text-accent-400 cursor-pointer"
                  >
                    {showAllOpenInvoices
                      ? 'Show only latest invoice'
                      : `Show ${openInvoices.length - 1} older pending invoice${openInvoices.length - 1 > 1 ? 's' : ''}`}
                  </button>
                </div>
              ) : null}
            </Card>
          ) : null}

          {view.pendingPlanName && view.pendingEffectiveDate ? (
            <div className="flex items-start gap-3 rounded-xl border border-warning-300 bg-warning-50 px-4 py-3 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-900/20 dark:text-warning-300">
              <Clock className="h-5 w-5 shrink-0 mt-0.5 text-warning-600" />
              <div>
                <div className="font-bold">Scheduled Downgrade Pending</div>
                <div>
                  Your subscription is scheduled to downgrade to <strong>{view.pendingPlanName}</strong> on {new Date(view.pendingEffectiveDate).toLocaleDateString()} upon cycle renewal.
                </div>
              </div>
            </div>
          ) : null}

          {view.status !== 'active' ? (
            <div className="flex items-start gap-2 rounded-xl border border-warning-300 bg-warning-50 px-4 py-3 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-900/20 dark:text-warning-300">
              <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
              <span>
                {copy.statusNotice[view.status]}
                {view.status === 'trial' && view.trialEndsAt ? (
                  <strong className="ml-1">
                    {typeof view.trialDaysRemaining === 'number'
                      ? `(${view.trialDaysRemaining} day${view.trialDaysRemaining === 1 ? '' : 's'} remaining — ends ${new Date(view.trialEndsAt).toLocaleDateString()})`
                      : `(Ends ${new Date(view.trialEndsAt).toLocaleDateString()})`}
                  </strong>
                ) : null}
              </span>
            </div>
          ) : null}

          <PlanLimitPrompt view={view} />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <PlanSummaryCard view={view} />
            <div className="lg:col-span-2">
              {metric ? <UsageCard metric={metric} approachingRatio={view.approachingRatio} /> : null}
            </div>
          </div>

          <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-primary">Auto-Payment &amp; Renewal Reminders</h2>
                <StatusPill tone={view.autoPayEnabled ? 'success' : 'neutral'}>
                  {view.autoPayEnabled ? 'Auto-Pay On' : 'Manual Checkout'}
                </StatusPill>
              </div>
              <p className="text-xs text-secondary">
                {view.autoPayEnabled
                  ? view.hasSavedPaymentMethod
                    ? `Saved payment method on file (${(view.autoPayGateway ?? 'stripe').toUpperCase()}). Renewals charge automatically on the due date.`
                    : 'Auto-Pay is enabled. Your card/mandate will be tokenized and saved securely on your next Stripe checkout.'
                  : 'Auto-Pay is off. We will send an advance reminder email & in-app alert 3 days before your renewal date with a 1-click Pay Now link.'}
              </p>
            </div>
            <Button
              variant={view.autoPayEnabled ? 'secondary' : 'primary'}
              size="sm"
              disabled={savingAutoPay}
              onClick={() => void handleToggleAutoPay()}
              className="shrink-0 gap-2"
            >
              {savingAutoPay ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              {view.autoPayEnabled ? 'Disable Auto-Pay' : 'Enable Auto-Pay'}
            </Button>
          </Card>

          <FeaturesCard view={view} />

          <Card className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-primary">Payment &amp; Invoice History</h2>
                <p className="text-xs text-secondary mt-0.5">
                  Completed subscription payments and settled invoices for your workspace.
                </p>
              </div>
              <div className="inline-flex items-center rounded-lg border border-base bg-surface p-0.5 text-xs">
                {(
                  [
                    {
                      key: 'paid',
                      label: `Paid (${paidInvoices.filter((i) => i.status === 'paid').length})`,
                    },
                    {
                      key: 'void',
                      label: `Void (${paidInvoices.filter((i) => i.status === 'void').length})`,
                    },
                    {
                      key: 'all',
                      label: `All (${paidInvoices.length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setHistoryFilter(tab.key)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                      historyFilter === tab.key
                        ? 'bg-primary-600 text-white shadow-sm'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredHistory =
                historyFilter === 'all'
                  ? paidInvoices
                  : paidInvoices.filter((i) => i.status === historyFilter);

              if (filteredHistory.length === 0) {
                return (
                  <div className="text-xs text-secondary py-4 text-center border border-dashed border-base rounded-xl">
                    {historyFilter === 'paid'
                      ? 'No paid invoices recorded yet.'
                      : historyFilter === 'void'
                        ? 'No voided invoices.'
                        : 'No completed payments recorded yet.'}
                  </div>
                );
              }

              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-base text-secondary">
                      <tr>
                        <th className="py-2.5 pr-4 font-semibold">Invoice #</th>
                        <th className="py-2.5 px-4 font-semibold">Billing Period</th>
                        <th className="py-2.5 px-4 font-semibold">Amount</th>
                        <th className="py-2.5 px-4 font-semibold">Status</th>
                        <th className="py-2.5 pl-4 font-semibold text-right">Paid Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base">
                      {filteredHistory.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-2.5 pr-4 font-mono font-semibold text-primary">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-2.5 px-4 text-secondary">
                            {new Date(inv.periodStart).toLocaleDateString()} –{' '}
                            {new Date(inv.periodEnd).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 px-4 font-mono font-semibold text-primary">
                            {inv.currency} {Number(inv.total ?? inv.amountPaid ?? 0).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4">
                            <StatusPill tone={inv.status === 'paid' ? 'success' : 'neutral'}>
                              {inv.status.toUpperCase()}
                            </StatusPill>
                          </td>
                          <td className="py-2.5 pl-4 text-right text-secondary">
                            {inv.paidAt
                              ? new Date(inv.paidAt).toLocaleDateString()
                              : new Date(inv.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </Card>

          <PlanComparison view={view} onRequest={setRequestPlanId} />

          {requestPlanId ? (
            (() => {
              const target = planById(view, requestPlanId);
              const isCustomRequest =
                requestPlanId === 'custom' ||
                target?.pricingModel === 'custom' ||
                target?.isCustom ||
                target?.monthlyPrice == null;
              return isCustomRequest ? (
                <UpgradeRequestModal
                  open
                  onClose={() => setRequestPlanId(null)}
                  view={view}
                  targetPlanId={requestPlanId}
                />
              ) : (
                <PlanChangeModal
                  open
                  onClose={() => setRequestPlanId(null)}
                  view={view}
                  targetPlanCode={requestPlanId}
                  onSuccess={() => void reload()}
                />
              );
            })()
          ) : null}
        </>
      )}
    </div>
  );
}
