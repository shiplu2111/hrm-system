import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { PaymentGatewayMode } from '@hrm/shared-types';
import { PlatformSettingsService } from '../../platform/settings/platform-settings.service';
import type {
  BillingGatewayAdapter,
  GatewayInitiateCheckoutInput,
  GatewayInitiateCheckoutResult,
  GatewayVerifyCallbackInput,
  GatewayVerifyCallbackResult,
} from './payment-gateway.interface';

const PAYSTATION_BASE_URLS: Record<PaymentGatewayMode, string> = {
  sandbox: 'https://sandbox.paystation.com.bd',
  production: 'https://api.paystation.com.bd',
};

@Injectable()
export class PayStationGateway implements BillingGatewayAdapter {
  readonly gatewayId = 'paystation' as const;
  private readonly logger = new Logger(PayStationGateway.name);

  constructor(private readonly platformSettings: PlatformSettingsService) {}

  private async getConfig() {
    const cfg = await this.platformSettings.getDecryptedPaymentGatewayConfig('paystation');
    if (!cfg.isActive) {
      throw new BadRequestException('PayStation payment gateway is currently inactive.');
    }
    if (!cfg.merchantId || !cfg.password) {
      throw new BadRequestException(
        'PayStation credentials (Merchant ID / Password) are not configured.',
      );
    }
    return cfg;
  }

  async initiateCheckout(
    input: GatewayInitiateCheckoutInput,
  ): Promise<GatewayInitiateCheckoutResult> {
    const cfg = await this.getConfig();
    const baseUrl = PAYSTATION_BASE_URLS[cfg.mode];

    const body = {
      merchantId: cfg.merchantId,
      password: cfg.password,
      invoice_number: input.checkoutSessionId,
      currency: input.currency.toUpperCase(),
      payment_amount: input.amount.toFixed(2),
      reference: input.tenantId,
      cust_name: input.customerName || 'Tenant Admin',
      cust_phone: input.customerPhone || '01700000000',
      cust_email: input.customerEmail || 'billing@monohr.io',
      cust_address: 'Dhaka, Bangladesh',
      callback_url: input.successUrl,
      checkout_items: input.productName.slice(0, 250),
    };

    const response = await fetch(`${baseUrl}/initiate-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const statusCode = String(raw.status_code ?? '');
    const paymentUrl = typeof raw.payment_url === 'string' ? raw.payment_url : '';

    if (!response.ok || statusCode !== '200' || !paymentUrl) {
      const reason =
        typeof raw.message === 'string' && raw.message
          ? raw.message
          : 'Failed to initialize PayStation checkout session.';
      this.logger.warn(`PayStation initiation failed (${cfg.mode}): ${reason}`);
      throw new BadRequestException(reason);
    }

    return {
      checkoutUrl: paymentUrl,
      mode: cfg.mode,
      gatewayTransactionId: input.checkoutSessionId,
      rawResponse: raw,
    };
  }

  async verifyCallback(
    input: GatewayVerifyCallbackInput,
  ): Promise<GatewayVerifyCallbackResult> {
    const cfg = await this.getConfig();

    const rawStatus = String(input.payload.status ?? '').toLowerCase();
    if (rawStatus === 'canceled' || rawStatus === 'cancelled') {
      return {
        verified: false,
        status: 'cancelled',
        reason: 'Payment cancelled by user at PayStation.',
        rawPayload: input.payload,
      };
    }
    if (rawStatus === 'failed') {
      return {
        verified: false,
        status: 'failed',
        reason: String(input.payload.message ?? 'Payment failed at PayStation.'),
        rawPayload: input.payload,
      };
    }

    const invoiceNumber =
      String(input.payload.invoice_number ?? '').trim() || input.checkoutSessionId;
    const baseUrl = PAYSTATION_BASE_URLS[cfg.mode];

    const response = await fetch(`${baseUrl}/transaction-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        merchantId: cfg.merchantId,
      },
      body: JSON.stringify({ invoice_number: invoiceNumber }),
    });

    const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const statusCode = String(raw.status_code ?? '');
    const data = (raw.data ?? {}) as Record<string, unknown>;
    const trxStatus = String(data.trx_status ?? '').toLowerCase();

    if (!response.ok || statusCode !== '200' || trxStatus !== 'success') {
      return {
        verified: false,
        status: trxStatus === 'processing' ? 'pending' : 'failed',
        reason:
          typeof raw.message === 'string' && raw.message
            ? `${raw.message} (trx_status=${trxStatus || 'unknown'})`
            : `PayStation verification failed (status_code=${statusCode}).`,
        rawPayload: raw,
      };
    }

    const returnedInvoice = String(data.invoice_number ?? invoiceNumber).trim();
    if (returnedInvoice !== input.checkoutSessionId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'PayStation invoice_number mismatch.',
        rawPayload: raw,
      };
    }

    const paidAmount = Number(data.payment_amount ?? 0);
    if (!Number.isFinite(paidAmount) || Math.abs(paidAmount - input.expectedAmount) > 0.01) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid amount (${paidAmount}) does not match expected (${input.expectedAmount}).`,
        rawPayload: raw,
      };
    }

    const trxId = String(data.trx_id || input.payload.trx_id || returnedInvoice);
    return {
      verified: true,
      status: 'paid',
      gatewayTransactionId: trxId,
      paidAmount,
      paidCurrency: input.expectedCurrency.toUpperCase(),
      rawPayload: raw,
    };
  }
}
