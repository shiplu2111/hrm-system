import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditAction, Prisma, TenantSettingCategory } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { SensitiveFieldService } from '../crypto/sensitive-field.service';
import { PrismaService } from '../database/prisma.service';
import { getTenantIdFromSession } from '../tenant/tenant.context';
import { AuthService, type AuthTokenBundle, type RefreshContext } from './auth.service';
import type { AuthenticatedUser } from './auth.types';
import { resolveTenantFromHostHeader } from './host-tenant.utils';

export type SsoProtocol = 'oidc' | 'saml';

export interface SsoIdpConfigView {
  enabled: boolean;
  protocol: SsoProtocol;
  providerName: string;
  issuerUrl: string;
  authorizationUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  clientId: string;
  hasClientSecret: boolean;
  samlEntryPoint: string;
  samlIssuer: string;
  samlCertificate: string;
  oidcRedirectUri: string;
  samlAcsUrl: string;
  updatedAt: string | null;
}

export interface UpdateSsoIdpConfigInput {
  enabled: boolean;
  protocol: SsoProtocol;
  providerName: string;
  issuerUrl?: string;
  authorizationUrl?: string;
  tokenUrl?: string;
  userinfoUrl?: string;
  clientId?: string;
  clientSecret?: string;
  samlEntryPoint?: string;
  samlIssuer?: string;
  samlCertificate?: string;
}

interface StoredSsoConfig {
  enabled: boolean;
  protocol: SsoProtocol;
  providerName: string;
  issuerUrl: string;
  authorizationUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  clientId: string;
  clientSecretEncrypted: string | null;
  samlEntryPoint: string;
  samlIssuer: string;
  samlCertificate: string;
}

interface SignedSsoStatePayload {
  tenantId: string;
  protocol: SsoProtocol;
  redirectUri?: string;
  exp: number;
  nonce: string;
}

function getApiPublicBase(): string {
  return (
    process.env.API_PUBLIC_URL ??
    process.env.APP_URL ??
    (process.env.NODE_ENV === 'production' ? 'https://api.monohr.io' : 'http://localhost:3000')
  ).replace(/\/$/, '');
}

function getSigningKey(): string {
  return (
    process.env.JWT_SECRET ||
    process.env.FIELD_ENCRYPTION_KEY ||
    'dev-sso-state-secret-change-in-prod'
  );
}

@Injectable()
export class SsoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sensitiveField: SensitiveFieldService,
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  async getAdminConfig(): Promise<SsoIdpConfigView> {
    const tenantId = this.requireTenantId();
    const setting = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.security,
          key: 'sso_idp_config',
        },
      },
    });

    return this.toView(setting?.value, setting?.updatedAt ?? null);
  }

  async updateAdminConfig(
    input: UpdateSsoIdpConfigInput,
    user: AuthenticatedUser,
  ): Promise<SsoIdpConfigView> {
    const tenantId = this.requireTenantId();
    const existing = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.security,
          key: 'sso_idp_config',
        },
      },
    });

    const prev = this.parseStored(existing?.value);
    const nextSecret = input.clientSecret?.trim()
      ? this.sensitiveField.encrypt(input.clientSecret.trim())
      : prev.clientSecretEncrypted;

    if (input.enabled) {
      if (input.protocol === 'oidc') {
        if (!input.authorizationUrl?.trim() || !input.tokenUrl?.trim() || !input.clientId?.trim()) {
          throw new BadRequestException({
            code: 'SSO_CONFIG_INCOMPLETE',
            message: 'OIDC requires Authorization URL, Token URL, and Client ID when enabled.',
          });
        }
      } else {
        if (!input.samlEntryPoint?.trim() || !input.samlIssuer?.trim()) {
          throw new BadRequestException({
            code: 'SSO_CONFIG_INCOMPLETE',
            message: 'SAML 2.0 requires IdP Entry Point URL and Issuer Entity ID when enabled.',
          });
        }
      }
    }

    const stored: StoredSsoConfig = {
      enabled: Boolean(input.enabled),
      protocol: input.protocol === 'saml' ? 'saml' : 'oidc',
      providerName: input.providerName?.trim() || 'Enterprise SSO',
      issuerUrl: input.issuerUrl?.trim() || '',
      authorizationUrl: input.authorizationUrl?.trim() || '',
      tokenUrl: input.tokenUrl?.trim() || '',
      userinfoUrl: input.userinfoUrl?.trim() || '',
      clientId: input.clientId?.trim() || '',
      clientSecretEncrypted: nextSecret,
      samlEntryPoint: input.samlEntryPoint?.trim() || '',
      samlIssuer: input.samlIssuer?.trim() || '',
      samlCertificate: input.samlCertificate?.trim() || '',
    };

    const saved = await this.prisma.unscoped.tenantSetting.upsert({
      where: {
        tenantId_category_key: {
          tenantId,
          category: TenantSettingCategory.security,
          key: 'sso_idp_config',
        },
      },
      create: {
        tenantId,
        category: TenantSettingCategory.security,
        key: 'sso_idp_config',
        value: stored as unknown as Prisma.InputJsonValue,
        updatedBy: user.id,
      },
      update: {
        value: stored as unknown as Prisma.InputJsonValue,
        updatedBy: user.id,
      },
    });

    await this.auditService.log({
      tenantId,
      userId: user.id,
      action: existing ? AuditAction.update : AuditAction.create,
      module: 'security_policy',
      recordId: saved.id,
      newValue: {
        actionDetail: 'update_sso_idp_config',
        enabled: stored.enabled,
        protocol: stored.protocol,
        providerName: stored.providerName,
      },
    });

    return this.toView(saved.value, saved.updatedAt);
  }

  async getPublicStatus(input: {
    tenantSubdomain?: string;
    host?: string;
  }): Promise<{ enabled: boolean; protocol?: SsoProtocol; providerName?: string }> {
    const tenant = await this.resolveTenant(input.tenantSubdomain, input.host);
    if (!tenant) return { enabled: false };

    const setting = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId: tenant.id,
          category: TenantSettingCategory.security,
          key: 'sso_idp_config',
        },
      },
    });
    const config = this.parseStored(setting?.value);
    if (!config.enabled) return { enabled: false };
    return {
      enabled: true,
      protocol: config.protocol,
      providerName: config.providerName,
    };
  }

  async beginAuthorize(input: {
    tenantSubdomain?: string;
    host?: string;
    redirectUri?: string;
  }): Promise<{ authorizeUrl: string; protocol: SsoProtocol }> {
    const tenant = await this.resolveTenant(input.tenantSubdomain, input.host);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Workspace not found for SSO sign-in.',
      });
    }

    const setting = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId: tenant.id,
          category: TenantSettingCategory.security,
          key: 'sso_idp_config',
        },
      },
    });
    const config = this.parseStored(setting?.value);
    if (!config.enabled) {
      throw new BadRequestException({
        code: 'SSO_NOT_ENABLED',
        message: 'Enterprise SSO is not enabled for this workspace.',
      });
    }

    const state = this.signState({
      tenantId: tenant.id,
      protocol: config.protocol,
      redirectUri: input.redirectUri,
      exp: Date.now() + 10 * 60 * 1000,
      nonce: randomUUID(),
    });

    const apiBase = getApiPublicBase();

    if (config.protocol === 'oidc') {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: config.clientId,
        redirect_uri: `${apiBase}/api/v1/auth/sso/callback/oidc`,
        scope: 'openid profile email',
        state,
      });
      return {
        protocol: 'oidc',
        authorizeUrl: `${config.authorizationUrl}?${params.toString()}`,
      };
    }

    // SAML 2.0 AuthnRequest (HTTP-Redirect binding)
    const requestId = `_${randomUUID()}`;
    const issueInstant = new Date().toISOString();
    const acsUrl = `${apiBase}/api/v1/auth/sso/callback/saml`;
    const authnRequestXml = [
      `<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol"`,
      ` ID="${requestId}" Version="2.0" IssueInstant="${issueInstant}"`,
      ` ProtocolBinding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST"`,
      ` AssertionConsumerServiceURL="${acsUrl}">`,
      `<saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${config.samlIssuer || apiBase}</saml:Issuer>`,
      `</samlp:AuthnRequest>`,
    ].join('');

    const samlRequestB64 = Buffer.from(authnRequestXml, 'utf8').toString('base64');
    const params = new URLSearchParams({
      SAMLRequest: samlRequestB64,
      RelayState: state,
    });

    return {
      protocol: 'saml',
      authorizeUrl: `${config.samlEntryPoint}?${params.toString()}`,
    };
  }

  async handleOidcCallback(
    code: string,
    stateToken: string,
    context: RefreshContext,
  ): Promise<{ bundle: AuthTokenBundle; redirectUri?: string }> {
    const state = this.verifyState(stateToken, 'oidc');
    const setting = await this.prisma.unscoped.tenantSetting.findUnique({
      where: {
        tenantId_category_key: {
          tenantId: state.tenantId,
          category: TenantSettingCategory.security,
          key: 'sso_idp_config',
        },
      },
    });
    const config = this.parseStored(setting?.value);
    if (!config.enabled || config.protocol !== 'oidc') {
      throw new BadRequestException({
        code: 'SSO_NOT_ENABLED',
        message: 'OIDC SSO is not enabled for this workspace.',
      });
    }

    const clientSecret = config.clientSecretEncrypted
      ? this.sensitiveField.reveal(config.clientSecretEncrypted)
      : '';

    const tokenRes = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: `${getApiPublicBase()}/api/v1/auth/sso/callback/oidc`,
        client_id: config.clientId,
        ...(clientSecret ? { client_secret: clientSecret } : {}),
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text();
      throw new UnauthorizedException({
        code: 'OIDC_TOKEN_ERROR',
        message: `OIDC token exchange failed (${tokenRes.status}): ${errBody}`,
      });
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      id_token?: string;
    };

    let email: string | undefined;
    if (tokenJson.id_token) {
      const parts = tokenJson.id_token.split('.');
      if (parts.length >= 2) {
        const claims = JSON.parse(
          Buffer.from(parts[1], 'base64url').toString('utf8'),
        ) as { email?: string };
        email = claims.email;
      }
    }

    if (!email && config.userinfoUrl && tokenJson.access_token) {
      const uiRes = await fetch(config.userinfoUrl, {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (uiRes.ok) {
        const ui = (await uiRes.json()) as { email?: string };
        email = ui.email;
      }
    }

    if (!email) {
      throw new UnauthorizedException({
        code: 'OIDC_EMAIL_MISSING',
        message: 'OIDC provider did not return an email claim.',
      });
    }

    const bundle = await this.authService.issueSsoSessionForEmail(
      state.tenantId,
      email,
      context,
    );
    return { bundle, redirectUri: state.redirectUri };
  }

  async handleSamlCallback(
    samlResponseB64: string,
    relayState: string,
    context: RefreshContext,
  ): Promise<{ bundle: AuthTokenBundle; redirectUri?: string }> {
    const state = this.verifyState(relayState, 'saml');
    const xml = Buffer.from(samlResponseB64, 'base64').toString('utf8');

    const nameIdMatch =
      xml.match(/<(?:[a-z0-9_]+:)?NameID[^>]*>([^<]+)<\/(?:[a-z0-9_]+:)?NameID>/i) ??
      xml.match(/Name="email"[^>]*>\s*<(?:[a-z0-9_]+:)?AttributeValue[^>]*>([^<]+)</i);
    const email = nameIdMatch?.[1]?.trim();

    if (!email || !email.includes('@')) {
      throw new UnauthorizedException({
        code: 'SAML_NAMEID_MISSING',
        message: 'SAML assertion did not contain a valid email NameID.',
      });
    }

    const bundle = await this.authService.issueSsoSessionForEmail(
      state.tenantId,
      email,
      context,
    );
    return { bundle, redirectUri: state.redirectUri };
  }

  private requireTenantId(): string {
    const tenantId = getTenantIdFromSession();
    if (!tenantId) {
      throw new BadRequestException({
        code: 'TENANT_CONTEXT_REQUIRED',
        message: 'A tenant workspace context is required for SSO configuration.',
      });
    }
    return tenantId;
  }

  private async resolveTenant(subdomain?: string, host?: string) {
    const hostResolved = resolveTenantFromHostHeader(host);
    const cleanSub =
      subdomain?.trim().toLowerCase() || hostResolved?.tenantSubdomain || '';
    if (cleanSub) {
      return this.prisma.unscoped.tenant.findFirst({
        where: { subdomain: cleanSub },
        select: { id: true, subdomain: true },
      });
    }
    if (hostResolved?.customDomain) {
      return this.prisma.unscoped.tenant.findFirst({
        where: { customDomains: { some: { domain: hostResolved.customDomain } } },
        select: { id: true, subdomain: true },
      });
    }
    return null;
  }

  private signState(payload: SignedSsoStatePayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', getSigningKey())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyState(token: string, expectedProtocol: SsoProtocol): SignedSsoStatePayload {
    const [encoded, sig] = (token || '').split('.');
    if (!encoded || !sig) {
      throw new UnauthorizedException({
        code: 'INVALID_SSO_STATE',
        message: 'Invalid SSO state parameter.',
      });
    }
    const expectedSig = createHmac('sha256', getSigningKey())
      .update(encoded)
      .digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
      throw new UnauthorizedException({
        code: 'INVALID_SSO_STATE',
        message: 'SSO state signature mismatch.',
      });
    }
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedSsoStatePayload;
    if (payload.exp < Date.now() || payload.protocol !== expectedProtocol) {
      throw new UnauthorizedException({
        code: 'EXPIRED_SSO_STATE',
        message: 'SSO login session expired. Please try again.',
      });
    }
    return payload;
  }

  private parseStored(raw: unknown): StoredSsoConfig {
    const obj =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    return {
      enabled: Boolean(obj.enabled),
      protocol: obj.protocol === 'saml' ? 'saml' : 'oidc',
      providerName:
        typeof obj.providerName === 'string' && obj.providerName.trim()
          ? obj.providerName
          : 'Enterprise SSO',
      issuerUrl: typeof obj.issuerUrl === 'string' ? obj.issuerUrl : '',
      authorizationUrl:
        typeof obj.authorizationUrl === 'string' ? obj.authorizationUrl : '',
      tokenUrl: typeof obj.tokenUrl === 'string' ? obj.tokenUrl : '',
      userinfoUrl: typeof obj.userinfoUrl === 'string' ? obj.userinfoUrl : '',
      clientId: typeof obj.clientId === 'string' ? obj.clientId : '',
      clientSecretEncrypted:
        typeof obj.clientSecretEncrypted === 'string'
          ? obj.clientSecretEncrypted
          : null,
      samlEntryPoint: typeof obj.samlEntryPoint === 'string' ? obj.samlEntryPoint : '',
      samlIssuer: typeof obj.samlIssuer === 'string' ? obj.samlIssuer : '',
      samlCertificate:
        typeof obj.samlCertificate === 'string' ? obj.samlCertificate : '',
    };
  }

  private toView(raw: unknown, updatedAt: Date | null): SsoIdpConfigView {
    const stored = this.parseStored(raw);
    const apiBase = getApiPublicBase();
    return {
      enabled: stored.enabled,
      protocol: stored.protocol,
      providerName: stored.providerName,
      issuerUrl: stored.issuerUrl,
      authorizationUrl: stored.authorizationUrl,
      tokenUrl: stored.tokenUrl,
      userinfoUrl: stored.userinfoUrl,
      clientId: stored.clientId,
      hasClientSecret: Boolean(stored.clientSecretEncrypted),
      samlEntryPoint: stored.samlEntryPoint,
      samlIssuer: stored.samlIssuer,
      samlCertificate: stored.samlCertificate,
      oidcRedirectUri: `${apiBase}/api/v1/auth/sso/callback/oidc`,
      samlAcsUrl: `${apiBase}/api/v1/auth/sso/callback/saml`,
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
    };
  }
}
