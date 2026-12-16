import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Optional,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaymentGatewayId } from '@hrm/shared-types';
import type { Request, Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { SkipTenantScope } from '../common/decorators/skip-tenant-scope.decorator';
import { PrismaService } from '../database/prisma.service';
import { BillingCheckoutService } from './billing-checkout.service';
import { DunningService } from './dunning.service';
import { StripeGateway } from './gateways/stripe.gateway';
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from './payment-provider/payment-provider.interface';

@ApiTags('billing-webhooks')
@Public()
@SkipTenantScope()
@Controller('billing/webhooks')
export class BillingWebhookController {
  private readonly logger = new Logger(BillingWebhookController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dunningService: DunningService,
    @Inject(PAYMENT_PROVIDER)
    private readonly paymentProvider: PaymentProvider,
    @Optional() private readonly billingCheckout?: BillingCheckoutService,
    @Optional() private readonly stripeGateway?: StripeGateway,
  ) {}

  @Post('stripe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Stripe webhook receiver with signature verification and idempotent handling',
  })
  async handleStripeWebhook(
    @Req() req: Request,
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!signature) {
      throw new BadRequestException({
        code: 'MISSING_SIGNATURE',
        message: 'Missing required stripe-signature header',
      });
    }

    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_secret';

    // Extract raw body
    const rawBody = (req as any).rawBody || JSON.stringify(req.body);

    // Verify signature & parse event (prefer PlatformSettings Stripe webhookSecret if configured)
    const platformVerifiedEvent = this.stripeGateway
      ? await this.stripeGateway.verifyWebhookSignature(rawBody, signature)
      : null;

    const event = platformVerifiedEvent
      ? {
          id: platformVerifiedEvent.id,
          type: platformVerifiedEvent.type,
          data: platformVerifiedEvent.data as any,
        }
      : this.paymentProvider.constructWebhookEvent(rawBody, signature, webhookSecret);

    this.logger.log(`Received Stripe webhook event: ${event.id} (${event.type})`);

    // IDEMPOTENCY CHECK:
    // Check if event has already been recorded and processed
    const existingEvent = await this.prisma.unscoped.paymentEvent.findUnique({
      where: { eventId: event.id },
    });

    if (existingEvent && existingEvent.processed) {
      this.logger.log(`Event ${event.id} has already been processed idempotently. Skipping.`);
      return { received: true, idempotent: true };
    }

    // Record incoming event
    const recordedEvent = existingEvent
      ? existingEvent
      : await this.prisma.unscoped.paymentEvent.create({
          data: {
            provider: 'stripe',
            eventId: event.id,
            eventType: event.type,
            payload: event.data as any,
            processed: false,
          },
        });

    try {
      await this.processWebhookEvent(event);

      // Mark event as processed
      await this.prisma.unscoped.paymentEvent.update({
        where: { id: recordedEvent.id },
        data: {
          processed: true,
          processedAt: new Date(),
        },
      });

      return { received: true, status: 'processed' };
    } catch (err: any) {
      this.logger.error(`Error processing webhook event ${event.id}: ${err.message}`, err.stack);
      // Return 200 to gateway so it doesn't storm retries if application error is non-retryable
      return { received: true, status: 'error', error: err.message };
    }
  }

  private async processWebhookEvent(event: { id: string; type: string; data: any }): Promise<void> {
    const object = event.data?.object;
    if (!object) return;

    switch (event.type) {
      case 'checkout.session.completed': {
        const metadata = object.metadata ?? {};
        const checkoutSessionId =
          metadata.checkoutSessionId || object.client_reference_id;
        if (
          checkoutSessionId &&
          object.payment_status === 'paid' &&
          this.billingCheckout
        ) {
          const txId =
            typeof object.payment_intent === 'string'
              ? object.payment_intent
              : object.id;
          await this.billingCheckout.handleStripeCheckoutWebhookCompleted(
            checkoutSessionId,
            txId,
            object,
          );
        }
        break;
      }

      case 'invoice.paid':
      case 'invoice.payment_succeeded':
      case 'payment_intent.succeeded': {
        const metadata = object.metadata ?? {};
        const tenantId = metadata.tenantId;
        const customerId = object.customer;

        // Find invoice or subscription
        const subscription = await this.prisma.unscoped.subscription.findFirst({
          where: {
            OR: [
              ...(customerId ? [{ customerId }] : []),
              ...(tenantId ? [{ tenantId }] : []),
            ],
          },
        });

        if (subscription) {
          await this.dunningService.handlePaymentSuccess(subscription.id);
        }
        break;
      }

      case 'invoice.payment_failed':
      case 'payment_intent.payment_failed': {
        const metadata = object.metadata ?? {};
        const tenantId = metadata.tenantId;
        const customerId = object.customer;

        const subscription = await this.prisma.unscoped.subscription.findFirst({
          where: {
            OR: [
              ...(customerId ? [{ customerId }] : []),
              ...(tenantId ? [{ tenantId }] : []),
            ],
          },
          include: {
            invoices: {
              where: { status: 'open' },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        });

        if (subscription && subscription.invoices[0]) {
          await this.dunningService.handlePaymentFailure(
            subscription.invoices[0].id,
            object.last_payment_error?.message ?? 'Payment intent failed via webhook notification',
          );
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const customerId = object.customer;
        if (customerId) {
          await this.prisma.unscoped.subscription.updateMany({
            where: { customerId },
            data: {
              status: 'cancelled',
              canceledAt: new Date(),
            },
          });
        }
        break;
      }

      default:
        this.logger.debug(`Unhandled event type: ${event.type}`);
    }
  }

  @Post(':gateway/ipn')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Server-to-server IPN webhook receiver for regional payment gateways' })
  async handleGatewayIpn(
    @Param('gateway') gateway: PaymentGatewayId,
    @Req() req: Request,
    @Query('sessionId') sessionId?: string,
    @Body() body?: Record<string, unknown>,
  ) {
    if (!this.billingCheckout) {
      throw new BadRequestException('Billing checkout service is unavailable');
    }
    const result = await this.billingCheckout.handleGatewayCallback(
      gateway,
      sessionId,
      body ?? {},
      req.headers as Record<string, string | string[] | undefined>,
    );
    return { received: true, ...result };
  }

  @Post(':gateway/callback')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Browser POST callback from hosted payment gateway' })
  async handleGatewayPostCallback(
    @Param('gateway') gateway: PaymentGatewayId,
    @Query('sessionId') sessionId: string | undefined,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ) {
    if (!this.billingCheckout) {
      throw new BadRequestException('Billing checkout service is unavailable');
    }
    const result = await this.billingCheckout.handleGatewayCallback(
      gateway,
      sessionId,
      body ?? {},
    );
    return res.redirect(302, result.redirectUrl);
  }

  @Get(':gateway/callback')
  @ApiOperation({ summary: 'Browser GET callback from hosted payment gateway' })
  async handleGatewayGetCallback(
    @Param('gateway') gateway: PaymentGatewayId,
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ) {
    if (!this.billingCheckout) {
      throw new BadRequestException('Billing checkout service is unavailable');
    }
    const sessionId = typeof query.sessionId === 'string' ? query.sessionId : undefined;
    const result = await this.billingCheckout.handleGatewayCallback(
      gateway,
      sessionId,
      query ?? {},
    );
    return res.redirect(302, result.redirectUrl);
  }
}
