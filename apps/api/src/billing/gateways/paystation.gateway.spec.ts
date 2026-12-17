import { BadRequestException } from '@nestjs/common';
import { PayStationGateway } from './paystation.gateway';

describe('PayStationGateway', () => {
  const mockPlatformSettings = {
    getDecryptedPaymentGatewayConfig: jest.fn(),
  };

  let gateway: PayStationGateway;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new PayStationGateway(mockPlatformSettings as any);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('throws when PayStation is inactive', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: false,
      mode: 'sandbox',
      merchantId: '204-123',
      password: 'secret',
    });

    await expect(
      gateway.initiateCheckout({
        checkoutSessionId: 'sess-ps-1',
        tenantId: 'ten-1',
        amount: 2500,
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

  it('initiates checkout and returns payment_url', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      merchantId: '204-123',
      password: 'secret',
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status_code: '200',
        status: 'success',
        message: 'Payment Link Created Successfully.',
        payment_url: 'https://api.paystation.com.bd/checkout/xyz',
        invoice_number: 'sess-ps-1',
      }),
    });
    global.fetch = fetchMock as any;

    const result = await gateway.initiateCheckout({
      checkoutSessionId: 'sess-ps-1',
      tenantId: 'ten-1',
      amount: 2500,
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
      'https://sandbox.paystation.com.bd/initiate-payment',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        checkoutUrl: 'https://api.paystation.com.bd/checkout/xyz',
        mode: 'sandbox',
        gatewayTransactionId: 'sess-ps-1',
      }),
    );
  });

  it('verifies transaction-status server-side with merchantId header', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'production',
      merchantId: '204-LIVE',
      password: 'secret',
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status_code: '200',
        status: 'success',
        message: 'Transaction found',
        data: {
          invoice_number: 'sess-ps-1',
          trx_status: 'success',
          trx_id: 'PS_TRX_777',
          payment_amount: 2500,
        },
      }),
    });
    global.fetch = fetchMock as any;

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-ps-1',
      expectedAmount: 2500,
      expectedCurrency: 'BDT',
      payload: { status: 'Successful', invoice_number: 'sess-ps-1', trx_id: 'PS_TRX_777' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.paystation.com.bd/transaction-status',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ merchantId: '204-LIVE' }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        verified: true,
        status: 'paid',
        gatewayTransactionId: 'PS_TRX_777',
        paidAmount: 2500,
        paidCurrency: 'BDT',
      }),
    );
  });

  it('rejects callback if payment_amount mismatches expectedAmount', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      merchantId: '204-123',
      password: 'secret',
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status_code: '200',
        status: 'success',
        data: {
          invoice_number: 'sess-ps-1',
          trx_status: 'success',
          trx_id: 'PS_TRX_777',
          payment_amount: 10,
        },
      }),
    }) as any;

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-ps-1',
      expectedAmount: 2500,
      expectedCurrency: 'BDT',
      payload: { status: 'Successful', invoice_number: 'sess-ps-1' },
    });

    expect(result.verified).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('does not match');
  });
});
