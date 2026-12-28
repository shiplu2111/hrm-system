import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PaymentGatewayId, PaymentGatewayMode } from '@hrm/shared-types';
import { PrismaService } from '../database/prisma.service';
import { PlatformSettingsService } from '../platform/settings/platform-settings.service';
import { PlanChangeService } from './plan-change.service';
import type { BillingGatewayAdapter } from './gateways/payment-gateway.interface';
import { EpsGateway } from './gateways/eps.gateway';
import { PayStationGateway } from './gateways/paystation.gateway';
import { SslCommerzGateway } from './gateways/sslcommerz.gateway';
import { StripeGateway } from './gateways/stripe.gateway';
import { UddoktaPayGateway } from './gateways/uddoktapay.gateway';

export interface InitiateCheckoutParams {
  checkoutSessionId?: string;
  invoiceId?: string;
  gateway: PaymentGatewayId;
  customerEmail?: string;
  customerName?: string;
  apiBaseUrl?: string;
  adminBaseUrl?: string;
}

export interface InitiateCheckoutResponse {
  checkoutSessionId: string;
  gateway: PaymentGatewayId;
  mode: PaymentGatewayMode;
  checkoutUrl: string;
}

export interface GatewayCallbackResult {
  verified: boolean;
  status: 'paid' | 'failed' | 'cancelled' | 'pending';
  checkoutSessionId: string;
  alreadyProcessed?: boolean;
  reason?: string;
  redirectUrl: string;
}

@Injectable()
export class BillingCheckoutService {
  private readonly logger = new Logger(BillingCheckoutService.name);
  private readonly adapters: Map<PaymentGatewayId, BillingGatewayAdapter>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformSettings: PlatformSettingsService,
    private readonly planChangeService: PlanChangeService,
    sslCommerzGateway: SslCommerzGateway,
    payStationGateway: PayStationGateway,
    epsGateway: EpsGateway,
    uddoktaPayGateway: UddoktaPayGateway,
    stripeGateway: StripeGateway,
  ) {
    this.adapters = new Map<PaymentGatewayId, BillingGatewayAdapter>([
      [sslCommerzGateway.gatewayId, sslCommerzGateway],
      [payStationGateway.gatewayId, payStationGateway],
      [epsGateway.gatewayId, epsGateway],
      [uddoktaPayGateway.gatewayId, uddoktaPayGateway],
      [stripeGateway.gatewayId, stripeGateway],
    ]);
  }

  getAdapter(gateway: PaymentGatewayId): BillingGatewayAdapter {
    const adapter = this.adapters.get(gateway);
    if (!adapter) {
      throw new BadRequestException(`Payment gateway "${gateway}" is not yet enabled in router.`);
    }
    return adapter;
  }

  private resolveApiBaseUrl(override?: string): string {
    const raw =
      override ||
      process.env.API_PUBLIC_URL ||
      process.env.BACKEND_URL ||
      'http://127.0.0.1:3000';
    return raw.replace(/\/+$/, '');
  }

  private async resolveAdminBaseUrl(
    tenantId: string,
    subdomain?: string | null,
    override?: string,
  ): Promise<string> {
    if (override) return override.replace(/\/+$/, '');

    try {
      const customDomain = await (this.prisma.unscoped as any).tenantCustomDomain?.findFirst({
        where: { tenantId, status: 'active' },
        select: { domain: true },
        orderBy: { updatedAt: 'desc' },
      });
      if (customDomain?.domain) {
        return `https://${customDomain.domain.trim().toLowerCase()}`;
      }
    } catch {
      // fall through to subdomain / env fallback
    }

    const rawBase = (
      process.env.ADMIN_URL ||
      process.env.PORTAL_URL ||
      process.env.APP_PORTAL_URL ||
      process.env.NEXT_PUBLIC_PORTAL_URL ||
      (process.env.WEBSITE_URL ? process.env.WEBSITE_URL : 'http://localhost:5174')
    ).replace(/\/+$/, '');

    const safeSubdomain = subdomain?.trim().toLowerCase();
    if (safeSubdomain) {
      try {
        const parsed = new URL(rawBase);
        const host = parsed.hostname.toLowerCase();
        if (host !== 'localhost' && host !== '127.0.0.1' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
          const rootHost = host.replace(/^(app|portal|www)\./, '');
          const portPart = parsed.port ? `:${parsed.port}` : '';
          return `${parsed.protocol}//${encodeURIComponent(safeSubdomain)}.${rootHost}${portPart}`;
        }
      } catch {
        // fall through
      }
    }

    return rawBase;
  }

  async initiateCheckout(
    tenantId: string,
    params: InitiateCheckoutParams,
  ): Promise<InitiateCheckoutResponse> {
    const adapter = this.getAdapter(params.gateway);

    let session = params.checkoutSessionId
      ? await this.prisma.unscoped.billingCheckoutSession.findFirst({
          where: { id: params.checkoutSessionId, tenantId },
          include: {
            tenant: { select: { name: true, subdomain: true } },
            targetPlan: { select: { name: true } },
          },
        })
      : null;

    if (!session && params.invoiceId) {
      const invoice = await this.prisma.unscoped.invoice.findFirst({
        where: { id: params.invoiceId, tenantId },
        include: {
          tenant: { select: { name: true, subdomain: true } },
        },
      });
      if (!invoice) {
        throw new NotFoundException('Invoice not found for this tenant.');
      }
      if (invoice.status === 'paid') {
        throw new BadRequestException('Invoice is already paid.');
      }
      if (!invoice.subscriptionId) {
        throw new BadRequestException('Invoice is not linked to a subscription.');
      }

      session = await this.prisma.unscoped.billingCheckoutSession.create({
        data: {
          tenantId,
          subscriptionId: invoice.subscriptionId,
          invoiceId: invoice.id,
          gateway: params.gateway,
          mode: 'sandbox',
          currency: invoice.currency,
          amount: invoice.amountDue,
          status: 'pending',
        },
        include: {
          tenant: { select: { name: true, subdomain: true } },
          targetPlan: { select: { name: true } },
        },
      });
    }

    if (!session) {
      throw new NotFoundException('Billing checkout session not found.');
    }
    if (session.status === 'paid') {
      throw new BadRequestException('Checkout session has already been paid.');
    }

    const activeGateways = await this.platformSettings.getAvailableGatewaysForCurrency(
      session.currency,
    );
    const matched = activeGateways.find((g) => g.id === params.gateway);
    if (!matched) {
      throw new BadRequestException(
        `Gateway "${params.gateway}" is not active or does not support currency ${session.currency}.`,
      );
    }

    const apiBase = this.resolveApiBaseUrl(params.apiBaseUrl);
    const callbackUrl = `${apiBase}/api/v1/billing/webhooks/${params.gateway}/callback?sessionId=${encodeURIComponent(session.id)}`;
    const ipnUrl = `${apiBase}/api/v1/billing/webhooks/${params.gateway}/ipn`;

    const company = await this.prisma.unscoped.company.findFirst({
      where: { tenantId },
      select: { name: true, legalName: true },
    });

    const customerName =
      params.customerName ||
      company?.name ||
      company?.legalName ||
      session.tenant.name ||
      'Tenant Admin';
    const customerEmail = params.customerEmail || 'billing@monohr.io';
    const productName = session.targetPlan?.name
      ? `MonoHR ${session.targetPlan.name} Plan`
      : 'MonoHR Subscription Invoice';

    const initiated = await adapter.initiateCheckout({
      checkoutSessionId: session.id,
      tenantId,
      amount: Number(session.amount),
      currency: session.currency,
      customerName,
      customerEmail,
      productName,
      successUrl: callbackUrl,
      failUrl: callbackUrl,
      cancelUrl: callbackUrl,
      ipnUrl,
    });

    await this.prisma.unscoped.billingCheckoutSession.update({
      where: { id: session.id },
      data: {
        gateway: params.gateway,
        mode: initiated.mode,
        status: 'pending',
        gatewaySessionKey: initiated.gatewaySessionKey ?? null,
        gatewayTransactionId: initiated.gatewayTransactionId ?? null,
      },
    });

    return {
      checkoutSessionId: session.id,
      gateway: params.gateway,
      mode: initiated.mode,
      checkoutUrl: initiated.checkoutUrl,
    };
  }

  async getCheckoutSession(tenantId: string, sessionId: string) {
    const session = await this.prisma.unscoped.billingCheckoutSession.findFirst({
      where: { id: sessionId, tenantId },
      select: {
        id: true,
        gateway: true,
        mode: true,
        currency: true,
        amount: true,
        status: true,
        invoiceId: true,
        targetPlanId: true,
        gatewayTransactionId: true,
        verifiedAt: true,
        createdAt: true,
      },
    });
    if (!session) {
      throw new NotFoundException('Billing checkout session not found.');
    }
    return {
      ...session,
      amount: Number(session.amount),
    };
  }

  async handleGatewayCallback(
    gateway: PaymentGatewayId,
    sessionIdFromQuery: string | undefined,
    payload: Record<string, unknown>,
    headers?: Record<string, string | string[] | undefined>,
  ): Promise<GatewayCallbackResult> {
    const adapter = this.getAdapter(gateway);

    const meta =
      payload.metadata && typeof payload.metadata === 'object'
        ? (payload.metadata as Record<string, unknown>)
        : undefined;

    const resolvedSessionId =
      sessionIdFromQuery ||
      (typeof payload.tran_id === 'string' ? payload.tran_id : undefined) ||
      (typeof payload.invoice_number === 'string' ? payload.invoice_number : undefined) ||
      (typeof payload.MerchantTransactionId === 'string'
        ? payload.MerchantTransactionId
        : undefined) ||
      (typeof payload.merchantTransactionId === 'string'
        ? payload.merchantTransactionId
        : undefined) ||
      (typeof meta?.checkout_session_id === 'string' ? meta.checkout_session_id : undefined) ||
      (typeof payload.value_a === 'string' ? payload.value_a : undefined);

    if (!resolvedSessionId) {
      throw new BadRequestException('Missing checkout session identifier in callback.');
    }

    const session = await this.prisma.unscoped.billingCheckoutSession.findUnique({
      where: { id: resolvedSessionId },
      include: {
        tenant: { select: { subdomain: true } },
      },
    });

    if (!session) {
      throw new NotFoundException(`Checkout session ${resolvedSessionId} not found.`);
    }

    const adminBase = await this.resolveAdminBaseUrl(session.tenantId, session.tenant.subdomain);
    const buildRedirect = (status: string) =>
      `${adminBase}/billing?checkoutSessionId=${encodeURIComponent(session.id)}&payment=${encodeURIComponent(status)}`;

    if (session.status === 'paid') {
      return {
        verified: true,
        status: 'paid',
        checkoutSessionId: session.id,
        alreadyProcessed: true,
        redirectUrl: buildRedirect('paid'),
      };
    }

    const verified = await adapter.verifyCallback({
      checkoutSessionId: session.id,
      expectedAmount: Number(session.amount),
      expectedCurrency: session.currency,
      payload,
      headers,
    });

    if (verified.verified && verified.status === 'paid') {
      await this.planChangeService.completeVerifiedUpgrade({
        checkoutSessionId: session.id,
        gateway,
        gatewayTransactionId: verified.gatewayTransactionId,
        customerId: verified.customerId,
        paymentMethodToken: verified.paymentMethodToken,
        rawCallbackPayload: (verified.rawPayload ?? payload) as Prisma.InputJsonValue,
      });

      this.logger.log(
        `Verified ${gateway} payment for checkout session ${session.id} (tx=${verified.gatewayTransactionId ?? 'n/a'})`,
      );

      return {
        verified: true,
        status: 'paid',
        checkoutSessionId: session.id,
        redirectUrl: buildRedirect('paid'),
      };
    }

    await this.prisma.unscoped.billingCheckoutSession.update({
      where: { id: session.id },
      data: {
        status: 'failed',
        rawCallbackPayload: (verified.rawPayload ?? payload) as Prisma.InputJsonValue,
      },
    });

    return {
      verified: false,
      status: verified.status,
      checkoutSessionId: session.id,
      reason: verified.reason,
      redirectUrl: buildRedirect(verified.status),
    };
  }

  async handleStripeCheckoutWebhookCompleted(
    checkoutSessionId: string,
    gatewayTransactionId: string | undefined,
    rawPayload: Record<string, unknown>,
  ): Promise<void> {
    await this.planChangeService.completeVerifiedUpgrade({
      checkoutSessionId,
      gateway: 'stripe',
      gatewayTransactionId,
      rawCallbackPayload: rawPayload as Prisma.InputJsonValue,
    });
  }
}
