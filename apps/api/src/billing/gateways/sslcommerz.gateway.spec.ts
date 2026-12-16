import { BadRequestException } from '@nestjs/common';
import { SslCommerzGateway } from './sslcommerz.gateway';

describe('SslCommerzGateway', () => {
  const mockPlatformSettings = {
    getDecryptedPaymentGatewayConfig: jest.fn(),
  };

  let gateway: SslCommerzGateway;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new SslCommerzGateway(mockPlatformSettings as any);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('throws when gateway is inactive', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: false,
      mode: 'sandbox',
      storeId: 'store1',
      storePassword: 'pass1',
    });

    await expect(
      gateway.initiateCheckout({
        checkoutSessionId: 'sess-1',
        tenantId: 'ten-1',
        amount: 2500,
        currency: 'BDT',
        customerName: 'Demo',
        customerEmail: 'admin@demo.io',
        productName: 'Business Plan',
        successUrl: 'http://localhost/ok',
        failUrl: 'http://localhost/fail',
        cancelUrl: 'http://localhost/cancel',
        ipnUrl: 'http://localhost/ipn',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('initiates checkout against sandbox URL and returns GatewayPageURL', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      storeId: 'store1',
      storePassword: 'pass1',
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'SUCCESS',
        GatewayPageURL: 'https://sandbox.sslcommerz.com/EasyCheckOut/abc123',
        sessionkey: 'SESSION_KEY_1',
      }),
    });
    global.fetch = fetchMock as any;

    const result = await gateway.initiateCheckout({
      checkoutSessionId: 'sess-1',
      tenantId: 'ten-1',
      amount: 2500,
      currency: 'BDT',
      customerName: 'Demo',
      customerEmail: 'admin@demo.io',
      productName: 'Business Plan',
      successUrl: 'http://localhost/ok',
      failUrl: 'http://localhost/fail',
      cancelUrl: 'http://localhost/cancel',
      ipnUrl: 'http://localhost/ipn',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://sandbox.sslcommerz.com/gwprocess/v4/api.php',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        checkoutUrl: 'https://sandbox.sslcommerz.com/EasyCheckOut/abc123',
        mode: 'sandbox',
        gatewaySessionKey: 'SESSION_KEY_1',
        gatewayTransactionId: 'sess-1',
      }),
    );
  });

  it('verifies callback via validationserverAPI.php and checks amount & currency', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'production',
      storeId: 'live_store',
      storePassword: 'live_password',
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'VALID',
        tran_id: 'sess-1',
        amount: '2500.00',
        currency_type: 'BDT',
        bank_tran_id: 'BANK_TX_99',
      }),
    });
    global.fetch = fetchMock as any;

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-1',
      expectedAmount: 2500,
      expectedCurrency: 'BDT',
      payload: { val_id: 'VAL_123', status: 'VALID' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('https://securepay.sslcommerz.com/validator/api/validationserverAPI.php?'),
    );
    expect(result).toEqual(
      expect.objectContaining({
        verified: true,
        status: 'paid',
        gatewayTransactionId: 'BANK_TX_99',
        paidAmount: 2500,
        paidCurrency: 'BDT',
      }),
    );
  });

  it('rejects callback if validated amount mismatches expectedAmount', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      storeId: 'store1',
      storePassword: 'pass1',
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'VALID',
        tran_id: 'sess-1',
        amount: '100.00',
        currency_type: 'BDT',
        bank_tran_id: 'BANK_TX_99',
      }),
    }) as any;

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-1',
      expectedAmount: 2500,
      expectedCurrency: 'BDT',
      payload: { val_id: 'VAL_123', status: 'VALID' },
    });

    expect(result.verified).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('does not match');
  });
});
