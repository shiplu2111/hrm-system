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

const SSLCOMMERZ_BASE_URLS: Record<PaymentGatewayMode, string> = {
  sandbox: 'https://sandbox.sslcommerz.com',
  production: 'https://securepay.sslcommerz.com',
};

@Injectable()
export class SslCommerzGateway implements BillingGatewayAdapter {
  readonly gatewayId = 'sslcommerz' as const;
  private readonly logger = new Logger(SslCommerzGateway.name);

  constructor(private readonly platformSettings: PlatformSettingsService) {}

  private async getConfig() {
    const cfg = await this.platformSettings.getDecryptedPaymentGatewayConfig('sslcommerz');
    if (!cfg.isActive) {
      throw new BadRequestException('SSLCommerz payment gateway is currently inactive.');
    }
    if (!cfg.storeId || !cfg.storePassword) {
      throw new BadRequestException('SSLCommerz credentials (Store ID / Password) are not configured.');
    }
    return cfg;
  }

  async initiateCheckout(
    input: GatewayInitiateCheckoutInput,
  ): Promise<GatewayInitiateCheckoutResult> {
    const cfg = await this.getConfig();
    const baseUrl = SSLCOMMERZ_BASE_URLS[cfg.mode];

    const params = new URLSearchParams({
      store_id: cfg.storeId,
      store_passwd: cfg.storePassword,
      total_amount: input.amount.toFixed(2),
      currency: input.currency.toUpperCase(),
      tran_id: input.checkoutSessionId,
      success_url: input.successUrl,
      fail_url: input.failUrl,
      cancel_url: input.cancelUrl,
      ipn_url: input.ipnUrl,
      shipping_method: 'NO',
      product_name: input.productName.slice(0, 250),
      product_category: 'SaaS Subscription',
      product_profile: 'non-physical-goods',
      cus_name: input.customerName || 'Tenant Admin',
      cus_email: input.customerEmail || 'billing@monohr.io',
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_postcode: '1000',
      cus_country: 'Bangladesh',
      cus_phone: input.customerPhone || '01700000000',
      value_a: input.checkoutSessionId,
      value_b: input.tenantId,
    });

    const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const gatewayPageUrl = typeof raw.GatewayPageURL === 'string' ? raw.GatewayPageURL : '';
    const status = typeof raw.status === 'string' ? raw.status.toUpperCase() : '';

    if (!response.ok || status !== 'SUCCESS' || !gatewayPageUrl) {
      const reason =
        typeof raw.failedreason === 'string' && raw.failedreason
          ? raw.failedreason
          : 'Failed to initialize SSLCommerz checkout session.';
      this.logger.warn(`SSLCommerz session initiation failed (${cfg.mode}): ${reason}`);
      throw new BadRequestException(reason);
    }

    return {
      checkoutUrl: gatewayPageUrl,
      mode: cfg.mode,
      gatewaySessionKey: typeof raw.sessionkey === 'string' ? raw.sessionkey : undefined,
      gatewayTransactionId: input.checkoutSessionId,
      rawResponse: raw,
    };
  }

  async verifyCallback(
    input: GatewayVerifyCallbackInput,
  ): Promise<GatewayVerifyCallbackResult> {
    const cfg = await this.getConfig();
    const baseUrl = SSLCOMMERZ_BASE_URLS[cfg.mode];

    const payloadStatus = String(input.payload.status ?? '').toUpperCase();
    if (payloadStatus === 'CANCELLED') {
      return {
        verified: false,
        status: 'cancelled',
        reason: 'Payment cancelled by user at SSLCommerz.',
        rawPayload: input.payload,
      };
    }
    if (payloadStatus === 'FAILED') {
      return {
        verified: false,
        status: 'failed',
        reason: String(input.payload.error ?? 'Payment failed at SSLCommerz.'),
        rawPayload: input.payload,
      };
    }

    const valId = String(input.payload.val_id ?? '').trim();
    if (!valId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'Missing SSLCommerz val_id in callback payload.',
        rawPayload: input.payload,
      };
    }

    const query = new URLSearchParams({
      val_id: valId,
      store_id: cfg.storeId,
      store_passwd: cfg.storePassword,
      format: 'json',
    });

    const response = await fetch(
      `${baseUrl}/validator/api/validationserverAPI.php?${query.toString()}`,
    );
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;

    const validationStatus = String(data.status ?? '').toUpperCase();
    if (!response.ok || !['VALID', 'VALIDATED'].includes(validationStatus)) {
      return {
        verified: false,
        status: 'failed',
        reason: `SSLCommerz order validation returned status "${validationStatus || 'UNKNOWN'}".`,
        rawPayload: data,
      };
    }

    const returnedTranId = String(data.tran_id ?? input.payload.tran_id ?? '').trim();
    if (returnedTranId && returnedTranId !== input.checkoutSessionId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'SSLCommerz tran_id mismatch.',
        rawPayload: data,
      };
    }

    const paidAmount = Number(data.amount ?? data.currency_amount ?? 0);
    if (!Number.isFinite(paidAmount) || Math.abs(paidAmount - input.expectedAmount) > 0.01) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid amount (${paidAmount}) does not match expected (${input.expectedAmount}).`,
        rawPayload: data,
      };
    }

    const paidCurrency = String(
      data.currency_type ?? data.currency ?? input.expectedCurrency,
    ).toUpperCase();
    if (paidCurrency !== input.expectedCurrency.toUpperCase()) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid currency (${paidCurrency}) does not match expected (${input.expectedCurrency}).`,
        rawPayload: data,
      };
    }

    const gatewayTransactionId = String(data.bank_tran_id || valId);
    return {
      verified: true,
      status: 'paid',
      gatewayTransactionId,
      paidAmount,
      paidCurrency,
      rawPayload: data,
    };
  }
}
