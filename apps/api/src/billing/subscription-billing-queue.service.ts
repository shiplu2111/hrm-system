import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import {
  getRedisConnection,
  isRedisConfigured,
} from '../queue/redis.connection';
import { PrismaService } from '../database/prisma.service';
import { PlatformSettingsService } from '../platform/settings/platform-settings.service';
import { BillingInvoicingService } from './billing-invoicing.service';
import { DunningService } from './dunning.service';

export const SUBSCRIPTION_BILLING_QUEUE = 'subscription-billing';

export type SubscriptionBillingJobType =
  | 'process-cycle-billing'
  | 'process-dunning-retries'
  | 'process-advance-reminders'
  | 'process-grace-period-locks'
  | 'process-daily-billing'
  | 'bill-single-subscription';

export interface SubscriptionBillingJobPayload {
  jobType: SubscriptionBillingJobType;
  subscriptionId?: string;
  triggerSource?: string;
}

@Injectable()
export class SubscriptionBillingQueueService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SubscriptionBillingQueueService.name);
  private queue: Queue<SubscriptionBillingJobPayload> | null = null;
  private worker: Worker<SubscriptionBillingJobPayload> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly invoicingService: BillingInvoicingService,
    private readonly dunningService: DunningService,
    @Optional() private readonly platformSettings?: PlatformSettingsService,
  ) {}

  onModuleInit(): void {
    if (!isRedisConfigured()) {
      this.logger.debug(
        'REDIS_URL not configured — subscription billing queue running in synchronous fallback mode',
      );
      return;
    }

    try {
      const connection = getRedisConnection();
      this.queue = new Queue<SubscriptionBillingJobPayload>(
        SUBSCRIPTION_BILLING_QUEUE,
        {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 3000 },
            removeOnComplete: 100,
            removeOnFail: 200,
          },
        },
      );

      this.worker = new Worker<SubscriptionBillingJobPayload>(
        SUBSCRIPTION_BILLING_QUEUE,
        async (job) => this.processJob(job),
        {
          connection,
          concurrency: 2,
        },
      );

      this.worker.on('completed', (job) => {
        this.logger.log(
          `Subscription billing job ${job.id} (${job.data.jobType}) completed`,
        );
      });

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `Subscription billing job ${job?.id} (${job?.data.jobType}) failed: ${err.message}`,
        );
      });

      if (typeof (this.queue as any).upsertJobScheduler === 'function') {
        void (this.queue as any)
          .upsertJobScheduler(
            'daily-subscription-billing-cron',
            { pattern: '0 2 * * *' },
            {
              name: 'process-daily-billing',
              data: {
                jobType: 'process-daily-billing',
                triggerSource: 'daily-cron',
              },
            },
          )
          .catch((err: any) => {
            this.logger.warn(`Failed to register daily billing cron: ${err?.message}`);
          });
      }
    } catch (err: any) {
      this.logger.warn(
        `Could not initialize BullMQ subscription-billing queue: ${err.message}. Using fallback.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  /**
   * Queue a billing job or execute synchronously if queue is unavailable.
   */
  async dispatchJob(payload: SubscriptionBillingJobPayload) {
    if (this.queue) {
      const job = await this.queue.add(payload.jobType, payload);
      return { queued: true, jobId: job.id };
    }

    // Direct synchronous fallback
    this.logger.log(`Running billing job '${payload.jobType}' synchronously (queue offline)`);
    await this.executeJobLogic(payload);
    return { queued: false, executed: true };
  }

  private async processJob(job: Job<SubscriptionBillingJobPayload>): Promise<void> {
    this.logger.log(`Processing subscription billing job ${job.id}: ${job.data.jobType}`);
    await this.executeJobLogic(job.data);
  }

  private async executeJobLogic(payload: SubscriptionBillingJobPayload): Promise<void> {
    switch (payload.jobType) {
      case 'process-cycle-billing':
        await this.processCycleBilling();
        break;
      case 'process-advance-reminders':
        await this.processAdvanceReminders();
        break;
      case 'process-grace-period-locks':
        await this.processGracePeriodLocks();
        break;
      case 'process-daily-billing':
        await this.processAdvanceReminders();
        await this.processCycleBilling();
        await this.processDunningRetries();
        await this.processGracePeriodLocks();
        break;
      case 'process-dunning-retries':
        await this.processDunningRetries();
        break;
      case 'bill-single-subscription':
        if (payload.subscriptionId) {
          await this.billSingleSubscription(payload.subscriptionId);
        }
        break;
      default:
        this.logger.warn(`Unknown billing job type: ${payload.jobType}`);
    }
  }

  /**
   * Scans all subscriptions due for monthly/annual billing cycle:
   * (status in ['active', 'trialing'], dunningStep == 0, and nextBillingAt <= now)
   */
  async processCycleBilling(): Promise<{ processed: number; succeeded: number; failed: number }> {
    const now = new Date();
    const dueSubscriptions = await this.prisma.unscoped.subscription.findMany({
      where: {
        status: { in: ['active', 'trialing'] },
        dunningStep: 0,
        nextBillingAt: { lte: now },
      },
      include: {
        tenant: true,
        plan: true,
      },
    });

    this.logger.log(`Found ${dueSubscriptions.length} subscriptions due for billing cycle processing.`);

    let succeeded = 0;
    let failed = 0;

    for (const sub of dueSubscriptions) {
      try {
        if ((sub as any).autoPayEnabled === false) {
          const existingOpen = await this.prisma.unscoped.invoice?.findFirst({
            where: {
              subscriptionId: sub.id,
              status: 'open',
              billingReason: 'subscription_cycle',
            },
            orderBy: { createdAt: 'desc' },
          });
          const invoice =
            existingOpen ?? (await this.invoicingService.generateCycleInvoice(sub.id));
          await this.dunningService.handlePaymentFailure(
            invoice.id,
            'Auto-Pay is disabled. Manual payment required.',
          );
          failed++;
          continue;
        }

        const res = await this.billSingleSubscription(sub.id);
        if (res.success) succeeded++;
        else failed++;
      } catch (err: any) {
        failed++;
        this.logger.error(`Failed cycle billing for subscription ${sub.id}: ${err.message}`);
      }
    }

    return { processed: dueSubscriptions.length, succeeded, failed };
  }

  /**
   * Bills a single subscription for its cycle:
   * 1. Counts active employees on the billing date.
   * 2. Calculates invoice amounts based on plan pricing model.
   * 3. Creates invoice & invoice lines.
   * 4. Attempts payment provider charge.
   * 5. Advances cycle if successful, or initiates dunning if failed.
   */
  async billSingleSubscription(subscriptionId: string) {
    const subscription = await this.prisma.unscoped.subscription.findUnique({
      where: { id: subscriptionId },
      include: { tenant: true, plan: true },
    });

    if (!subscription) {
      throw new Error(`Subscription ${subscriptionId} not found`);
    }

    // 1. Generate Cycle Invoice
    const invoice = await this.invoicingService.generateCycleInvoice(subscription.id);

    // 2. Charge Payment Provider
    const chargeRes = await this.invoicingService.chargeInvoice(invoice.id);

    const now = new Date();
    const isMonthly = subscription.billingCycle === 'monthly';
    const nextCycleEnd = new Date(subscription.currentPeriodEnd);
    if (isMonthly) {
      nextCycleEnd.setMonth(nextCycleEnd.getMonth() + 1);
    } else {
      nextCycleEnd.setFullYear(nextCycleEnd.getFullYear() + 1);
    }

    if (chargeRes.success) {
      const targetPlanId = subscription.pendingPlanId || subscription.planId;

      // Advance subscription cycle & switch plan if scheduled downgrade
      await this.prisma.unscoped.$transaction([
        this.prisma.unscoped.subscription.update({
          where: { id: subscription.id },
          data: {
            planId: targetPlanId,
            pendingPlanId: null,
            status: 'active',
            currentPeriodStart: subscription.currentPeriodEnd,
            currentPeriodEnd: nextCycleEnd,
            nextBillingAt: nextCycleEnd,
            dunningStep: 0,
            lastDunningAt: null,
          },
        }),
        ...(subscription.pendingPlanId
          ? [
              this.prisma.unscoped.tenant.update({
                where: { id: subscription.tenantId },
                data: { planId: targetPlanId },
              }),
            ]
          : []),
      ]);

      await this.dunningService.handlePaymentSuccess(subscription.id);
      return { success: true, invoiceId: invoice.id };
    } else {
      // Initiate dunning sequence
      await this.dunningService.handlePaymentFailure(
        invoice.id,
        chargeRes.chargeResult?.errorMessage ?? 'Card charge failed',
      );
      return { success: false, invoiceId: invoice.id, error: chargeRes.chargeResult?.errorMessage };
    }
  }

  /**
   * Scans all subscriptions in dunning with pending retries due:
   * (dunningStep between 1 and 4, and nextBillingAt <= now)
   */
  async processDunningRetries(): Promise<{ retried: number; resolved: number; failed: number }> {
    const now = new Date();
    const dunningSubs = await this.prisma.unscoped.subscription.findMany({
      where: {
        dunningStep: { in: [1, 2, 3, 4] },
        nextBillingAt: { lte: now },
      },
      include: {
        tenant: true,
        invoices: {
          where: { status: 'open' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    this.logger.log(`Found ${dunningSubs.length} subscriptions ready for automated dunning retry.`);

    let resolved = 0;
    let failed = 0;

    for (const sub of dunningSubs) {
      const openInvoice = sub.invoices[0];
      if (!openInvoice) {
        this.logger.warn(`Subscription ${sub.id} in dunning step ${sub.dunningStep} has no open invoice.`);
        continue;
      }

      try {
        const chargeRes = await this.invoicingService.chargeInvoice(
          openInvoice.id,
          `dunning_${sub.dunningStep}`,
        );

        if (chargeRes.success) {
          resolved++;
          await this.dunningService.handlePaymentSuccess(sub.id);
        } else {
          failed++;
          await this.dunningService.handlePaymentFailure(
            openInvoice.id,
            chargeRes.chargeResult?.errorMessage ?? 'Retry charge declined',
          );
        }
      } catch (err: any) {
        failed++;
        this.logger.error(`Error retrying payment for subscription ${sub.id}: ${err.message}`);
      }
    }

    return { retried: dunningSubs.length, resolved, failed };
  }

  /**
   * 3 Days Before Due Date (`currentPeriodEnd - 3 days`):
   * For tenants without Auto-Pay or using manual regional checkout,
   * generate the upcoming renewal invoice and send an advance reminder email
   * + in-app notification with a direct 1-click Pay Now link (`/billing?payInvoice=<id>`).
   */
  async processAdvanceReminders(): Promise<{
    scanned: number;
    reminded: number;
  }> {
    const now = new Date();
    const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const dedupCutoff = new Date(now.getTime() - 20 * 60 * 60 * 1000);

    const upcomingSubs = await this.prisma.unscoped.subscription.findMany({
      where: {
        status: { in: ['active', 'trialing'] },
        currentPeriodEnd: { gt: now, lte: threeDaysFromNow },
        OR: [{ lastReminderSentAt: null }, { lastReminderSentAt: { lt: dedupCutoff } }],
      },
      include: {
        tenant: true,
        plan: true,
      },
    });

    let reminded = 0;

    for (const sub of upcomingSubs) {
      const hasAutomatedStripe = Boolean(
        (sub as any).autoPayEnabled &&
          (sub as any).paymentMethodTokenEncrypted &&
          ((sub as any).autoPayGateway ?? 'stripe') === 'stripe',
      );
      if (hasAutomatedStripe) {
        continue;
      }

      try {
        const existingOpen = await this.prisma.unscoped.invoice.findFirst({
          where: {
            subscriptionId: sub.id,
            status: 'open',
            billingReason: 'subscription_cycle',
          },
          orderBy: { createdAt: 'desc' },
        });
        const invoice =
          existingOpen ?? (await this.invoicingService.generateCycleInvoice(sub.id));

        const adminBase =
          process.env.ADMIN_URL ||
          process.env.PORTAL_URL ||
          (process.env.WEBSITE_URL && sub.tenant.subdomain
            ? `https://${sub.tenant.subdomain}.${new URL(process.env.WEBSITE_URL).host}`
            : 'http://localhost:5174');
        const payNowUrl = `${adminBase.replace(/\/+$/, '')}/billing?payInvoice=${encodeURIComponent(invoice.id)}`;

        const ownerUser = await this.prisma.unscoped.user.findFirst({
          where: { tenantId: sub.tenantId, isActive: true },
          select: { id: true, email: true },
          orderBy: { createdAt: 'asc' },
        });

        if (ownerUser?.email && this.platformSettings) {
          const dueStr = sub.currentPeriodEnd.toISOString().slice(0, 10);
          await this.platformSettings.sendTransactionalPlatformEmail({
            to: ownerUser.email,
            subject: `Upcoming Renewal Invoice (${invoice.invoiceNumber}) — Due ${dueStr}`,
            text: `Hello ${sub.tenant.name},\n\nYour ${sub.plan.name} subscription renews on ${dueStr}. Amount due: ${invoice.currency} ${Number(invoice.amountDue).toFixed(2)}.\n\nPay now in 1 click: ${payNowUrl}\n\nThank you,\nMonoHR Billing`,
          });
        }

        if (ownerUser?.id) {
          const company = await this.prisma.unscoped.company.findFirst({
            where: { tenantId: sub.tenantId },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
          });
          if (company?.id) {
            await this.prisma.unscoped.inAppNotification.create({
              data: {
                tenantId: sub.tenantId,
                companyId: company.id,
                userId: ownerUser.id,
                eventType: 'billing.renewal_reminder',
                title: `Renewal due in 3 days (${invoice.currency} ${Number(invoice.amountDue).toFixed(2)})`,
                body: `Invoice ${invoice.invoiceNumber} is ready. Pay now to keep your workspace uninterrupted.`,
                payload: {
                  invoiceId: invoice.id,
                  actionUrl: `/billing?payInvoice=${invoice.id}`,
                },
              },
            });
          }
        }

        await (this.prisma.unscoped as any).subscription.update({
          where: { id: sub.id },
          data: { lastReminderSentAt: now },
        });
        reminded++;
      } catch (err: any) {
        this.logger.error(
          `Failed advance billing reminder for subscription ${sub.id}: ${err?.message}`,
        );
      }
    }

    return { scanned: upcomingSubs.length, reminded };
  }

  /**
   * Grace Period Expiry & Auto-Lock:
   * After grace period (default 3 days past due) without a paid invoice,
   * transition Subscription.status -> 'past_due' so FeatureGateService locks paid modules
   * until payment is completed via /billing.
   */
  async processGracePeriodLocks(): Promise<{ scanned: number; locked: number }> {
    const graceDays = Math.max(
      1,
      Number(process.env.BILLING_GRACE_PERIOD_DAYS || 3),
    );
    const cutoff = new Date(Date.now() - graceDays * 24 * 60 * 60 * 1000);

    const overdueSubs = await this.prisma.unscoped.subscription.findMany({
      where: {
        status: { in: ['active', 'trialing'] },
        currentPeriodEnd: { lte: cutoff },
      },
      include: {
        tenant: true,
        invoices: {
          where: { status: { in: ['open', 'uncollectible'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    let locked = 0;

    for (const sub of overdueSubs) {
      const unpaidInvoice = sub.invoices?.[0];
      if (!unpaidInvoice || Number(unpaidInvoice.amountDue ?? 0) <= 0) {
        continue;
      }

      await this.prisma.unscoped.subscription.update({
        where: { id: sub.id },
        data: { status: 'past_due' },
      });
      locked++;

      if (this.platformSettings) {
        try {
          const ownerUser = await this.prisma.unscoped.user.findFirst({
            where: { tenantId: sub.tenantId, isActive: true },
            select: { email: true },
            orderBy: { createdAt: 'asc' },
          });
          if (ownerUser?.email) {
            const adminBase =
              process.env.ADMIN_URL ||
              process.env.PORTAL_URL ||
              'http://localhost:5174';
            const payNowUrl = `${adminBase.replace(/\/+$/, '')}/billing?payInvoice=${encodeURIComponent(unpaidInvoice.id)}`;
            await this.platformSettings.sendTransactionalPlatformEmail({
              to: ownerUser.email,
              subject: `Paid Features Locked — Invoice ${unpaidInvoice.invoiceNumber} Overdue`,
              text: `Hello ${sub.tenant.name},\n\nYour ${graceDays}-day grace period has expired with unpaid invoice ${unpaidInvoice.invoiceNumber} (${unpaidInvoice.currency} ${Number(unpaidInvoice.amountDue).toFixed(2)}). Paid modules are now locked until payment is completed.\n\nPay now to restore full access: ${payNowUrl}`,
            });
          }
        } catch (err: any) {
          this.logger.warn(
            `Failed sending grace lock email for subscription ${sub.id}: ${err?.message}`,
          );
        }
      }
    }

    return { scanned: overdueSubs.length, locked };
  }
}
