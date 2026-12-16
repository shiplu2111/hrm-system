import { BadRequestException } from '@nestjs/common';
import Stripe from 'stripe';
import { StripeGateway } from './stripe.gateway';

jest.mock('stripe', () => {
  return jest.fn().mockImplementation(() => ({
    checkout: {
      sessions: {
        create: jest.fn().mockResolvedValue({
          id: 'cs_test_123',
          url: 'https://checkout.stripe.com/c/pay/cs_test_123',
        }),
        retrieve: jest.fn().mockResolvedValue({
          id: 'cs_test_123',
          payment_status: 'paid',
          currency: 'usd',
          amount_total: 4900,
          payment_intent: 'pi_test_999',
          client_reference_id: 'sess-st-1',
          metadata: { checkoutSessionId: 'sess-st-1' },
        }),
      },
    },
    webhooks: {
      constructEvent: jest.fn().mockReturnValue({
        id: 'evt_1',
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_test_123' } },
      }),
    },
    paymentIntents: {
      create: jest.fn().mockResolvedValue({
        id: 'pi_off_1',
        status: 'succeeded',
      }),
    },
  }));
});

describe('StripeGateway', () => {
  const mockPlatformSettings = {
    getDecryptedPaymentGatewayConfig: jest.fn(),
  };

  let gateway: StripeGateway;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new StripeGateway(mockPlatformSettings as any);
  });

  it('throws when Stripe is inactive', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: false,
      mode: 'sandbox',
      secretKey: 'sk_test_123',
      webhookSecret: 'whsec_123',
    });

    await expect(
      gateway.initiateCheckout({
        checkoutSessionId: 'sess-st-1',
        tenantId: 'ten-1',
        amount: 49,
        currency: 'USD',
        customerName: 'Demo',
        customerEmail: 'admin@demo.io',
        productName: 'Starter Plan',
        successUrl: 'http://localhost/cb?sessionId=sess-st-1',
        failUrl: 'http://localhost/cb',
        cancelUrl: 'http://localhost/cb',
        ipnUrl: 'http://localhost/ipn',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('initiates Stripe Checkout Session with setup_future_usage off_session', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      secretKey: 'sk_test_123',
      webhookSecret: 'whsec_123',
    });

    const res = await gateway.initiateCheckout({
      checkoutSessionId: 'sess-st-1',
      tenantId: 'ten-1',
      amount: 49,
      currency: 'USD',
      customerName: 'Demo',
      customerEmail: 'admin@demo.io',
      productName: 'Starter Plan',
      successUrl: 'http://localhost/cb?sessionId=sess-st-1',
      failUrl: 'http://localhost/cb',
      cancelUrl: 'http://localhost/cb',
      ipnUrl: 'http://localhost/ipn',
    });

    expect(Stripe).toHaveBeenCalledWith('sk_test_123', expect.any(Object));
    expect(res).toEqual(
      expect.objectContaining({
        checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_123',
        mode: 'sandbox',
        gatewaySessionKey: 'cs_test_123',
      }),
    );
  });

  it('verifies Stripe checkout session retrieval and amount/currency', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'production',
      secretKey: 'sk_live_123',
      webhookSecret: 'whsec_live',
    });

    const res = await gateway.verifyCallback({
      checkoutSessionId: 'sess-st-1',
      expectedAmount: 49,
      expectedCurrency: 'USD',
      payload: { stripe_session_id: 'cs_test_123' },
    });

    expect(res).toEqual(
      expect.objectContaining({
        verified: true,
        status: 'paid',
        gatewayTransactionId: 'pi_test_999',
        paidAmount: 49,
        paidCurrency: 'USD',
      }),
    );
  });

  it('verifies webhook signature using PlatformSettings webhookSecret and charges saved token', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      secretKey: 'sk_test_123',
      webhookSecret: 'whsec_test_123',
    });

    const evt = await gateway.verifyWebhookSignature('{"id":"evt_1"}', 't=1,v1=sig');
    expect(evt?.id).toBe('evt_1');

    const charge = await gateway.chargeSavedToken({
      tenantId: 'ten-1',
      invoiceId: 'inv-1',
      amount: 49,
      currency: 'USD',
      paymentToken: 'pm_123',
      customerId: 'cus_123',
    });
    expect(charge).toEqual(
      expect.objectContaining({
        success: true,
        gatewayTransactionId: 'pi_off_1',
      }),
    );
  });
});
