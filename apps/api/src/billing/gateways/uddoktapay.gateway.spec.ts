import { BadRequestException } from '@nestjs/common';
import { UddoktaPayGateway } from './uddoktapay.gateway';

describe('UddoktaPayGateway', () => {
  const mockPlatformSettings = {
    getDecryptedPaymentGatewayConfig: jest.fn(),
  };

  let gateway: UddoktaPayGateway;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new UddoktaPayGateway(mockPlatformSettings as any);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('throws when UddoktaPay is inactive', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: false,
      mode: 'sandbox',
      baseUrl: 'https://sandbox.uddoktapay.com',
      apiKey: 'upay-key',
    });

    await expect(
      gateway.initiateCheckout({
        checkoutSessionId: 'sess-up-1',
        tenantId: 'ten-1',
        amount: 1500,
        currency: 'BDT',
        customerName: 'Demo',
        customerEmail: 'admin@demo.io',
        productName: 'Business Plan',
        successUrl: 'http://localhost/cb',
        failUrl: 'http://localhost/cb',
        cancelUrl: 'http://localhost/cb',
        ipnUrl: 'http://localhost/ipn',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('initiates checkout via /api/checkout-v2 with RT-UDDOKTAPAY-API-KEY', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      baseUrl: 'https://sandbox.uddoktapay.com/',
      apiKey: 'upay-sandbox-key',
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: true,
        message: 'Payment Link',
        payment_url: 'https://sandbox.uddoktapay.com/payment/abc',
      }),
    });
    global.fetch = fetchMock as any;

    const result = await gateway.initiateCheckout({
      checkoutSessionId: 'sess-up-1',
      tenantId: 'ten-1',
      amount: 1500,
      currency: 'BDT',
      customerName: 'Demo',
      customerEmail: 'admin@demo.io',
      productName: 'Business Plan',
      successUrl: 'http://localhost/cb',
      failUrl: 'http://localhost/cb',
      cancelUrl: 'http://localhost/cb',
      ipnUrl: 'http://localhost/ipn',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://sandbox.uddoktapay.com/api/checkout-v2',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'RT-UDDOKTAPAY-API-KEY': 'upay-sandbox-key',
        }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        checkoutUrl: 'https://sandbox.uddoktapay.com/payment/abc',
        mode: 'sandbox',
      }),
    );
  });

  it('rejects webhook with invalid RT-UDDOKTAPAY-API-KEY header', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'production',
      baseUrl: 'https://pay.monohr.io',
      apiKey: 'real-api-key',
    });

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-up-1',
      expectedAmount: 1500,
      expectedCurrency: 'BDT',
      payload: { invoice_id: 'INV-UP-1' },
      headers: { 'rt-uddoktapay-api-key': 'wrong-key' },
    });

    expect(result.verified).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('RT-UDDOKTAPAY-API-KEY');
  });

  it('verifies payment via /api/verify-payment and validates amount + metadata', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'production',
      baseUrl: 'https://pay.monohr.io',
      apiKey: 'real-api-key',
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'COMPLETED',
        invoice_id: 'INV-UP-1',
        transaction_id: 'UP_TX_888',
        amount: '1500.00',
        metadata: { checkout_session_id: 'sess-up-1' },
      }),
    });
    global.fetch = fetchMock as any;

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-up-1',
      expectedAmount: 1500,
      expectedCurrency: 'BDT',
      payload: { invoice_id: 'INV-UP-1' },
      headers: { 'rt-uddoktapay-api-key': 'real-api-key' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://pay.monohr.io/api/verify-payment',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'RT-UDDOKTAPAY-API-KEY': 'real-api-key' }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        verified: true,
        status: 'paid',
        gatewayTransactionId: 'UP_TX_888',
        paidAmount: 1500,
      }),
    );
  });
});
