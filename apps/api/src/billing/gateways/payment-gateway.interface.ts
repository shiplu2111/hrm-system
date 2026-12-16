import type { PaymentGatewayId, PaymentGatewayMode } from '@hrm/shared-types';

export interface GatewayInitiateCheckoutInput {
  checkoutSessionId: string;
  tenantId: string;
  amount: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  productName: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
}

export interface GatewayInitiateCheckoutResult {
  checkoutUrl: string;
  mode: PaymentGatewayMode;
  gatewaySessionKey?: string;
  gatewayTransactionId?: string;
  rawResponse?: Record<string, unknown>;
}

export interface GatewayVerifyCallbackInput {
  checkoutSessionId: string;
  expectedAmount: number;
  expectedCurrency: string;
  payload: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
}

export interface GatewayVerifyCallbackResult {
  verified: boolean;
  status: 'paid' | 'failed' | 'cancelled' | 'pending';
  gatewayTransactionId?: string;
  customerId?: string;
  paymentMethodToken?: string;
  paidAmount?: number;
  paidCurrency?: string;
  reason?: string;
  rawPayload?: Record<string, unknown>;
}

export interface GatewayChargeTokenInput {
  tenantId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  paymentToken: string;
  customerId?: string;
  description?: string;
}

export interface GatewayChargeTokenResult {
  success: boolean;
  gatewayTransactionId?: string;
  reason?: string;
  rawResponse?: Record<string, unknown>;
}

export interface BillingGatewayAdapter {
  readonly gatewayId: PaymentGatewayId;

  initiateCheckout(
    input: GatewayInitiateCheckoutInput,
  ): Promise<GatewayInitiateCheckoutResult>;

  verifyCallback(
    input: GatewayVerifyCallbackInput,
  ): Promise<GatewayVerifyCallbackResult>;

  chargeSavedToken?(
    input: GatewayChargeTokenInput,
  ): Promise<GatewayChargeTokenResult>;
}
