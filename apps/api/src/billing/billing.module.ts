import { forwardRef, Global, Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module';
import { PlatformAuditModule } from '../platform/audit/platform-audit.module';
import { PlatformSettingsModule } from '../platform/settings/platform-settings.module';
import { SettingsModule } from '../settings/settings.module';
import { BillingCheckoutService } from './billing-checkout.service';
import { BillingInvoicingService } from './billing-invoicing.service';
import { BillingWebhookController } from './billing-webhook.controller';
import { DunningService } from './dunning.service';
import { FeatureGateService } from './feature-gate.service';
import { EpsGateway } from './gateways/eps.gateway';
import { PayStationGateway } from './gateways/paystation.gateway';
import { SslCommerzGateway } from './gateways/sslcommerz.gateway';
import { StripeGateway } from './gateways/stripe.gateway';
import { UddoktaPayGateway } from './gateways/uddoktapay.gateway';
import { PAYMENT_PROVIDER } from './payment-provider/payment-provider.interface';
import { StripePaymentProvider } from './payment-provider/stripe-payment.provider';
import { PlanFeaturesService } from './plan-features.service';
import { PlanChangeService } from './plan-change.service';
import { SubscriptionBillingQueueService } from './subscription-billing-queue.service';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';
import { TenantInvoicesController } from './tenant-invoices.controller';

@Global()
@Module({
  imports: [
    PrismaModule,
    PlatformAuditModule,
    PlatformSettingsModule,
    forwardRef(() => SettingsModule),
  ],
  controllers: [
    SubscriptionController,
    TenantInvoicesController,
    BillingWebhookController,
  ],
  providers: [
    FeatureGateService,
    PlanFeaturesService,
    PlanChangeService,
    SubscriptionService,
    BillingInvoicingService,
    BillingCheckoutService,
    SslCommerzGateway,
    PayStationGateway,
    EpsGateway,
    UddoktaPayGateway,
    StripeGateway,
    DunningService,
    SubscriptionBillingQueueService,
    StripePaymentProvider,
    {
      provide: PAYMENT_PROVIDER,
      useClass: StripePaymentProvider,
    },
  ],
  exports: [
    FeatureGateService,
    PlanFeaturesService,
    PlanChangeService,
    SubscriptionService,
    BillingInvoicingService,
    BillingCheckoutService,
    SslCommerzGateway,
    PayStationGateway,
    EpsGateway,
    UddoktaPayGateway,
    StripeGateway,
    DunningService,
    SubscriptionBillingQueueService,
    PAYMENT_PROVIDER,
    StripePaymentProvider,
  ],
})
export class BillingModule {}
