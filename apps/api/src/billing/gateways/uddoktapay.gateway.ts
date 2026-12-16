import { timingSafeEqual } from 'crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PlatformSettingsService } from '../../platform/settings/platform-settings.service';
import type {
  BillingGatewayAdapter,
  GatewayInitiateCheckoutInput,
  GatewayInitiateCheckoutResult,
  GatewayVerifyCallbackInput,
  GatewayVerifyCallbackResult,
} from './payment-gateway.interface';

const DEFAULT_SANDBOX_BASE_URL = 'https://sandbox.uddoktapay.com';

@Injectable()
export class UddoktaPayGateway implements BillingGatewayAdapter {
  readonly gatewayId = 'uddoktapay' as const;
  private readonly logger = new Logger(UddoktaPayGateway.name);

  constructor(private readonly platformSettings: PlatformSettingsService) {}

  private async getConfig() {
    const cfg = await this.platformSettings.getDecryptedPaymentGatewayConfig('uddoktapay');
    if (!cfg.isActive) {
      throw new BadRequestException('UddoktaPay payment gateway is currently inactive.');
    }
    const baseUrl = (
      cfg.baseUrl || (cfg.mode === 'sandbox' ? DEFAULT_SANDBOX_BASE_URL : '')
    ).replace(/\/+$/, '');
    if (!baseUrl || !cfg.apiKey) {
      throw new BadRequestException(
        'UddoktaPay credentials (Base URL / API Key) are not configured.',
      );
    }
    return { ...cfg, baseUrl };
  }

  private isHeaderApiKeyValid(
    headers: Record<string, string | string[] | undefined> | undefined,
    expectedApiKey: string,
  ): boolean {
    if (!headers) return true;
    const rawHeader =
      headers['rt-uddoktapay-api-key'] ?? headers['RT-UDDOKTAPAY-API-KEY'];
    if (!rawHeader) return true; // Browser redirect callbacks do not carry webhook headers
    const provided = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    const a = Buffer.from(provided);
    const b = Buffer.from(expectedApiKey);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  async initiateCheckout(
    input: GatewayInitiateCheckoutInput,
  ): Promise<GatewayInitiateCheckoutResult> {
    const cfg = await this.getConfig();

    const response = await fetch(`${cfg.baseUrl}/api/checkout-v2`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'RT-UDDOKTAPAY-API-KEY': cfg.apiKey,
      },
      body: JSON.stringify({
        full_name: input.customerName || 'Tenant Admin',
        email: input.customerEmail || 'billing@monohr.io',
        amount: input.amount.toFixed(2),
        metadata: {
          checkout_session_id: input.checkoutSessionId,
          tenant_id: input.tenantId,
        },
        redirect_url: input.successUrl,
        return_type: 'GET',
        cancel_url: input.cancelUrl,
        webhook_url: input.ipnUrl,
      }),
    });

    const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const paymentUrl = typeof raw.payment_url === 'string' ? raw.payment_url : '';

    if (!response.ok || raw.status === false || !paymentUrl) {
      const reason =
        typeof raw.message === 'string' && raw.message
          ? raw.message
          : 'Failed to initialize UddoktaPay checkout session.';
      this.logger.warn(`UddoktaPay initiation failed (${cfg.mode}): ${reason}`);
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

    if (!this.isHeaderApiKeyValid(input.headers, cfg.apiKey)) {
      return {
        verified: false,
        status: 'failed',
        reason: 'Invalid RT-UDDOKTAPAY-API-KEY header on webhook.',
        rawPayload: input.payload,
      };
    }

    const rawStatus = String(input.payload.status ?? '').toUpperCase();
    if (rawStatus === 'CANCELLED' || rawStatus === 'CANCELED') {
      return {
        verified: false,
        status: 'cancelled',
        reason: 'Payment cancelled by user at UddoktaPay.',
        rawPayload: input.payload,
      };
    }

    const invoiceId = String(input.payload.invoice_id ?? '').trim();
    if (!invoiceId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'Missing UddoktaPay invoice_id in callback payload.',
        rawPayload: input.payload,
      };
    }

    const response = await fetch(`${cfg.baseUrl}/api/verify-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'RT-UDDOKTAPAY-API-KEY': cfg.apiKey,
      },
      body: JSON.stringify({ invoice_id: invoiceId }),
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const verifiedStatus = String(data.status ?? '').toUpperCase();

    if (!response.ok || verifiedStatus !== 'COMPLETED') {
      return {
        verified: false,
        status: verifiedStatus === 'PENDING' ? 'pending' : 'failed',
        reason: `UddoktaPay verify-payment returned status "${verifiedStatus || 'UNKNOWN'}".`,
        rawPayload: data,
      };
    }

    const meta = (data.metadata ?? {}) as Record<string, unknown>;
    if (
      typeof meta.checkout_session_id === 'string' &&
      meta.checkout_session_id !== input.checkoutSessionId
    ) {
      return {
        verified: false,
        status: 'failed',
        reason: 'UddoktaPay checkout_session_id metadata mismatch.',
        rawPayload: data,
      };
    }

    const paidAmount = Number(data.amount ?? 0);
    if (!Number.isFinite(paidAmount) || Math.abs(paidAmount - input.expectedAmount) > 0.01) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid amount (${paidAmount}) does not match expected (${input.expectedAmount}).`,
        rawPayload: data,
      };
    }

    const txId = String(data.transaction_id || invoiceId);
    return {
      verified: true,
      status: 'paid',
      gatewayTransactionId: txId,
      paidAmount,
      paidCurrency: input.expectedCurrency.toUpperCase(),
      rawPayload: data,
    };
  }
}
