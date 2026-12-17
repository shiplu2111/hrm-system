import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequireFeature } from '../billing/require-enterprise-feature.decorator';
import { RequirePermission, SelfService } from '../rbac/require-permission.decorator';
import { AUTH_CONSTANTS } from './auth.constants';
import type { AuthenticatedUser } from './auth.types';
import { parseDurationToMs } from './auth.utils';
import { SsoService, type UpdateSsoIdpConfigInput } from './sso.service';

@ApiTags('auth-sso')
@SelfService()
@Controller('auth/sso')
export class SsoController {
  private readonly refreshCookieMaxAge: number;
  private readonly isProduction: boolean;

  constructor(private readonly ssoService: SsoService) {
    this.refreshCookieMaxAge = parseDurationToMs(
      process.env.JWT_REFRESH_EXPIRY ?? '30d',
    );
    this.isProduction = process.env.NODE_ENV === 'production';
  }

  @Get('config')
  @ApiBearerAuth('access-token')
  @RequireFeature('sso')
  @RequirePermission('settings', 'view')
  @ApiOperation({ summary: 'Get tenant Enterprise SSO (OIDC / SAML 2.0) configuration' })
  async getConfig() {
    return { data: await this.ssoService.getAdminConfig() };
  }

  @Put('config')
  @ApiBearerAuth('access-token')
  @RequireFeature('sso')
  @RequirePermission('settings', 'edit')
  @ApiOperation({ summary: 'Save tenant Enterprise SSO (OIDC / SAML 2.0) configuration' })
  async updateConfig(
    @Body() body: UpdateSsoIdpConfigInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { data: await this.ssoService.updateAdminConfig(body, user) };
  }

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Check whether Enterprise SSO is enabled for a tenant workspace' })
  async status(
    @Query('tenantSubdomain') tenantSubdomain?: string,
    @Headers('host') host?: string,
  ) {
    return {
      data: await this.ssoService.getPublicStatus({ tenantSubdomain, host }),
    };
  }

  @Public()
  @Get('authorize')
  @ApiOperation({ summary: 'Begin OIDC or SAML 2.0 sign-in for a tenant workspace' })
  async authorize(
    @Query('tenantSubdomain') tenantSubdomain?: string,
    @Query('redirectUri') redirectUri?: string,
    @Headers('host') host?: string,
  ) {
    return {
      data: await this.ssoService.beginAuthorize({
        tenantSubdomain,
        host,
        redirectUri,
      }),
    };
  }

  @Public()
  @Get('callback/oidc')
  @ApiOperation({ summary: 'OIDC authorization code callback' })
  async oidcCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const adminBase = this.resolveAdminBase();
    if (error || !code || !state) {
      const msg = error || 'Missing OIDC authorization code or state';
      res.redirect(
        302,
        `${adminBase}/login?sso_error=${encodeURIComponent(msg)}`,
      );
      return;
    }

    try {
      const { bundle, redirectUri } = await this.ssoService.handleOidcCallback(
        code,
        state,
        {
          userAgent: req.headers['user-agent'],
          ipAddress: req.ip,
        },
      );
      this.setRefreshCookie(res, bundle.refreshToken);
      const target = redirectUri || `${adminBase}/`;
      res.redirect(302, target);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OIDC SSO login failed';
      res.redirect(
        302,
        `${adminBase}/login?sso_error=${encodeURIComponent(msg)}`,
      );
    }
  }

  @Public()
  @Post('callback/saml')
  @ApiOperation({ summary: 'SAML 2.0 Assertion Consumer Service (ACS) POST callback' })
  async samlCallback(
    @Body('SAMLResponse') samlResponse: string | undefined,
    @Body('RelayState') relayState: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const adminBase = this.resolveAdminBase();
    if (!samlResponse || !relayState) {
      res.redirect(
        302,
        `${adminBase}/login?sso_error=${encodeURIComponent('Missing SAMLResponse or RelayState')}`,
      );
      return;
    }

    try {
      const { bundle, redirectUri } = await this.ssoService.handleSamlCallback(
        samlResponse,
        relayState,
        {
          userAgent: req.headers['user-agent'],
          ipAddress: req.ip,
        },
      );
      this.setRefreshCookie(res, bundle.refreshToken);
      const target = redirectUri || `${adminBase}/`;
      res.redirect(302, target);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SAML SSO login failed';
      res.redirect(
        302,
        `${adminBase}/login?sso_error=${encodeURIComponent(msg)}`,
      );
    }
  }

  private resolveAdminBase(): string {
    return (
      process.env.ADMIN_APP_URL ??
      (this.isProduction ? '' : 'http://localhost:5174')
    ).replace(/\/$/, '');
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    res.cookie(AUTH_CONSTANTS.REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.isProduction,
      maxAge: this.refreshCookieMaxAge,
      path: '/api/v1/auth',
    });
  }
}
