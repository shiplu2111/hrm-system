import { createHmac } from 'crypto';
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

const EPS_BASE_URLS: Record<PaymentGatewayMode, string> = {
  sandbox: 'https://sandboxpgapi.eps.com.bd',
  production: 'https://pgapi.eps.com.bd',
};

@Injectable()
export class EpsGateway implements BillingGatewayAdapter {
  readonly gatewayId = 'eps' as const;
  private readonly logger = new Logger(EpsGateway.name);

  constructor(private readonly platformSettings: PlatformSettingsService) {}

  private generateXHash(data: string, hashKey: string): string {
    return createHmac('sha512', hashKey).update(data).digest('base64');
  }

  private async getConfig() {
    const cfg = await this.platformSettings.getDecryptedPaymentGatewayConfig('eps');
    if (!cfg.isActive) {
      throw new BadRequestException('EPS payment gateway is currently inactive.');
    }
    if (!cfg.merchantId || !cfg.storeId || !cfg.username || !cfg.password || !cfg.hashKey) {
      throw new BadRequestException(
        'EPS credentials (Merchant ID, Store ID, Username, Password, Hash Key) are not fully configured.',
      );
    }
    return cfg;
  }

  private async getAuthToken(
    baseUrl: string,
    username: string,
    password: string,
    hashKey: string,
  ): Promise<string> {
    const response = await fetch(`${baseUrl}/v1/Auth/GetToken`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hash': this.generateXHash(username, hashKey),
      },
      body: JSON.stringify({ userName: username, password }),
    });

    const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const token = typeof raw.token === 'string' ? raw.token : '';
    if (!response.ok || !token) {
      const reason =
        typeof raw.errorMessage === 'string' && raw.errorMessage
          ? raw.errorMessage
          : 'Failed to authenticate with EPS GetToken API.';
      throw new BadRequestException(reason);
    }
    return token;
  }

  async initiateCheckout(
    input: GatewayInitiateCheckoutInput,
  ): Promise<GatewayInitiateCheckoutResult> {
    const cfg = await this.getConfig();
    const baseUrl = EPS_BASE_URLS[cfg.mode];
    const token = await this.getAuthToken(baseUrl, cfg.username, cfg.password, cfg.hashKey);

    const merchantTransactionId = input.checkoutSessionId;
    const response = await fetch(`${baseUrl}/v1/EPSEngine/InitializeEPS`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-hash': this.generateXHash(merchantTransactionId, cfg.hashKey),
      },
      body: JSON.stringify({
        storeId: cfg.storeId,
        merchantId: cfg.merchantId,
        CustomerOrderId: input.checkoutSessionId,
        merchantTransactionId,
        transactionTypeId: 1,
        totalAmount: Number(input.amount.toFixed(2)),
        successUrl: input.successUrl,
        failUrl: input.failUrl,
        cancelUrl: input.cancelUrl,
        customerName: input.customerName || 'Tenant Admin',
        customerEmail: input.customerEmail || 'billing@monohr.io',
        customerAddress: 'Dhaka',
        customerCity: 'Dhaka',
        customerState: 'Dhaka',
        customerPostcode: '1000',
        customerCountry: 'BD',
        customerPhone: input.customerPhone || '01700000000',
        productName: input.productName.slice(0, 200),
        productProfile: 'non-physical-goods',
        productCategory: 'SaaS Subscription',
      }),
    });

    const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const redirectUrl = typeof raw.RedirectURL === 'string' ? raw.RedirectURL : '';
    if (!response.ok || !redirectUrl) {
      const reason =
        typeof raw.ErrorMessage === 'string' && raw.ErrorMessage
          ? raw.ErrorMessage
          : 'Failed to initialize EPS checkout session.';
      this.logger.warn(`EPS initiation failed (${cfg.mode}): ${reason}`);
      throw new BadRequestException(reason);
    }

    return {
      checkoutUrl: redirectUrl,
      mode: cfg.mode,
      gatewayTransactionId:
        typeof raw.TransactionId === 'string' ? raw.TransactionId : merchantTransactionId,
      rawResponse: raw,
    };
  }

  async verifyCallback(
    input: GatewayVerifyCallbackInput,
  ): Promise<GatewayVerifyCallbackResult> {
    const cfg = await this.getConfig();
    const baseUrl = EPS_BASE_URLS[cfg.mode];

    const rawStatus = String(input.payload.Status ?? input.payload.status ?? '').toLowerCase();
    if (rawStatus === 'cancel' || rawStatus === 'canceled' || rawStatus === 'cancelled') {
      return {
        verified: false,
        status: 'cancelled',
        reason: 'Payment cancelled by user at EPS.',
        rawPayload: input.payload,
      };
    }
    if (rawStatus === 'fail' || rawStatus === 'failed') {
      return {
        verified: false,
        status: 'failed',
        reason: 'Payment failed at EPS.',
        rawPayload: input.payload,
      };
    }

    const merchantTransactionId =
      String(
        input.payload.MerchantTransactionId ?? input.payload.merchantTransactionId ?? '',
      ).trim() || input.checkoutSessionId;

    const token = await this.getAuthToken(baseUrl, cfg.username, cfg.password, cfg.hashKey);
    const response = await fetch(
      `${baseUrl}/v1/EPSEngine/CheckMerchantTransactionStatus?merchantTransactionId=${encodeURIComponent(merchantTransactionId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-hash': this.generateXHash(merchantTransactionId, cfg.hashKey),
        },
      },
    );

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const status = String(data.Status ?? data.status ?? '').toLowerCase();
    if (!response.ok || status !== 'success') {
      return {
        verified: false,
        status: status === 'pending' ? 'pending' : 'failed',
        reason: `EPS transaction verification returned status "${status || 'unknown'}".`,
        rawPayload: data,
      };
    }

    const returnedMerchantTx = String(
      data.MerchantTransactionId ?? merchantTransactionId,
    ).trim();
    if (returnedMerchantTx !== input.checkoutSessionId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'EPS merchantTransactionId mismatch.',
        rawPayload: data,
      };
    }

    const paidAmount = Number(data.TotalAmount ?? data.totalAmount ?? 0);
    if (!Number.isFinite(paidAmount) || Math.abs(paidAmount - input.expectedAmount) > 0.01) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid amount (${paidAmount}) does not match expected (${input.expectedAmount}).`,
        rawPayload: data,
      };
    }

    const txId = String(data.EPSTransactionId || data.TransactionId || returnedMerchantTx);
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
