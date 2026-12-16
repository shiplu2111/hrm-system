import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import Stripe from 'stripe';
import { PlatformSettingsService } from '../../platform/settings/platform-settings.service';
import type {
  BillingGatewayAdapter,
  GatewayChargeTokenInput,
  GatewayChargeTokenResult,
  GatewayInitiateCheckoutInput,
  GatewayInitiateCheckoutResult,
  GatewayVerifyCallbackInput,
  GatewayVerifyCallbackResult,
} from './payment-gateway.interface';

const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

@Injectable()
export class StripeGateway implements BillingGatewayAdapter {
  readonly gatewayId = 'stripe' as const;
  private readonly logger = new Logger(StripeGateway.name);

  constructor(private readonly platformSettings: PlatformSettingsService) {}

  private toMinorUnits(amount: number, currency: string): number {
    return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase())
      ? Math.round(amount)
      : Math.round(amount * 100);
  }

  private fromMinorUnits(amount: number, currency: string): number {
    return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase())
      ? amount
      : Number((amount / 100).toFixed(2));
  }

  private async getConfig() {
    const cfg = await this.platformSettings.getDecryptedPaymentGatewayConfig('stripe');
    if (!cfg.isActive) {
      throw new BadRequestException('Stripe payment gateway is currently inactive.');
    }
    if (!cfg.secretKey) {
      throw new BadRequestException('Stripe Secret Key is not configured in Platform Settings.');
    }
    return cfg;
  }

  private createClient(secretKey: string): Stripe {
    return new Stripe(secretKey, {
      apiVersion: '2025-02-24.acacia' as any,
    });
  }

  async initiateCheckout(
    input: GatewayInitiateCheckoutInput,
  ): Promise<GatewayInitiateCheckoutResult> {
    const cfg = await this.getConfig();
    const stripe = this.createClient(cfg.secretKey);
    const currencyLower = input.currency.toLowerCase();
    const unitAmount = this.toMinorUnits(input.amount, input.currency);

    const separatorSuccess = input.successUrl.includes('?') ? '&' : '?';
    const separatorCancel = input.cancelUrl.includes('?') ? '&' : '?';

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: input.customerEmail || undefined,
      client_reference_id: input.checkoutSessionId,
      payment_intent_data: {
        setup_future_usage: 'off_session',
        metadata: {
          checkoutSessionId: input.checkoutSessionId,
          tenantId: input.tenantId,
        },
      },
      line_items: [
        {
          price_data: {
            currency: currencyLower,
            product_data: {
              name: input.productName.slice(0, 200),
            },
            unit_amount: unitAmount,
          },
          quantity: 1,
        },
      ],
      metadata: {
        checkoutSessionId: input.checkoutSessionId,
        tenantId: input.tenantId,
      },
      success_url: `${input.successUrl}${separatorSuccess}stripe_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${input.cancelUrl}${separatorCancel}status=cancelled`,
    });

    if (!session.url) {
      this.logger.warn(`Stripe checkout session created without URL (${session.id})`);
      throw new BadRequestException('Failed to create Stripe Checkout URL.');
    }

    return {
      checkoutUrl: session.url,
      mode: cfg.mode,
      gatewaySessionKey: session.id,
      gatewayTransactionId: session.id,
      rawResponse: { id: session.id, url: session.url },
    };
  }

  async verifyCallback(
    input: GatewayVerifyCallbackInput,
  ): Promise<GatewayVerifyCallbackResult> {
    const cfg = await this.getConfig();

    const rawStatus = String(input.payload.status ?? '').toLowerCase();
    if (rawStatus === 'cancelled' || rawStatus === 'canceled') {
      return {
        verified: false,
        status: 'cancelled',
        reason: 'Payment cancelled by user at Stripe Checkout.',
        rawPayload: input.payload,
      };
    }

    const stripeSessionId = String(
      input.payload.stripe_session_id ?? input.payload.session_id ?? '',
    ).trim();
    if (!stripeSessionId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'Missing stripe_session_id in callback payload.',
        rawPayload: input.payload,
      };
    }

    const stripe = this.createClient(cfg.secretKey);
    const session = await stripe.checkout.sessions.retrieve(stripeSessionId, {
      expand: ['payment_intent'],
    });

    if (session.payment_status !== 'paid') {
      return {
        verified: false,
        status: session.payment_status === 'unpaid' ? 'pending' : 'failed',
        reason: `Stripe checkout session payment_status is "${session.payment_status}".`,
        rawPayload: session as unknown as Record<string, unknown>,
      };
    }

    const refSessionId =
      session.metadata?.checkoutSessionId || session.client_reference_id || '';
    if (refSessionId && refSessionId !== input.checkoutSessionId) {
      return {
        verified: false,
        status: 'failed',
        reason: 'Stripe checkoutSessionId mismatch.',
        rawPayload: session as unknown as Record<string, unknown>,
      };
    }

    const paidCurrency = (session.currency || input.expectedCurrency).toUpperCase();
    if (paidCurrency !== input.expectedCurrency.toUpperCase()) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid currency (${paidCurrency}) does not match expected (${input.expectedCurrency}).`,
        rawPayload: session as unknown as Record<string, unknown>,
      };
    }

    const paidAmount =
      typeof session.amount_total === 'number'
        ? this.fromMinorUnits(session.amount_total, paidCurrency)
        : 0;
    if (Math.abs(paidAmount - input.expectedAmount) > 0.01) {
      return {
        verified: false,
        status: 'failed',
        reason: `Paid amount (${paidAmount}) does not match expected (${input.expectedAmount}).`,
        rawPayload: session as unknown as Record<string, unknown>,
      };
    }

    const expandedPi =
      session.payment_intent && typeof session.payment_intent === 'object'
        ? session.payment_intent
        : null;
    const txId =
      expandedPi?.id ??
      (typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.id);
    const customerId =
      typeof session.customer === 'string'
        ? session.customer
        : typeof expandedPi?.customer === 'string'
          ? expandedPi.customer
          : undefined;
    const paymentMethodToken =
      typeof expandedPi?.payment_method === 'string'
        ? expandedPi.payment_method
        : undefined;

    return {
      verified: true,
      status: 'paid',
      gatewayTransactionId: txId,
      customerId,
      paymentMethodToken,
      paidAmount,
      paidCurrency,
      rawPayload: session as unknown as Record<string, unknown>,
    };
  }

  async verifyWebhookSignature(
    rawBody: string | Buffer,
    signature: string,
  ): Promise<Stripe.Event | null> {
    const cfg = await this.platformSettings.getDecryptedPaymentGatewayConfig('stripe');
    if (!cfg.secretKey || !cfg.webhookSecret) {
      return null;
    }
    const stripe = this.createClient(cfg.secretKey);
    try {
      return stripe.webhooks.constructEvent(rawBody, signature, cfg.webhookSecret);
    } catch (err: any) {
      this.logger.warn(`Stripe webhook signature verification failed: ${err?.message}`);
      throw new BadRequestException({
        code: 'INVALID_SIGNATURE',
        message: 'Invalid Stripe webhook signature',
      });
    }
  }

  async chargeSavedToken(
    input: GatewayChargeTokenInput,
  ): Promise<GatewayChargeTokenResult> {
    const cfg = await this.getConfig();
    const stripe = this.createClient(cfg.secretKey);

    try {
      const pi = await stripe.paymentIntents.create({
        amount: this.toMinorUnits(input.amount, input.currency),
        currency: input.currency.toLowerCase(),
        customer: input.customerId,
        payment_method: input.paymentToken,
        off_session: true,
        confirm: true,
        description: input.description,
        metadata: {
          tenantId: input.tenantId,
          invoiceId: input.invoiceId,
        },
      });

      return {
        success: pi.status === 'succeeded',
        gatewayTransactionId: pi.id,
        reason: pi.status === 'succeeded' ? undefined : `PaymentIntent status: ${pi.status}`,
        rawResponse: { id: pi.id, status: pi.status },
      };
    } catch (err: any) {
      return {
        success: false,
        reason: err?.message || 'Stripe off-session charge failed',
      };
    }
  }
}
