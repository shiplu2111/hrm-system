import { BadRequestException, Body, Controller, Get, Optional, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  ApiResponse as ApiEnvelope,
  AvailableBillingGatewayItem,
  PaymentGatewayId,
  PlanChangePreview,
  PlanChangeResult,
  TenantSubscriptionView,
} from '@hrm/shared-types';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PlatformSettingsService } from '../platform/settings/platform-settings.service';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { BillingCheckoutService } from './billing-checkout.service';
import { SubscriptionService } from './subscription.service';
import { PlanChangeService } from './plan-change.service';

@ApiTags('billing')
@ApiBearerAuth('access-token')
@Controller('tenant/subscription')
export class SubscriptionController {
  constructor(
    private readonly subscriptions: SubscriptionService,
    private readonly planChangeService: PlanChangeService,
    @Optional() private readonly billingCheckout?: BillingCheckoutService,
    @Optional() private readonly platformSettings?: PlatformSettingsService,
  ) {}

  @Get()
  @RequirePermission('settings', 'view')
  @ApiOperation({ summary: 'Current plan, included features and usage against plan limits' })
  async get(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiEnvelope<TenantSubscriptionView | null>> {
    if (!user.tenantId) return { data: null };
    return { data: await this.subscriptions.getSubscription(user.tenantId) };
  }

  @Get('plan-change-preview')
  @RequirePermission('settings', 'view')
  @ApiOperation({ summary: 'Preview plan upgrade (prorated charge) or downgrade (block check & next renewal)' })
  @ApiQuery({ name: 'targetPlanCode', required: true, type: String })
  async previewPlanChange(
    @CurrentUser() user: AuthenticatedUser,
    @Query('targetPlanCode') targetPlanCode: string,
  ): Promise<ApiEnvelope<PlanChangePreview>> {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    if (!targetPlanCode) {
      throw new BadRequestException('targetPlanCode query parameter is required');
    }
    const preview = await this.planChangeService.previewPlanChange(user.tenantId, targetPlanCode);
    return { data: preview };
  }

  @Post('change-plan')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Execute plan change (immediate upgrade or scheduled downgrade)' })
  async changePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { targetPlanCode: string },
  ): Promise<ApiEnvelope<PlanChangeResult>> {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    if (!body?.targetPlanCode) {
      throw new BadRequestException('targetPlanCode body property is required');
    }
    const result = await this.planChangeService.executePlanChange(user.tenantId, body.targetPlanCode);
    return { data: result };
  }

  @Patch('billing-currency')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Save preferred billing currency for this tenant workspace' })
  async updateBillingCurrency(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { currency: string },
  ): Promise<ApiEnvelope<{ billingCurrency: string }>> {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    if (!body?.currency) {
      throw new BadRequestException('currency body property is required');
    }
    return {
      data: await this.subscriptions.updateBillingCurrency(user.tenantId, body.currency),
    };
  }

  @Patch('auto-pay')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Enable or disable automatic monthly renewal billing for this tenant' })
  async updateAutoPay(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { enabled: boolean; gateway?: PaymentGatewayId | null },
  ): Promise<
    ApiEnvelope<{
      autoPayEnabled: boolean;
      autoPayGateway: string | null;
      hasSavedPaymentMethod: boolean;
    }>
  > {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    if (typeof body?.enabled !== 'boolean') {
      throw new BadRequestException('enabled boolean property is required');
    }
    return {
      data: await this.subscriptions.updateAutoPayPreference(user.tenantId, {
        enabled: body.enabled,
        gateway: body.gateway,
      }),
    };
  }

  @Get('available-gateways')
  @RequirePermission('settings', 'view')
  @ApiOperation({
    summary: 'List active payment gateways available for the tenant billing currency',
  })
  async availableGateways(
    @CurrentUser() user: AuthenticatedUser,
    @Query('currency') currency?: string,
  ): Promise<
    ApiEnvelope<{
      billingCurrency: string;
      gateways: AvailableBillingGatewayItem[];
    }>
  > {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    const billingCurrency = currency?.trim()
      ? currency.trim().toUpperCase()
      : await this.subscriptions.resolveTenantBillingCurrency(user.tenantId);
    const gateways = this.platformSettings
      ? await this.platformSettings.getAvailableGatewaysForCurrency(billingCurrency)
      : [];
    return { data: { billingCurrency, gateways } };
  }

  @Post('checkout/initiate')
  @RequirePermission('settings', 'edit')
  @ApiOperation({
    summary: 'Initiate a hosted payment gateway checkout session for a pending upgrade or invoice',
  })
  async initiateCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Body()
    body: {
      checkoutSessionId?: string;
      invoiceId?: string;
      gateway: PaymentGatewayId;
    },
  ) {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    if (!body?.gateway) {
      throw new BadRequestException('gateway body property is required');
    }
    if (!this.billingCheckout) {
      throw new BadRequestException('Billing checkout service is unavailable');
    }
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const apiBaseUrl = host ? `${protocol}://${host}` : undefined;
    const adminBaseUrl = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    const result = await this.billingCheckout.initiateCheckout(user.tenantId, {
      checkoutSessionId: body.checkoutSessionId,
      invoiceId: body.invoiceId,
      gateway: body.gateway,
      customerEmail: user.email,
      apiBaseUrl,
      adminBaseUrl,
    });
    return { data: result };
  }

  @Get('checkout/:sessionId')
  @RequirePermission('settings', 'view')
  @ApiOperation({ summary: 'Get status of a tenant billing checkout session' })
  async getCheckoutSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ) {
    if (!user.tenantId) {
      throw new BadRequestException('Tenant ID missing from authenticated user session');
    }
    if (!this.billingCheckout) {
      throw new BadRequestException('Billing checkout service is unavailable');
    }
    return {
      data: await this.billingCheckout.getCheckoutSession(user.tenantId, sessionId),
    };
  }
}

