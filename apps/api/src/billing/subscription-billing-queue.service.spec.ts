import { Test, TestingModule } from '@nestjs/testing';
import { SubscriptionBillingQueueService } from './subscription-billing-queue.service';
import { PrismaService } from '../database/prisma.service';
import { BillingInvoicingService } from './billing-invoicing.service';
import { DunningService } from './dunning.service';

describe('SubscriptionBillingQueueService', () => {
  let service: SubscriptionBillingQueueService;
  let mockPrisma: any;
  let mockInvoicingService: any;
  let mockDunningService: any;

  beforeEach(async () => {
    mockInvoicingService = {
      generateCycleInvoice: jest.fn().mockResolvedValue({ id: 'inv-1', total: 49.0 }),
      chargeInvoice: jest.fn().mockResolvedValue({ success: true, chargeResult: { status: 'succeeded' } }),
    };

    mockDunningService = {
      handlePaymentSuccess: jest.fn().mockResolvedValue(undefined),
      handlePaymentFailure: jest.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      unscoped: {
        subscription: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'sub-1',
              tenantId: 'tenant-1',
              status: 'active',
              billingCycle: 'monthly',
              currentPeriodStart: new Date('2026-10-01'),
              currentPeriodEnd: new Date('2026-11-01'),
              nextBillingAt: new Date('2026-11-01'),
              tenant: { name: 'Acme Corp' },
            },
          ]),
          findUnique: jest.fn().mockResolvedValue({
            id: 'sub-1',
            tenantId: 'tenant-1',
            status: 'active',
            billingCycle: 'monthly',
            currentPeriodStart: new Date('2026-10-01'),
            currentPeriodEnd: new Date('2026-11-01'),
            nextBillingAt: new Date('2026-11-01'),
            tenant: { name: 'Acme Corp' },
          }),
          update: jest.fn().mockResolvedValue({ id: 'sub-1' }),
        },
        tenant: {
          update: jest.fn().mockResolvedValue({ id: 'tenant-1' }),
        },
        $transaction: jest.fn().mockImplementation((arr) => Promise.all(arr)),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionBillingQueueService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: BillingInvoicingService, useValue: mockInvoicingService },
        { provide: DunningService, useValue: mockDunningService },
      ],
    }).compile();

    service = module.get<SubscriptionBillingQueueService>(SubscriptionBillingQueueService);
  });

  describe('billSingleSubscription', () => {
    it('generates invoice, charges provider, and advances subscription cycle on success', async () => {
      const res = await service.billSingleSubscription('sub-1');

      expect(res.success).toBe(true);
      expect(mockInvoicingService.generateCycleInvoice).toHaveBeenCalledWith('sub-1');
      expect(mockInvoicingService.chargeInvoice).toHaveBeenCalledWith('inv-1');
      expect(mockPrisma.unscoped.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sub-1' },
          data: expect.objectContaining({
            status: 'active',
            dunningStep: 0,
          }),
        }),
      );
      expect(mockDunningService.handlePaymentSuccess).toHaveBeenCalledWith('sub-1');
    });

    it('initiates dunning sequence if charge fails', async () => {
      mockInvoicingService.chargeInvoice.mockResolvedValue({
        success: false,
        chargeResult: { status: 'failed', errorMessage: 'Card expired' },
      });

      const res = await service.billSingleSubscription('sub-1');

      expect(res.success).toBe(false);
      expect(mockDunningService.handlePaymentFailure).toHaveBeenCalledWith('inv-1', 'Card expired');
    });
  });

  describe('processCycleBilling', () => {
    it('processes all subscriptions due for monthly billing', async () => {
      const result = await service.processCycleBilling();

      expect(result.processed).toBe(1);
      expect(result.succeeded).toBe(1);
      expect(result.failed).toBe(0);
    });
  });

  describe('processAdvanceReminders', () => {
    it('sends 3-day advance email and in-app notification when Auto-Pay is off', async () => {
      const twoDaysLater = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      const mockPlatformSettings = {
        sendTransactionalPlatformEmail: jest.fn().mockResolvedValue({ sent: true }),
      };
      const localPrisma: any = {
        unscoped: {
          subscription: {
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'sub-rem-1',
                tenantId: 'ten-1',
                autoPayEnabled: false,
                currentPeriodEnd: twoDaysLater,
                tenant: { name: 'Demo Corp', subdomain: 'demo' },
                plan: { name: 'Business' },
              },
            ]),
            update: jest.fn().mockResolvedValue({}),
          },
          invoice: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'inv-rem-1',
              invoiceNumber: 'INV-2026-001',
              currency: 'BDT',
              amountDue: 5000,
            }),
          },
          user: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'user-1',
              email: 'owner@demo.io',
            }),
          },
          company: {
            findFirst: jest.fn().mockResolvedValue({ id: 'comp-1' }),
          },
          inAppNotification: {
            create: jest.fn().mockResolvedValue({}),
          },
        },
      };

      const svc = new SubscriptionBillingQueueService(
        localPrisma,
        mockInvoicingService as any,
        mockDunningService as any,
        mockPlatformSettings as any,
      );

      const res = await svc.processAdvanceReminders();

      expect(res).toEqual({ scanned: 1, reminded: 1 });
      expect(mockPlatformSettings.sendTransactionalPlatformEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'owner@demo.io',
          text: expect.stringContaining('/billing?payInvoice=inv-rem-1'),
        }),
      );
      expect(localPrisma.unscoped.inAppNotification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'ten-1',
            companyId: 'comp-1',
            userId: 'user-1',
            eventType: 'billing.renewal_reminder',
          }),
        }),
      );
    });
  });

  describe('processGracePeriodLocks', () => {
    it('locks overdue subscriptions with open unpaid invoices to past_due after grace period', async () => {
      const localPrisma: any = {
        unscoped: {
          subscription: {
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'sub-overdue-1',
                tenantId: 'ten-1',
                status: 'active',
                tenant: { name: 'Overdue Corp' },
                invoices: [
                  {
                    id: 'inv-od-1',
                    invoiceNumber: 'INV-OD-1',
                    currency: 'USD',
                    amountDue: 49,
                  },
                ],
              },
              {
                id: 'sub-paid-1',
                tenantId: 'ten-2',
                status: 'active',
                tenant: { name: 'Paid Corp' },
                invoices: [],
              },
            ]),
            update: jest.fn().mockResolvedValue({}),
          },
          user: {
            findFirst: jest.fn().mockResolvedValue({ email: 'owner@overdue.io' }),
          },
        },
      };
      const mockPlatformSettings = {
        sendTransactionalPlatformEmail: jest.fn().mockResolvedValue({ sent: true }),
      };

      const svc = new SubscriptionBillingQueueService(
        localPrisma,
        mockInvoicingService as any,
        mockDunningService as any,
        mockPlatformSettings as any,
      );

      const res = await svc.processGracePeriodLocks();

      expect(res).toEqual({ scanned: 2, locked: 1 });
      expect(localPrisma.unscoped.subscription.update).toHaveBeenCalledTimes(1);
      expect(localPrisma.unscoped.subscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-overdue-1' },
        data: { status: 'past_due' },
      });
      expect(mockPlatformSettings.sendTransactionalPlatformEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'owner@overdue.io',
          text: expect.stringContaining('/billing?payInvoice=inv-od-1'),
        }),
      );
    });
  });

  describe('processTrialExpiryReminders', () => {
    it('sends 15-day / 7-day / 1-day pre-expiry reminders with idempotent tracking', async () => {
      const now = new Date('2026-12-31T02:00:00Z');
      const in12Days = new Date(now.getTime() + 12 * 24 * 60 * 60 * 1000);
      const in6Days = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
      const mockPlatformSettings = {
        sendTransactionalPlatformEmail: jest.fn().mockResolvedValue({ sent: true }),
      };

      const localPrisma: any = {
        unscoped: {
          tenant: {
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'ten-15d',
                name: 'Pilot Alpha',
                subdomain: 'alpha',
                trialEndsAt: in12Days,
                trialReminderSentAt: null,
                trialReminderMilestone: null,
              },
              {
                id: 'ten-already-7d',
                name: 'Pilot Beta',
                subdomain: 'beta',
                trialEndsAt: in6Days,
                trialReminderSentAt: new Date('2026-12-30T02:00:00Z'),
                trialReminderMilestone: 7,
              },
            ]),
            update: jest.fn().mockResolvedValue({}),
          },
          user: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'user-owner-1',
              email: 'owner@alpha.io',
            }),
          },
          company: {
            findFirst: jest.fn().mockResolvedValue({ id: 'comp-alpha' }),
          },
          inAppNotification: {
            create: jest.fn().mockResolvedValue({}),
          },
        },
      };

      const svc = new SubscriptionBillingQueueService(
        localPrisma,
        mockInvoicingService as any,
        mockDunningService as any,
        mockPlatformSettings as any,
      );

      const res = await svc.processTrialExpiryReminders(now);

      expect(res).toEqual({ scanned: 2, reminded: 1 });
      expect(mockPlatformSettings.sendTransactionalPlatformEmail).toHaveBeenCalledTimes(1);
      expect(mockPlatformSettings.sendTransactionalPlatformEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'owner@alpha.io',
          subject: expect.stringContaining('12 days'),
          text: expect.stringContaining('Starter, Business, or Enterprise'),
        }),
      );
      expect(localPrisma.unscoped.tenant.update).toHaveBeenCalledWith({
        where: { id: 'ten-15d' },
        data: {
          trialReminderSentAt: now,
          trialReminderMilestone: 15,
        },
      });
      expect(localPrisma.unscoped.inAppNotification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'ten-15d',
            eventType: 'billing.trial_ending_soon',
          }),
        }),
      );
    });
  });
});
