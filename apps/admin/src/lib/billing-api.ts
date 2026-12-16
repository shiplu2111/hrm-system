import type {
  AvailableBillingGatewayItem,
  InvoiceView,
  PaymentGatewayId,
  PaymentGatewayMode,
  PlanChangePreview,
  PlanChangeResult,
  TenantSubscriptionView,
} from '@hrm/shared-types';
import { tenantApiRequest } from './tenant-api-client';

export interface InitiateCheckoutResult {
  checkoutSessionId: string;
  gateway: PaymentGatewayId;
  mode: PaymentGatewayMode;
  checkoutUrl: string;
}

export interface CheckoutSessionStatusView {
  id: string;
  gateway: string;
  mode: string;
  currency: string;
  amount: number;
  status: 'pending' | 'paid' | 'failed' | 'expired';
  invoiceId: string | null;
  targetPlanId: string | null;
  gatewayTransactionId: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export function getSubscription(): Promise<TenantSubscriptionView | null> {
  return tenantApiRequest<TenantSubscriptionView | null>('/tenant/subscription');
}

export function previewPlanChange(targetPlanCode: string): Promise<PlanChangePreview> {
  return tenantApiRequest<PlanChangePreview>(
    `/tenant/subscription/plan-change-preview?targetPlanCode=${encodeURIComponent(targetPlanCode)}`,
  );
}

export function executePlanChange(targetPlanCode: string): Promise<PlanChangeResult> {
  return tenantApiRequest<PlanChangeResult>('/tenant/subscription/change-plan', {
    method: 'POST',
    body: JSON.stringify({ targetPlanCode }),
  });
}

export function updateBillingCurrency(
  currency: string,
): Promise<{ billingCurrency: string }> {
  return tenantApiRequest<{ billingCurrency: string }>(
    '/tenant/subscription/billing-currency',
    {
      method: 'PATCH',
      body: JSON.stringify({ currency }),
    },
  );
}

export function getAvailableGateways(currency?: string): Promise<{
  billingCurrency: string;
  gateways: AvailableBillingGatewayItem[];
}> {
  const qs = currency ? `?currency=${encodeURIComponent(currency)}` : '';
  return tenantApiRequest<{
    billingCurrency: string;
    gateways: AvailableBillingGatewayItem[];
  }>(`/tenant/subscription/available-gateways${qs}`);
}

export function initiateGatewayCheckout(input: {
  checkoutSessionId?: string;
  invoiceId?: string;
  gateway: PaymentGatewayId;
}): Promise<InitiateCheckoutResult> {
  return tenantApiRequest<InitiateCheckoutResult>(
    '/tenant/subscription/checkout/initiate',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function getCheckoutSessionStatus(
  sessionId: string,
): Promise<CheckoutSessionStatusView> {
  return tenantApiRequest<CheckoutSessionStatusView>(
    `/tenant/subscription/checkout/${encodeURIComponent(sessionId)}`,
  );
}

export function listTenantInvoices(): Promise<InvoiceView[]> {
  return tenantApiRequest<InvoiceView[]>('/tenant/invoices');
}

export function updateAutoPay(
  enabled: boolean,
  gateway?: PaymentGatewayId | null,
): Promise<{
  autoPayEnabled: boolean;
  autoPayGateway: string | null;
  hasSavedPaymentMethod: boolean;
}> {
  return tenantApiRequest<{
    autoPayEnabled: boolean;
    autoPayGateway: string | null;
    hasSavedPaymentMethod: boolean;
  }>('/tenant/subscription/auto-pay', {
    method: 'PATCH',
    body: JSON.stringify({ enabled, gateway }),
  });
}

