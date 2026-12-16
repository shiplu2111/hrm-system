import { BadRequestException } from '@nestjs/common';
import { BillingCheckoutService } from './billing-checkout.service';

describe('BillingCheckoutService', () => {
  const mockPrisma: any = {
    unscoped: {
      billingCheckoutSession: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      invoice: {
        findFirst: jest.fn(),
      },
      company: {
        findFirst: jest.fn(),
      },
    },
  };

  const mockPlatformSettings = {
    getAvailableGatewaysForCurrency: jest.fn(),
  };

  const mockPlanChangeService = {
    completeVerifiedUpgrade: jest.fn(),
  };

  const mockSslCommerzGateway = {
    gatewayId: 'sslcommerz' as const,
    initiateCheckout: jest.fn(),
    verifyCallback: jest.fn(),
  };

  const mockPayStationGateway = {
    gatewayId: 'paystation' as const,
    initiateCheckout: jest.fn(),
    verifyCallback: jest.fn(),
  };

  const mockEpsGateway = {
    gatewayId: 'eps' as const,
    initiateCheckout: jest.fn(),
    verifyCallback: jest.fn(),
  };

  const mockUddoktaPayGateway = {
    gatewayId: 'uddoktapay' as const,
    initiateCheckout: jest.fn(),
    verifyCallback: jest.fn(),
  };

  const mockStripeGateway = {
    gatewayId: 'stripe' as const,
    initiateCheckout: jest.fn(),
    verifyCallback: jest.fn(),
  };

  let service: BillingCheckoutService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BillingCheckoutService(
      mockPrisma,
      mockPlatformSettings as any,
      mockPlanChangeService as any,
      mockSslCommerzGateway as any,
      mockPayStationGateway as any,
      mockEpsGateway as any,
      mockUddoktaPayGateway as any,
      mockStripeGateway as any,
    );
  });

  it('initiates SSLCommerz checkout when active and currency matches', async () => {
    mockPrisma.unscoped.billingCheckoutSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      tenantId: 'ten-1',
      amount: 5000,
      currency: 'BDT',
      status: 'pending',
      tenant: { name: 'Demo Corp', subdomain: 'demo' },
      targetPlan: { name: 'Business' },
    });
    mockPlatformSettings.getAvailableGatewaysForCurrency.mockResolvedValue([
      { id: 'sslcommerz', name: 'SSLCommerz', mode: 'sandbox' },
    ]);
    mockPrisma.unscoped.company.findFirst.mockResolvedValue({
      legalName: 'Demo Corp Ltd',
      displayName: 'Demo Corp',
    });
    mockSslCommerzGateway.initiateCheckout.mockResolvedValue({
      checkoutUrl: 'https://sandbox.sslcommerz.com/pay/123',
      mode: 'sandbox',
      gatewaySessionKey: 'sk-123',
      gatewayTransactionId: 'sess-1',
    });
    mockPrisma.unscoped.billingCheckoutSession.update.mockResolvedValue({});

    const res = await service.initiateCheckout('ten-1', {
      checkoutSessionId: 'sess-1',
      gateway: 'sslcommerz',
      customerEmail: 'owner@demo.io',
    });

    expect(res).toEqual({
      checkoutSessionId: 'sess-1',
      gateway: 'sslcommerz',
      mode: 'sandbox',
      checkoutUrl: 'https://sandbox.sslcommerz.com/pay/123',
    });
    expect(mockPrisma.unscoped.billingCheckoutSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sess-1' },
        data: expect.objectContaining({
          gateway: 'sslcommerz',
          mode: 'sandbox',
          gatewaySessionKey: 'sk-123',
        }),
      }),
    );
  });

  it('throws if selected gateway is inactive for the session currency', async () => {
    mockPrisma.unscoped.billingCheckoutSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      tenantId: 'ten-1',
      amount: 5000,
      currency: 'USD',
      status: 'pending',
      tenant: { name: 'Demo Corp', subdomain: 'demo' },
      targetPlan: { name: 'Business' },
    });
    mockPlatformSettings.getAvailableGatewaysForCurrency.mockResolvedValue([]);

    await expect(
      service.initiateCheckout('ten-1', {
        checkoutSessionId: 'sess-1',
        gateway: 'sslcommerz',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('completes verified upgrade on valid callback and stays idempotent if already paid', async () => {
    mockPrisma.unscoped.billingCheckoutSession.findUnique.mockResolvedValueOnce({
      id: 'sess-1',
      tenantId: 'ten-1',
      amount: 5000,
      currency: 'BDT',
      status: 'pending',
      tenant: { subdomain: 'demo' },
    });
    mockSslCommerzGateway.verifyCallback.mockResolvedValue({
      verified: true,
      status: 'paid',
      gatewayTransactionId: 'BANK_TX_1',
      paidAmount: 5000,
      paidCurrency: 'BDT',
      rawPayload: { val_id: 'V1' },
    });

    const first = await service.handleGatewayCallback('sslcommerz', 'sess-1', {
      val_id: 'V1',
    });

    expect(first.verified).toBe(true);
    expect(first.status).toBe('paid');
    expect(mockPlanChangeService.completeVerifiedUpgrade).toHaveBeenCalledWith(
      expect.objectContaining({
        checkoutSessionId: 'sess-1',
        gateway: 'sslcommerz',
        gatewayTransactionId: 'BANK_TX_1',
      }),
    );

    // Idempotent second call
    mockPrisma.unscoped.billingCheckoutSession.findUnique.mockResolvedValueOnce({
      id: 'sess-1',
      tenantId: 'ten-1',
      amount: 5000,
      currency: 'BDT',
      status: 'paid',
      tenant: { subdomain: 'demo' },
    });

    const second = await service.handleGatewayCallback('sslcommerz', 'sess-1', {
      val_id: 'V1',
    });
    expect(second.alreadyProcessed).toBe(true);
    expect(mockPlanChangeService.completeVerifiedUpgrade).toHaveBeenCalledTimes(1);
  });

  it('does NOT activate plan upgrade when gateway callback fails or is cancelled', async () => {
    mockPrisma.unscoped.billingCheckoutSession.findUnique.mockResolvedValue({
      id: 'sess-unpaid-1',
      tenantId: 'ten-1',
      amount: 5000,
      currency: 'BDT',
      status: 'pending',
      tenant: { subdomain: 'demo' },
    });
    mockSslCommerzGateway.verifyCallback.mockResolvedValue({
      verified: false,
      status: 'cancelled',
      reason: 'Payment cancelled by user at SSLCommerz.',
      rawPayload: { status: 'CANCELLED' },
    });
    mockPrisma.unscoped.billingCheckoutSession.update.mockResolvedValue({});

    const res = await service.handleGatewayCallback('sslcommerz', 'sess-unpaid-1', {
      status: 'CANCELLED',
    });

    expect(res.verified).toBe(false);
    expect(res.status).toBe('cancelled');
    expect(mockPlanChangeService.completeVerifiedUpgrade).not.toHaveBeenCalled();
    expect(mockPrisma.unscoped.billingCheckoutSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sess-unpaid-1' },
        data: expect.objectContaining({ status: 'failed' }),
      }),
    );
  });
});
