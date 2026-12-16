import { createHmac } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { EpsGateway } from './eps.gateway';

describe('EpsGateway', () => {
  const mockPlatformSettings = {
    getDecryptedPaymentGatewayConfig: jest.fn(),
  };

  let gateway: EpsGateway;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    gateway = new EpsGateway(mockPlatformSettings as any);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('throws when EPS is inactive', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: false,
      mode: 'sandbox',
      merchantId: 'M1',
      storeId: 'S1',
      username: 'user@eps',
      password: 'pw',
      hashKey: 'hk',
    });

    await expect(
      gateway.initiateCheckout({
        checkoutSessionId: 'sess-eps-1',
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

  it('fetches JWT with x-hash and initializes EPS checkout', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'sandbox',
      merchantId: 'M1',
      storeId: 'S1',
      username: 'user@eps',
      password: 'pw',
      hashKey: 'secret-hash-key',
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: 'eps-jwt-token' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          TransactionId: 'EPS_TX_1',
          RedirectURL: 'https://sandboxpg.eps.com.bd/pay/123',
        }),
      });
    global.fetch = fetchMock as any;

    const result = await gateway.initiateCheckout({
      checkoutSessionId: 'sess-eps-1',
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

    const expectedUserHash = createHmac('sha512', 'secret-hash-key')
      .update('user@eps')
      .digest('base64');
    const expectedTxHash = createHmac('sha512', 'secret-hash-key')
      .update('sess-eps-1')
      .digest('base64');

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://sandboxpgapi.eps.com.bd/v1/Auth/GetToken',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-hash': expectedUserHash }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://sandboxpgapi.eps.com.bd/v1/EPSEngine/InitializeEPS',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer eps-jwt-token',
          'x-hash': expectedTxHash,
        }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        checkoutUrl: 'https://sandboxpg.eps.com.bd/pay/123',
        mode: 'sandbox',
        gatewayTransactionId: 'EPS_TX_1',
      }),
    );
  });

  it('verifies transaction status server-side in production mode', async () => {
    mockPlatformSettings.getDecryptedPaymentGatewayConfig.mockResolvedValue({
      isActive: true,
      mode: 'production',
      merchantId: 'M1',
      storeId: 'S1',
      username: 'user@eps',
      password: 'pw',
      hashKey: 'secret-hash-key',
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: 'eps-live-jwt' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          Status: 'Success',
          MerchantTransactionId: 'sess-eps-1',
          EPSTransactionId: 'EPS_LIVE_999',
          TotalAmount: 2500,
        }),
      });
    global.fetch = fetchMock as any;

    const result = await gateway.verifyCallback({
      checkoutSessionId: 'sess-eps-1',
      expectedAmount: 2500,
      expectedCurrency: 'BDT',
      payload: { Status: 'Success', MerchantTransactionId: 'sess-eps-1' },
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://pgapi.eps.com.bd/v1/EPSEngine/CheckMerchantTransactionStatus?merchantTransactionId=sess-eps-1',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer eps-live-jwt' }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        verified: true,
        status: 'paid',
        gatewayTransactionId: 'EPS_LIVE_999',
        paidAmount: 2500,
      }),
    );
  });
});
