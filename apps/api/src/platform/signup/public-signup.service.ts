import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PendingSignupStatus, PlatformSettingCategory } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import type {
  ApproveEarlyAccessInput,
  ApproveEarlyAccessResult,
  EarlyAccessStatus,
  PlatformEarlyAccessCounts,
  PlatformEarlyAccessListResponse,
  PlatformEarlyAccessRequestView,
  PublicSignupAcceptedResponse,
  PublicSignupAuthMethod,
  PublicSignupVerificationResponse,
  PublicSubdomainAvailabilityResponse,
  PublicTrialConfigResponse,
  RejectEarlyAccessInput,
  ResendSignupVerificationResponse,
} from '@hrm/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { FieldEncryptionService } from '../../crypto/field-encryption.service';
import { MailService } from '../../settings/mail.service';
import { resolvePlatformEmailToDecryptedSmtp } from '../../settings/smtp-settings.utils';
import { escapeHtml, stripHeaderInjection } from '../../common/utils/html-escape';
import { PlatformAuditService } from '../audit/platform-audit.service';
import { PublicPlansService } from '../plans/public-plans.service';
import { TenantLifecycleQueueService } from '../tenants/tenant-lifecycle-queue.service';
import { PublicSignupDto, ResendSignupVerificationDto } from './dto/public-signup.dto';
import { PublicCaptchaService } from './public-captcha.service';

const SUBDOMAIN_REGEX = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export const RESERVED_SUBDOMAINS = new Set<string>([
  'admin',
  'platform',
  'www',
  'api',
  'app',
  'portal',
  'mail',
  'smtp',
  'cdn',
  'status',
  'docs',
  'help',
  'billing',
  'support',
  'assets',
  'static',
  'root',
  'localhost',
  'staging',
  'prod',
  'production',
  'demo',
  'test',
  'auth',
  'oauth',
  'sso',
]);

export const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamailblock.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'yopmail.com',
  'throwaway.email',
  'trashmail.com',
  'getnada.com',
  'sharklasers.com',
  'dispostable.com',
  'fakeinbox.com',
  'maildrop.cc',
  'mintemail.com',
  'burnermail.io',
  'mohmal.com',
  'tempail.com',
  'emailondeck.com',
]);

const SIGNUP_TTL_HOURS = 24;
const SIGNUP_TTL_MS = SIGNUP_TTL_HOURS * 60 * 60 * 1000;
const APPROVAL_HOLD_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PER_EMAIL_RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_EMAIL_WINDOW = 3;
const RESEND_COOLDOWN_SECONDS = 45;
const RESEND_COOLDOWN_MS = RESEND_COOLDOWN_SECONDS * 1000;
const DEFAULT_TRIAL_DAYS = 90;
const DEFAULT_EARLY_ACCESS_PILOT_DAYS = 90;

const GENERIC_RESEND_RESPONSE: ResendSignupVerificationResponse = {
  accepted: true,
  status: 'verification_resent',
  expiresInHours: SIGNUP_TTL_HOURS,
  cooldownSeconds: RESEND_COOLDOWN_SECONDS,
  message:
    'If a pending signup matches that email address, we have sent a fresh verification link. Check your inbox and spam folder.',
};

const GENERIC_ACCEPTED_RESPONSE: PublicSignupAcceptedResponse = {
  accepted: true,
  status: 'verification_sent',
  expiresInHours: SIGNUP_TTL_HOURS,
  message:
    'If this email is eligible, check your inbox for a verification link to finish creating your workspace. Links expire in 24 hours.',
};

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function splitOwnerName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: 'Workspace', lastName: 'Owner' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: 'Owner' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function toSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

@Injectable()
export class PublicSignupService {
  private readonly logger = new Logger(PublicSignupService.name);
  private readonly emailAttempts = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly captchaService: PublicCaptchaService,
    private readonly lifecycleQueue: TenantLifecycleQueueService,
    private readonly platformAudit: PlatformAuditService,
    private readonly mailService: MailService,
    private readonly fieldEncryption: FieldEncryptionService,
    @Optional() private readonly publicPlansService?: PublicPlansService,
  ) { }

  private getWebsiteBaseUrl(): string {
    return (process.env.WEBSITE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:5180').replace(/\/$/, '');
  }

  private getPortalBaseUrl(): string {
    return (process.env.APP_PORTAL_URL || process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:5174').replace(/\/$/, '');
  }

  private buildLoginUrl(subdomain: string): string {
    const base = this.getPortalBaseUrl();
    const safeSubdomain = encodeURIComponent(subdomain.trim().toLowerCase());
    try {
      const parsed = new URL(base);
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        return `${base}/login?tenant=${safeSubdomain}`;
      }
      const rootHost = host.replace(/^(app|portal)\./, '');
      const portPart = parsed.port ? `:${parsed.port}` : '';
      return `${parsed.protocol}//${safeSubdomain}.${rootHost}${portPart}/login`;
    } catch {
      return `${base}/login?tenant=${safeSubdomain}`;
    }
  }

  private assertNotDisposableEmail(email: string): void {
    const atIdx = email.lastIndexOf('@');
    if (atIdx <= 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'A valid work email address is required.',
      });
    }
    const domain = email.slice(atIdx + 1).trim().toLowerCase();
    for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
      if (domain === blocked || domain.endsWith(`.${blocked}`)) {
        throw new BadRequestException({
          code: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
          message: 'Disposable email addresses are not permitted. Please use your work email.',
        });
      }
    }
  }

  private assertPasswordComplexityIfNeeded(authMethod: PublicSignupAuthMethod, password?: string): void {
    if (authMethod === 'magic_link') return;

    if (!password || password.length < 8) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: 'Password must be at least 8 characters long.',
      });
    }
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasDigit = /\d/.test(password);
    if (!hasLetter || !hasDigit) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: 'Password must include both letters and numbers.',
      });
    }
  }

  private enforcePerEmailRateLimit(email: string, now = Date.now()): void {
    const recent = (this.emailAttempts.get(email) ?? []).filter(
      (ts) => now - ts < PER_EMAIL_RATE_WINDOW_MS,
    );
    if (recent.length >= MAX_ATTEMPTS_PER_EMAIL_WINDOW) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many signup attempts for this email address. Please wait before trying again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    this.emailAttempts.set(email, recent);
  }

  async checkSubdomainAvailability(
    rawSubdomain: string,
    ignoreEmail?: string,
    now = new Date(),
  ): Promise<PublicSubdomainAvailabilityResponse> {
    const subdomain = rawSubdomain.trim().toLowerCase();

    if (!SUBDOMAIN_REGEX.test(subdomain)) {
      return {
        subdomain,
        available: false,
        reason: 'invalid_format',
        message:
          'Subdomain must be 3-63 lowercase letters, numbers, or hyphens, starting and ending with a letter or number.',
      };
    }

    if (RESERVED_SUBDOMAINS.has(subdomain)) {
      return {
        subdomain,
        available: false,
        reason: 'reserved',
        message: `Subdomain "${subdomain}" is reserved and cannot be used.`,
      };
    }

    const existingTenant = await this.prisma.unscoped.tenant.findUnique({
      where: { subdomain },
      select: { id: true },
    });
    if (existingTenant) {
      return {
        subdomain,
        available: false,
        reason: 'taken',
        message: `Subdomain "${subdomain}" is already in use.`,
      };
    }

    const activePending = await this.prisma.unscoped.pendingSignup.findFirst({
      where: {
        desiredSubdomain: subdomain,
        status: {
          in: [
            PendingSignupStatus.pending,
            PendingSignupStatus.verified,
            PendingSignupStatus.pending_approval,
            PendingSignupStatus.provisioning,
          ],
        },
        expiresAt: { gt: now },
      },
      select: { id: true, workEmail: true },
    });

    if (activePending && (!ignoreEmail || activePending.workEmail !== ignoreEmail)) {
      return {
        subdomain,
        available: false,
        reason: 'taken',
        message: `Subdomain "${subdomain}" is currently held by another pending signup.`,
      };
    }

    return {
      subdomain,
      available: true,
      reason: null,
      message: `Subdomain "${subdomain}" is available.`,
    };
  }

  /**
   * Resolves country by ISO-2 / ISO-3 code (e.g. AU, AUS, BD, BGD) or slug/name.
   */
  private async resolveSignupCountry(countryInput: string): Promise<{ isoCode: string; name: string }> {
    const ISO2_TO_ISO3: Record<string, string> = {
      AU: 'AUS',
      BD: 'BGD',
      US: 'USA',
      GB: 'GBR',
      UK: 'GBR',
      CA: 'CAN',
      SG: 'SGP',
      IN: 'IND',
      MY: 'MYS',
      AE: 'ARE',
      DE: 'DEU',
      FR: 'FRA',
      NL: 'NLD',
      NZ: 'NZL',
    };

    const raw = countryInput.trim();
    const upper = raw.toUpperCase();
    const mappedIso3 = ISO2_TO_ISO3[upper] ?? upper;
    const slug = toSlug(raw);

    const countries = await this.prisma.unscoped.country.findMany({
      select: { isoCode: true, name: true },
    });

    const exact = countries.find(
      (c) =>
        c.isoCode.toUpperCase() === upper ||
        c.isoCode.toUpperCase() === mappedIso3 ||
        toSlug(c.name) === slug ||
        c.name.toUpperCase() === upper,
    );

    if (!exact) {
      throw new BadRequestException({
        code: 'INVALID_COUNTRY',
        message: `Unsupported or unrecognized country "${countryInput}". Please choose a supported country.`,
      });
    }

    return exact;
  }

  /**
   * Resolves signup & pilot policy from platform settings, defaulting to
   * Early Access approval required (`requireApproval = true`) and 90-day pilot.
   */
  async resolveSignupPolicy(): Promise<{
    requireApproval: boolean;
    trialDays: number;
    earlyAccessPilotDays: number;
    requirePaymentCard: boolean;
    termsVersion: string;
  }> {
    const settings = await this.prisma.unscoped.platformSetting.findMany({
      where: {
        category: PlatformSettingCategory.billing,
        key: { in: ['trial', 'signup_trial', 'default'] },
      },
      select: { key: true, value: true },
    });

    let requireApproval = true;
    let trialDays = DEFAULT_TRIAL_DAYS;
    let earlyAccessPilotDays = DEFAULT_EARLY_ACCESS_PILOT_DAYS;
    let requirePaymentCard = false;
    let termsVersion = '2026-11';

    let foundRequireApproval = false;
    let foundTrialDays = false;
    let foundEarlyAccessDays = false;
    let foundRequireCard = false;
    let foundTerms = false;

    for (const key of ['trial', 'signup_trial', 'default']) {
      const row = settings.find((s) => s.key === key);
      const val = row?.value as Record<string, unknown> | null;
      if (!val) continue;

      if (!foundRequireApproval && typeof val.requireApproval === 'boolean') {
        requireApproval = val.requireApproval;
        foundRequireApproval = true;
      }
      if (!foundTrialDays) {
        if (typeof val.trialDays === 'number' && val.trialDays >= 0 && val.trialDays <= 365) {
          trialDays = Math.floor(val.trialDays);
          foundTrialDays = true;
        } else if (typeof val.trialLengthDays === 'number' && val.trialLengthDays >= 0) {
          trialDays = Math.floor(val.trialLengthDays);
          foundTrialDays = true;
        }
      }
      if (
        !foundEarlyAccessDays &&
        typeof val.earlyAccessPilotDays === 'number' &&
        val.earlyAccessPilotDays >= 1 &&
        val.earlyAccessPilotDays <= 365
      ) {
        earlyAccessPilotDays = Math.floor(val.earlyAccessPilotDays);
        foundEarlyAccessDays = true;
      }
      if (!foundRequireCard && typeof val.requirePaymentCardOnTrial === 'boolean') {
        requirePaymentCard = val.requirePaymentCardOnTrial;
        foundRequireCard = true;
      }
      if (!foundTerms && typeof val.termsVersion === 'string' && val.termsVersion.trim()) {
        termsVersion = val.termsVersion.trim();
        foundTerms = true;
      }
    }

    return {
      requireApproval,
      trialDays,
      earlyAccessPilotDays,
      requirePaymentCard,
      termsVersion,
    };
  }

  /**
   * Reads trial length in days from platform settings, defaulting to 14 days.
   */
  async resolveTrialLengthDays(): Promise<number> {
    const policy = await this.resolveSignupPolicy();
    return policy.trialDays;
  }

  /**
   * Reads live trial duration, approval requirement, payment-card setting from PlatformSetting,
   * and included features/limits directly from the platform's public trial/starter plan.
   */
  async getTrialConfig(): Promise<PublicTrialConfigResponse> {
    const [policy, publicPlans] = await Promise.all([
      this.resolveSignupPolicy(),
      this.publicPlansService
        ? this.publicPlansService.listPublicPlans()
        : Promise.resolve([]),
    ]);

    const trialPlan =
      publicPlans.find((p) => p.code === 'trial') ??
      publicPlans.find((p) => p.code === 'starter') ??
      publicPlans[0];

    return {
      trialDays: policy.requireApproval ? policy.earlyAccessPilotDays : policy.trialDays,
      requirePaymentCard: policy.requirePaymentCard,
      requireApproval: policy.requireApproval,
      earlyAccessPilotDays: policy.earlyAccessPilotDays,
      termsVersion: policy.termsVersion,
      planCode: trialPlan?.code ?? 'starter',
      planName: trialPlan?.name ?? 'Trial',
      planDescription:
        trialPlan?.description ??
        'Explore HR, attendance, and configurable payroll in a dedicated trial workspace.',
      features: trialPlan?.features ?? [],
      limits: trialPlan?.limits ?? [],
    };
  }

  async submitSignup(
    dto: PublicSignupDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PublicSignupAcceptedResponse> {
    if (!dto.acceptedTerms) {
      throw new BadRequestException({
        code: 'TERMS_NOT_ACCEPTED',
        message: 'You must accept the Terms of Service and Privacy Policy to continue.',
      });
    }

    await this.captchaService.verifyToken(dto.captchaToken, ipAddress);

    const normalizedEmail = dto.workEmail.trim().toLowerCase();
    const desiredSubdomain = dto.desiredSubdomain.trim().toLowerCase();
    const companyName = dto.companyName.trim();
    const companyNameNormalized = companyName.toLowerCase();
    const authMethod: PublicSignupAuthMethod =
      dto.authMethod === 'magic_link' ? 'magic_link' : 'password';

    this.assertNotDisposableEmail(normalizedEmail);
    this.assertPasswordComplexityIfNeeded(authMethod, dto.password);

    // Per-email anti-abuse limit applies even before non-disclosure branch so repeating spammers are throttled
    this.enforcePerEmailRateLimit(normalizedEmail);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + SIGNUP_TTL_MS);

    // Lazy cleanup of stale unverified signups for cleanliness
    await this.cleanupExpiredSignups(now);

    // Check DB per-email attempts across restarts
    const dbRecentAttempts = await this.prisma.unscoped.pendingSignup.findFirst({
      where: {
        workEmail: normalizedEmail,
        status: PendingSignupStatus.pending,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (
      dbRecentAttempts &&
      now.getTime() - dbRecentAttempts.attemptWindowStart.getTime() < PER_EMAIL_RATE_WINDOW_MS &&
      dbRecentAttempts.attemptCount >= MAX_ATTEMPTS_PER_EMAIL_WINDOW
    ) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many signup attempts for this email address. Please wait before trying again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const policy = await this.resolveSignupPolicy();
    const existingAwaitingApproval = await this.prisma.unscoped.pendingSignup.findFirst({
      where: {
        workEmail: normalizedEmail,
        status: PendingSignupStatus.pending_approval,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingAwaitingApproval) {
      await this.dispatchAwaitingApprovalEmail(
        normalizedEmail,
        existingAwaitingApproval.companyName,
        existingAwaitingApproval.desiredSubdomain,
      );
      return { ...GENERIC_ACCEPTED_RESPONSE, requireApproval: policy.requireApproval };
    }

    // 1. Check whether owner email (or company + owner email) already exists in provisioned users
    const existingRegisteredUser = await this.prisma.unscoped.user.findFirst({
      where: {
        email: normalizedEmail,
        isActive: true,
      },
      select: {
        id: true,
        tenantId: true,
      },
    });

    if (existingRegisteredUser) {
      const existingTenant = existingRegisteredUser.tenantId
        ? await this.prisma.unscoped.tenant.findUnique({
          where: { id: existingRegisteredUser.tenantId },
          select: { name: true, subdomain: true, deletedAt: true },
        })
        : null;

      if (!existingTenant || !existingTenant.deletedAt) {
        const loginUrl = existingTenant?.subdomain
          ? this.buildLoginUrl(existingTenant.subdomain)
          : `${this.getPortalBaseUrl()}/login`;
        await this.dispatchAlreadyRegisteredEmail(
          normalizedEmail,
          existingTenant?.name ?? 'your existing MONO-HR workspace',
          loginUrl,
        );

        await this.platformAudit.log({
          userId: null,
          action: 'public_signup.duplicate_email_suppressed',
          module: 'signup',
          recordId: existingRegisteredUser.tenantId ?? existingRegisteredUser.id,
          reason:
            'Public signup attempted for already-registered email; generic response returned without disclosure',
          newValue: {
            desiredSubdomain,
            companyName,
            emailDomain: normalizedEmail.split('@')[1] ?? '',
          },
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        });

        return { ...GENERIC_ACCEPTED_RESPONSE, requireApproval: policy.requireApproval };
      }
    }

    // 2. Check subdomain uniqueness and reserved list
    const subdomainCheck = await this.checkSubdomainAvailability(
      desiredSubdomain,
      normalizedEmail,
      now,
    );
    if (!subdomainCheck.available) {
      if (subdomainCheck.reason === 'taken') {
        throw new ConflictException({
          code: 'SUBDOMAIN_TAKEN',
          message: subdomainCheck.message,
        });
      }
      throw new BadRequestException({
        code: 'INVALID_SUBDOMAIN',
        message: subdomainCheck.message,
      });
    }

    // 3. Resolve country & hash password
    const country = await this.resolveSignupCountry(dto.country);
    const { firstName, lastName } = splitOwnerName(dto.ownerName);
    const passwordHash =
      authMethod === 'password' && dto.password ? await bcrypt.hash(dto.password, 10) : null;

    const rawVerificationToken = randomBytes(32).toString('hex');
    const verificationTokenHash = hashToken(rawVerificationToken);

    const marketingConsent = Boolean(dto.marketingConsent);
    const allowAttribution = marketingConsent || Boolean(dto.attributionConsent);
    const utmData = allowAttribution
      ? {
        utmSource: dto.utmSource?.trim() || null,
        utmMedium: dto.utmMedium?.trim() || null,
        utmCampaign: dto.utmCampaign?.trim() || null,
        utmTerm: dto.utmTerm?.trim() || null,
        utmContent: dto.utmContent?.trim() || null,
        referrer: dto.referrer?.trim() || null,
      }
      : {
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        utmTerm: null,
        utmContent: null,
        referrer: null,
      };

    const employeeCountBand = dto.employeeCountBand?.trim() || null;

    // 4. Refresh existing pending signup (company + email / work email) OR create new pending record
    if (dbRecentAttempts) {
      const withinWindow =
        now.getTime() - dbRecentAttempts.attemptWindowStart.getTime() < PER_EMAIL_RATE_WINDOW_MS;

      await this.prisma.unscoped.pendingSignup.update({
        where: { id: dbRecentAttempts.id },
        data: {
          companyName,
          companyNameNormalized,
          countryCode: country.isoCode,
          employeeCountBand,
          ownerName: dto.ownerName.trim(),
          ownerFirstName: firstName,
          ownerLastName: lastName,
          authMethod,
          passwordHash,
          desiredSubdomain,
          termsVersion: dto.termsVersion.trim(),
          termsAcceptedAt: now,
          verificationTokenHash,
          expiresAt,
          lastAttemptAt: now,
          attemptWindowStart: withinWindow ? dbRecentAttempts.attemptWindowStart : now,
          attemptCount: withinWindow ? dbRecentAttempts.attemptCount + 1 : 1,
          ipAddress: ipAddress ?? null,
          marketingConsent,
          ...utmData,
        },
      });

      await this.dispatchVerificationEmail(
        normalizedEmail,
        companyName,
        desiredSubdomain,
        rawVerificationToken,
      );

      await this.platformAudit.log({
        userId: null,
        action: 'public_signup.verification_resent',
        module: 'signup',
        recordId: dbRecentAttempts.id,
        reason: 'Refreshed verification token for unverified public signup',
        newValue: {
          companyName,
          desiredSubdomain,
          countryCode: country.isoCode,
          employeeCountBand,
          termsVersion: dto.termsVersion.trim(),
          marketingConsent,
        },
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
      });

      return { ...GENERIC_ACCEPTED_RESPONSE, requireApproval: policy.requireApproval };
    }

    const created = await this.prisma.unscoped.pendingSignup.create({
      data: {
        companyName,
        companyNameNormalized,
        countryCode: country.isoCode,
        employeeCountBand,
        workEmail: normalizedEmail,
        ownerName: dto.ownerName.trim(),
        ownerFirstName: firstName,
        ownerLastName: lastName,
        authMethod,
        passwordHash,
        desiredSubdomain,
        termsVersion: dto.termsVersion.trim(),
        termsAcceptedAt: now,
        verificationTokenHash,
        attemptCount: 1,
        attemptWindowStart: now,
        lastAttemptAt: now,
        ipAddress: ipAddress ?? null,
        marketingConsent,
        ...utmData,
        status: PendingSignupStatus.pending,
        expiresAt,
      },
    });

    await this.dispatchVerificationEmail(
      normalizedEmail,
      companyName,
      desiredSubdomain,
      rawVerificationToken,
    );

    await this.platformAudit.log({
      userId: null,
      action: 'public_signup.requested',
      module: 'signup',
      recordId: created.id,
      reason: policy.requireApproval
        ? 'Early Access application initiated; awaiting email verification'
        : 'Public self-service signup initiated; awaiting email verification',
      newValue: {
        companyName,
        desiredSubdomain,
        countryCode: country.isoCode,
        employeeCountBand,
        authMethod,
        termsVersion: created.termsVersion,
        termsAcceptedAt: created.termsAcceptedAt.toISOString(),
        marketingConsent: created.marketingConsent,
        ...(marketingConsent ? utmData : {}),
      },
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
    });

    return { ...GENERIC_ACCEPTED_RESPONSE, requireApproval: policy.requireApproval };
  }

  /**
   * Re-dispatches a fresh verification email when the user missed or expired the initial email.
   * Preserves strict non-disclosure regardless of whether the email exists or is already registered.
   */
  async resendVerification(
    dto: ResendSignupVerificationDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<ResendSignupVerificationResponse> {
    await this.captchaService.verifyToken(dto.captchaToken, ipAddress);

    const normalizedEmail = dto.workEmail.trim().toLowerCase();
    this.assertNotDisposableEmail(normalizedEmail);
    this.enforcePerEmailRateLimit(normalizedEmail);

    const now = new Date();

    const existingRegisteredUser = await this.prisma.unscoped.user.findFirst({
      where: {
        email: normalizedEmail,
        isActive: true,
      },
      select: {
        id: true,
        tenantId: true,
      },
    });

    if (existingRegisteredUser) {
      const existingTenant = existingRegisteredUser.tenantId
        ? await this.prisma.unscoped.tenant.findUnique({
          where: { id: existingRegisteredUser.tenantId },
          select: { name: true, subdomain: true, deletedAt: true },
        })
        : null;

      if (!existingTenant || !existingTenant.deletedAt) {
        const loginUrl = existingTenant?.subdomain
          ? this.buildLoginUrl(existingTenant.subdomain)
          : `${this.getPortalBaseUrl()}/login`;
        await this.dispatchAlreadyRegisteredEmail(
          normalizedEmail,
          existingTenant?.name ?? 'your existing MONO-HR workspace',
          loginUrl,
        );

        await this.platformAudit.log({
          userId: null,
          action: 'public_signup.resend_already_active',
          module: 'signup',
          recordId: existingRegisteredUser.tenantId ?? existingRegisteredUser.id,
          reason: 'Resend verification requested for an already-active user; sent sign-in reminder',
          newValue: { emailDomain: normalizedEmail.split('@')[1] ?? '' },
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        });

        return { ...GENERIC_RESEND_RESPONSE };
      }
    }

    const pending = await this.prisma.unscoped.pendingSignup.findFirst({
      where: {
        workEmail: normalizedEmail,
        status: {
          in: [
            PendingSignupStatus.pending,
            PendingSignupStatus.failed,
            PendingSignupStatus.expired,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!pending) {
      return { ...GENERIC_RESEND_RESPONSE };
    }

    const withinCooldown =
      now.getTime() - pending.lastAttemptAt.getTime() < RESEND_COOLDOWN_MS;
    if (withinCooldown) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Please wait ${RESEND_COOLDOWN_SECONDS} seconds before requesting another verification email.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const withinWindow =
      now.getTime() - pending.attemptWindowStart.getTime() < PER_EMAIL_RATE_WINDOW_MS;
    if (withinWindow && pending.attemptCount >= MAX_ATTEMPTS_PER_EMAIL_WINDOW + 2) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message:
            'Too many verification email requests for this address. Please wait before trying again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Cannot recover password-based expired signup if its hash was already purged
    if (
      pending.status === PendingSignupStatus.expired &&
      pending.authMethod === 'password' &&
      !pending.passwordHash
    ) {
      return { ...GENERIC_RESEND_RESPONSE };
    }

    const subdomainClaimed = await this.prisma.unscoped.tenant.findUnique({
      where: { subdomain: pending.desiredSubdomain },
      select: { id: true },
    });
    if (subdomainClaimed) {
      return { ...GENERIC_RESEND_RESPONSE };
    }

    const rawVerificationToken = randomBytes(32).toString('hex');
    const verificationTokenHash = hashToken(rawVerificationToken);
    const expiresAt = new Date(now.getTime() + SIGNUP_TTL_MS);

    await this.prisma.unscoped.pendingSignup.update({
      where: { id: pending.id },
      data: {
        status: PendingSignupStatus.pending,
        verificationTokenHash,
        expiresAt,
        lastAttemptAt: now,
        attemptWindowStart: withinWindow ? pending.attemptWindowStart : now,
        attemptCount: withinWindow ? pending.attemptCount + 1 : 1,
        failureReason: null,
        ipAddress: ipAddress ?? pending.ipAddress,
      },
    });

    await this.dispatchVerificationEmail(
      normalizedEmail,
      pending.companyName,
      pending.desiredSubdomain,
      rawVerificationToken,
    );

    await this.platformAudit.log({
      userId: null,
      action: 'public_signup.verification_resent',
      module: 'signup',
      recordId: pending.id,
      reason: 'User requested verification email resend from missed-email recovery flow',
      newValue: {
        desiredSubdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
      },
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
    });

    return { ...GENERIC_RESEND_RESPONSE };
  }

  async verifyAndProvision(
    rawToken: string,
    ipAddress?: string,
    userAgent?: string,
    asyncMode = false,
  ): Promise<PublicSignupVerificationResponse> {
    const trimmed = rawToken?.trim();
    if (!trimmed) {
      throw new BadRequestException({
        code: 'TOKEN_INVALID',
        message: 'Verification token is required.',
      });
    }

    const tokenDigest = hashToken(trimmed);
    const pending = await this.prisma.unscoped.pendingSignup.findUnique({
      where: { verificationTokenHash: tokenDigest },
    });

    if (!pending) {
      throw new BadRequestException({
        code: 'TOKEN_INVALID',
        message: 'This verification link is invalid or has already expired.',
      });
    }

    if (
      pending.status === PendingSignupStatus.provisioned &&
      pending.provisionedTenantId &&
      pending.loginUrl
    ) {
      return {
        status: 'provisioned',
        tenantId: pending.provisionedTenantId,
        subdomain: pending.desiredSubdomain,
        loginUrl: pending.loginUrl,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: 'Your workspace is ready. You can log in now.',
      };
    }

    if (pending.status === PendingSignupStatus.pending_approval) {
      return {
        status: 'pending_approval',
        subdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
        workEmail: pending.workEmail,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message:
          'Your email is verified and your Early Access application is awaiting platform admin approval.',
      };
    }

    if (pending.status === PendingSignupStatus.rejected) {
      return {
        status: 'rejected',
        subdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
        workEmail: pending.workEmail,
        rejectionReason: pending.rejectionReason ?? null,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: pending.rejectionReason
          ? `Your Early Access application was not approved: ${pending.rejectionReason}`
          : 'Your Early Access application was not approved.',
      };
    }

    if (pending.status === PendingSignupStatus.provisioning && asyncMode) {
      return {
        status: 'provisioning',
        subdomain: pending.desiredSubdomain,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: 'Workspace setup is already in progress.',
      };
    }

    const now = new Date();
    if (pending.status === PendingSignupStatus.expired || pending.expiresAt <= now) {
      await this.prisma.unscoped.pendingSignup.update({
        where: { id: pending.id },
        data: { status: PendingSignupStatus.expired, passwordHash: null },
      });
      throw new BadRequestException({
        code: 'TOKEN_EXPIRED',
        message: 'Your verification link expired after 24 hours. Please start a new signup.',
      });
    }

    // Double-check subdomain uniqueness before provisioning
    const existingTenant = await this.prisma.unscoped.tenant.findUnique({
      where: { subdomain: pending.desiredSubdomain },
      select: { id: true },
    });
    if (existingTenant) {
      await this.prisma.unscoped.pendingSignup.update({
        where: { id: pending.id },
        data: {
          status: PendingSignupStatus.failed,
          failureReason: 'Subdomain was claimed before verification completed.',
        },
      });
      throw new ConflictException({
        code: 'SUBDOMAIN_TAKEN',
        message: `Subdomain "${pending.desiredSubdomain}" is no longer available. Please sign up with a different subdomain.`,
      });
    }

    const policy = await this.resolveSignupPolicy();

    // Early Access Approval Gate: hold verified application in admin review queue
    if (policy.requireApproval) {
      await this.prisma.unscoped.pendingSignup.update({
        where: { id: pending.id },
        data: {
          status: PendingSignupStatus.pending_approval,
          verifiedAt: pending.verifiedAt ?? now,
          expiresAt: new Date(now.getTime() + APPROVAL_HOLD_TTL_MS),
          failureReason: null,
        },
      });

      await this.dispatchAwaitingApprovalEmail(
        pending.workEmail,
        pending.companyName,
        pending.desiredSubdomain,
      );

      await this.platformAudit.log({
        userId: null,
        action: 'public_signup.verified_awaiting_approval',
        module: 'signup',
        recordId: pending.id,
        reason: 'Email verified; application queued for Early Access admin approval',
        newValue: {
          pendingSignupId: pending.id,
          companyName: pending.companyName,
          desiredSubdomain: pending.desiredSubdomain,
          countryCode: pending.countryCode,
          employeeCountBand: pending.employeeCountBand ?? null,
        },
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
      });

      return {
        status: 'pending_approval',
        subdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
        workEmail: pending.workEmail,
        trialDays: policy.earlyAccessPilotDays,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message:
          'Email verified! Your Early Access application has been queued for admin approval.',
      };
    }

    const trialDays = policy.trialDays;

    await this.prisma.unscoped.pendingSignup.update({
      where: { id: pending.id },
      data: {
        status: PendingSignupStatus.provisioning,
        verifiedAt: pending.verifiedAt ?? now,
        failureReason: null,
      },
    });

    if (asyncMode) {
      setImmediate(() => {
        void this.executeProvisioningJob(pending, trialDays, now, ipAddress, userAgent).catch(() => {
          // Failure state, audit entry, and staff incident alert are recorded inside executeProvisioningJob
        });
      });

      return {
        status: 'provisioning',
        subdomain: pending.desiredSubdomain,
        trialDays,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: 'Email verified. Setting up your workspace...',
      };
    }

    return this.executeProvisioningJob(pending, trialDays, now, ipAddress, userAgent);
  }

  private async executeProvisioningJob(
    pending: any,
    trialDays: number,
    now: Date,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PublicSignupVerificationResponse> {
    const magicFallbackHash = pending.passwordHash
      ? undefined
      : await bcrypt.hash(randomBytes(32).toString('hex'), 10);

    try {
      const provisioned = await this.lifecycleQueue.enqueueProvisioning({
        name: pending.companyName,
        subdomain: pending.desiredSubdomain,
        planId: 'trial',
        trialDays,
        countryCode: pending.countryCode,
        ownerEmail: pending.workEmail,
        ownerFirstName: pending.ownerFirstName,
        ownerLastName: pending.ownerLastName,
        reason: `Public self-service signup verified (terms ${pending.termsVersion})`,
        ownerPasswordHash: pending.passwordHash ?? magicFallbackHash,
        mustChangePassword: false,
      });

      const loginUrl = this.buildLoginUrl(provisioned.subdomain);
      const trialEndsAt =
        trialDays > 0 ? new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000).toISOString() : null;

      await this.prisma.unscoped.pendingSignup.update({
        where: { id: pending.id },
        data: {
          status: PendingSignupStatus.provisioned,
          verifiedAt: pending.verifiedAt ?? now,
          provisionedTenantId: provisioned.tenantId,
          loginUrl,
          passwordHash: null,
          failureReason: null,
        },
      });

      await this.platformAudit.log({
        userId: null,
        action: 'public_signup.verified_and_provisioned',
        module: 'signup',
        recordId: provisioned.tenantId,
        tenantId: provisioned.tenantId,
        reason: 'Verified email and provisioned trial workspace',
        newValue: {
          pendingSignupId: pending.id,
          tenantId: provisioned.tenantId,
          subdomain: provisioned.subdomain,
          countryCode: pending.countryCode,
          trialDays,
          termsVersion: pending.termsVersion,
          termsAcceptedAt: pending.termsAcceptedAt.toISOString(),
          marketingConsent: pending.marketingConsent,
          utmSource: pending.utmSource ?? null,
          utmMedium: pending.utmMedium ?? null,
          utmCampaign: pending.utmCampaign ?? null,
          referrer: pending.referrer ?? null,
        },
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
      });

      return {
        status: 'provisioned',
        tenantId: provisioned.tenantId,
        subdomain: provisioned.subdomain,
        loginUrl,
        trialDays,
        trialEndsAt,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: 'Email verified and workspace provisioned successfully.',
      };
    } catch (err: any) {
      const errorMsg = err?.message || 'Tenant provisioning job failed';
      this.logger.error(
        `[SIGNUP_PROVISIONING_ALERT] Pending signup ${pending.id} (${pending.desiredSubdomain}) failed provisioning: ${errorMsg}`,
      );

      // Keep signup record safely (do NOT erase passwordHash/company details so retry succeeds)
      await this.prisma.unscoped.pendingSignup.update({
        where: { id: pending.id },
        data: {
          status: PendingSignupStatus.failed,
          failureReason: errorMsg,
        },
      });

      // Raise a real platform staff incident alert
      await this.prisma.unscoped.platformIncident
        ?.create?.({
          data: {
            incidentNumber: `INC-SIGNUP-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`,
            title: `Self-service tenant provisioning failed for "${pending.desiredSubdomain}"`,
            subsystem: 'signup',
            severity: 'major',
            status: 'investigating',
            impact: `Verified signup ${pending.id} could not complete automated workspace provisioning and requires review or retry.`,
            rootCause: errorMsg,
            updates: [
              {
                timestamp: new Date().toISOString(),
                status: 'investigating',
                message: `Automated alert raised when provisioning pending signup ${pending.id}: ${errorMsg}`,
              },
            ],
            metadata: {
              pendingSignupId: pending.id,
              desiredSubdomain: pending.desiredSubdomain,
              countryCode: pending.countryCode,
            },
            createdBy: 'system:public-signup',
          },
        })
        .catch((incErr: any) => {
          this.logger.warn(`Failed to persist PlatformIncident for signup alert: ${incErr?.message}`);
        });

      await this.platformAudit.log({
        userId: null,
        action: 'public_signup.provisioning_failed',
        module: 'signup',
        recordId: pending.id,
        reason: `Provisioning failed after signup verification: ${errorMsg}`,
        newValue: {
          pendingSignupId: pending.id,
          desiredSubdomain: pending.desiredSubdomain,
          countryCode: pending.countryCode,
          alertRaised: true,
        },
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
      });

      throw new InternalServerErrorException({
        code: 'PROVISIONING_FAILED',
        message:
          'We verified your email, but workspace setup encountered an unexpected error. Our platform team has been alerted and your signup details were preserved.',
      });
    }
  }

  async getVerificationStatus(rawToken: string): Promise<PublicSignupVerificationResponse> {
    const trimmed = rawToken?.trim();
    if (!trimmed) {
      throw new BadRequestException({
        code: 'TOKEN_INVALID',
        message: 'Verification token is required.',
      });
    }

    const pending = await this.prisma.unscoped.pendingSignup.findUnique({
      where: { verificationTokenHash: hashToken(trimmed) },
      select: {
        status: true,
        provisionedTenantId: true,
        desiredSubdomain: true,
        companyName: true,
        workEmail: true,
        rejectionReason: true,
        loginUrl: true,
        authMethod: true,
        expiresAt: true,
      },
    });

    if (!pending) {
      throw new BadRequestException({
        code: 'TOKEN_INVALID',
        message: 'Verification status not found or expired.',
      });
    }

    if (pending.status === PendingSignupStatus.provisioned && pending.loginUrl) {
      return {
        status: 'provisioned',
        tenantId: pending.provisionedTenantId ?? undefined,
        subdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
        workEmail: pending.workEmail,
        loginUrl: pending.loginUrl,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: 'Workspace provisioned and ready for login.',
      };
    }

    if (pending.status === PendingSignupStatus.pending_approval) {
      return {
        status: 'pending_approval',
        subdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
        workEmail: pending.workEmail,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message:
          'Application verified and awaiting platform admin approval.',
      };
    }

    if (pending.status === PendingSignupStatus.rejected) {
      return {
        status: 'rejected',
        subdomain: pending.desiredSubdomain,
        companyName: pending.companyName,
        workEmail: pending.workEmail,
        rejectionReason: pending.rejectionReason ?? null,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message: pending.rejectionReason
          ? `Your Early Access application was not approved: ${pending.rejectionReason}`
          : 'Your Early Access application was not approved.',
      };
    }

    if (pending.status === PendingSignupStatus.failed) {
      return {
        status: 'failed',
        subdomain: pending.desiredSubdomain,
        authMethod: pending.authMethod as PublicSignupAuthMethod,
        message:
          'Workspace setup hit a temporary issue. Your signup details are saved and platform support has been alerted.',
      };
    }

    return {
      status: 'provisioning',
      subdomain: pending.desiredSubdomain,
      authMethod: pending.authMethod as PublicSignupAuthMethod,
      message: 'Workspace setup is currently in progress.',
    };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanupExpiredSignups(now = new Date()): Promise<{ cleanedCount: number }> {
    const expired = await this.prisma.unscoped.pendingSignup.deleteMany({
      where: {
        status: PendingSignupStatus.pending,
        expiresAt: { lte: now },
      },
    });

    if (expired.count > 0) {
      this.logger.log(`Cleaned up ${expired.count} expired unverified public signup(s).`);
      await this.platformAudit
        .log({
          userId: null,
          action: 'public_signup.expired_cleaned',
          module: 'signup',
          reason: `Purged ${expired.count} unverified public signups past 24-hour expiration`,
          newValue: { cleanedCount: expired.count },
        })
        .catch(() => { });
    }

    return { cleanedCount: expired.count };
  }

  private async trySendPlatformEmail(to: string, subject: string, text: string, html: string): Promise<boolean> {
    try {
      const row = await this.prisma.unscoped.platformSetting.findUnique({
        where: {
          category_key: {
            category: PlatformSettingCategory.email,
            key: 'default',
          },
        },
        select: { value: true },
      });

      const settings = resolvePlatformEmailToDecryptedSmtp(
        row?.value,
        (enc) => this.fieldEncryption.decrypt(enc),
      );

      if (!settings) {
        this.logger.log(`[SIGNUP_EMAIL_SIMULATED] to=${to} subject="${subject}"`);
        return false;
      }

      await this.mailService.sendMail({
        settings,
        to,
        subject,
        text,
        html,
      });
      return true;
    } catch (err: any) {
      this.logger.warn(`Failed to deliver signup email via SMTP (${err?.message ?? 'unknown'})`);
      return false;
    }
  }

  private async dispatchVerificationEmail(
    to: string,
    companyName: string,
    subdomain: string,
    rawToken: string,
  ): Promise<void> {
    const verifyUrl = `${this.getWebsiteBaseUrl()}/signup/verify?token=${encodeURIComponent(rawToken)}`;
    const safeSubjectCompany = stripHeaderInjection(companyName);
    const subject = `Verify your email to launch ${safeSubjectCompany} on MONO-HR`;
    const text = [
      `Hello,`,
      ``,
      `Click the verification link below to finish setting up your ${safeSubjectCompany} (${subdomain}) workspace:`,
      verifyUrl,
      ``,
      `This link expires in ${SIGNUP_TTL_HOURS} hours.`,
    ].join('\n');

    const html = `<p>Hello,</p>
<p>Click below to verify your email and finish provisioning <strong>${escapeHtml(companyName)}</strong> (<code>${escapeHtml(subdomain)}</code>):</p>
<p><a href="${escapeHtml(verifyUrl)}">${escapeHtml(verifyUrl)}</a></p>
<p>This link expires in ${SIGNUP_TTL_HOURS} hours.</p>`;

    const sent = await this.trySendPlatformEmail(to, subject, text, html);
    if (!sent && process.env.NODE_ENV !== 'production') {
      this.logger.log(`[DEV_SIGNUP_VERIFY_URL] to=${to} url=${verifyUrl}`);
    }
  }

  private async dispatchAlreadyRegisteredEmail(
    to: string,
    existingTenantName: string,
    loginUrl: string,
  ): Promise<void> {
    const subject = `Your MONO-HR workspace sign-in details`;
    const safeTenantText = stripHeaderInjection(existingTenantName);
    const text = [
      `Hello,`,
      ``,
      `Someone recently requested a new MONO-HR signup using this email address, which is already associated with "${safeTenantText}".`,
      ``,
      `You can log in to your existing workspace here:`,
      loginUrl,
    ].join('\n');

    const html = `<p>Hello,</p>
<p>Someone recently requested a new MONO-HR signup using this email address, which is already linked to <strong>${escapeHtml(existingTenantName)}</strong>.</p>
<p>Sign in to your existing workspace here: <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a></p>`;

    await this.trySendPlatformEmail(to, subject, text, html);
  }

  private async dispatchAwaitingApprovalEmail(
    to: string,
    companyName: string,
    subdomain: string,
  ): Promise<void> {
    const safeCompany = stripHeaderInjection(companyName);
    const subject = `Application verified: ${safeCompany} Early Access on MONO-HR`;
    const text = [
      `Hello,`,
      ``,
      `Thank you for verifying your email for ${safeCompany} (${subdomain}).`,
      `Your Early Access application is now in review with the MONO-HR platform team.`,
      ``,
      `Once approved, you will receive a welcome email with your direct workspace sign-in link and 90-day pilot access.`,
    ].join('\n');

    const html = `<p>Hello,</p>
<p>Thank you for verifying your email for <strong>${escapeHtml(companyName)}</strong> (<code>${escapeHtml(subdomain)}</code>).</p>
<p>Your <strong>Early Access</strong> application is verified and currently awaiting platform admin approval. Once approved, we will send your welcome email with your dedicated login URL and 90-day free pilot access.</p>`;

    await this.trySendPlatformEmail(to, subject, text, html);
  }

  private async dispatchEarlyAccessApprovedEmail(
    to: string,
    companyName: string,
    subdomain: string,
    loginUrl: string,
    trialDays: number,
  ): Promise<boolean> {
    const safeCompany = stripHeaderInjection(companyName);
    const subject = `Welcome to MONO-HR! ${safeCompany} Early Access Approved`;
    const text = [
      `Hello,`,
      ``,
      `Great news! Your Early Access application for ${safeCompany} (${subdomain}) has been approved.`,
      `Your dedicated workspace is live with a ${trialDays}-day free pilot.`,
      ``,
      `Sign in here:`,
      loginUrl,
      ``,
      `Use the work email and password you configured during registration.`,
    ].join('\n');

    const html = `<p>Hello,</p>
<p>Great news! Your Early Access application for <strong>${escapeHtml(companyName)}</strong> (<code>${escapeHtml(subdomain)}</code>) has been approved.</p>
<p>Your workspace is now provisioned with a <strong>${trialDays}-day free pilot</strong>.</p>
<p>Sign in here: <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a></p>
<p>Use the work email and password you set during registration.</p>`;

    return this.trySendPlatformEmail(to, subject, text, html);
  }

  private async dispatchEarlyAccessRejectedEmail(
    to: string,
    companyName: string,
    reason: string,
  ): Promise<void> {
    const safeCompany = stripHeaderInjection(companyName);
    const safeReason = stripHeaderInjection(reason);
    const subject = `Update on your ${safeCompany} MONO-HR Early Access request`;
    const text = [
      `Hello,`,
      ``,
      `Thank you for your interest in MONO-HR Early Access for ${safeCompany}.`,
      `After reviewing your application, we are unable to provision this workspace at the moment.`,
      ``,
      `Reason: ${safeReason}`,
      ``,
      `If you believe this was in error or would like to discuss custom onboarding, please reply to our team or book a demo at ${this.getWebsiteBaseUrl()}/contact.`,
    ].join('\n');

    const html = `<p>Hello,</p>
<p>Thank you for your interest in MONO-HR Early Access for <strong>${escapeHtml(companyName)}</strong>.</p>
<p>After reviewing your application, we are unable to approve workspace provisioning right now.</p>
<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>
<p>You can reach out or book a walkthrough anytime at <a href="${escapeHtml(this.getWebsiteBaseUrl())}/contact">${escapeHtml(this.getWebsiteBaseUrl())}/contact</a>.</p>`;

    await this.trySendPlatformEmail(to, subject, text, html);
  }

  // ==========================================================================
  // Platform Admin: Early Access Approval Queue
  // ==========================================================================

  private toEarlyAccessView(row: any): PlatformEarlyAccessRequestView {
    return {
      id: row.id,
      companyName: row.companyName,
      countryCode: row.countryCode,
      employeeCountBand: row.employeeCountBand ?? null,
      workEmail: row.workEmail,
      ownerName: row.ownerName,
      desiredSubdomain: row.desiredSubdomain,
      status: row.status as EarlyAccessStatus,
      marketingConsent: Boolean(row.marketingConsent),
      utmSource: row.utmSource ?? null,
      utmMedium: row.utmMedium ?? null,
      utmCampaign: row.utmCampaign ?? null,
      verifiedAt: row.verifiedAt ? new Date(row.verifiedAt).toISOString() : null,
      reviewedAt: row.reviewedAt ? new Date(row.reviewedAt).toISOString() : null,
      reviewedBy: row.reviewedBy ?? null,
      rejectionReason: row.rejectionReason ?? null,
      adminNotes: row.adminNotes ?? null,
      provisionedTenantId: row.provisionedTenantId ?? null,
      loginUrl: row.loginUrl ?? null,
      failureReason: row.failureReason ?? null,
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
    };
  }

  async listEarlyAccessRequests(query: {
    status?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PlatformEarlyAccessListResponse> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const where: any = {};

    const rawStatus = query.status?.trim();
    if (rawStatus && rawStatus !== 'all') {
      where.status = rawStatus as PendingSignupStatus;
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { companyName: { contains: search, mode: 'insensitive' } },
        { workEmail: { contains: search, mode: 'insensitive' } },
        { desiredSubdomain: { contains: search, mode: 'insensitive' } },
        { ownerName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total, grouped] = await Promise.all([
      this.prisma.unscoped.pendingSignup.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          companyName: true,
          countryCode: true,
          employeeCountBand: true,
          workEmail: true,
          ownerName: true,
          desiredSubdomain: true,
          status: true,
          marketingConsent: true,
          utmSource: true,
          utmMedium: true,
          utmCampaign: true,
          verifiedAt: true,
          reviewedAt: true,
          reviewedBy: true,
          rejectionReason: true,
          adminNotes: true,
          provisionedTenantId: true,
          loginUrl: true,
          failureReason: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.unscoped.pendingSignup.count({ where }),
      this.prisma.unscoped.pendingSignup.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    const counts: PlatformEarlyAccessCounts = {
      pendingApproval: 0,
      provisioned: 0,
      rejected: 0,
      unverified: 0,
      failed: 0,
    };

    for (const row of grouped) {
      const n = row._count?._all ?? 0;
      if (row.status === PendingSignupStatus.pending_approval) counts.pendingApproval += n;
      else if (row.status === PendingSignupStatus.provisioned) counts.provisioned += n;
      else if (row.status === PendingSignupStatus.rejected) counts.rejected += n;
      else if (row.status === PendingSignupStatus.pending) counts.unverified += n;
      else if (row.status === PendingSignupStatus.failed) counts.failed += n;
    }

    return {
      items: items.map((item) => this.toEarlyAccessView(item)),
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      counts,
    };
  }

  async approveEarlyAccessRequest(
    id: string,
    dto: ApproveEarlyAccessInput,
    actorUserId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<ApproveEarlyAccessResult> {
    const pending = await this.prisma.unscoped.pendingSignup.findUnique({
      where: { id },
    });

    if (!pending) {
      throw new NotFoundException({
        code: 'EARLY_ACCESS_NOT_FOUND',
        message: 'Early Access request not found.',
      });
    }

    if (pending.status === PendingSignupStatus.provisioned) {
      throw new ConflictException({
        code: 'ALREADY_APPROVED',
        message: 'This Early Access application has already been approved and provisioned.',
      });
    }

    if (pending.status === PendingSignupStatus.pending) {
      throw new BadRequestException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Applicant must verify their email address before admin approval.',
      });
    }

    if (
      pending.status !== PendingSignupStatus.pending_approval &&
      pending.status !== PendingSignupStatus.failed
    ) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot approve application in "${pending.status}" state.`,
      });
    }

    const existingTenant = await this.prisma.unscoped.tenant.findUnique({
      where: { subdomain: pending.desiredSubdomain },
      select: { id: true },
    });
    if (existingTenant) {
      throw new ConflictException({
        code: 'SUBDOMAIN_TAKEN',
        message: `Subdomain "${pending.desiredSubdomain}" is already used by an existing tenant.`,
      });
    }

    const policy = await this.resolveSignupPolicy();
    const trialDays =
      typeof dto.trialDays === 'number' && dto.trialDays >= 1
        ? Math.floor(dto.trialDays)
        : policy.earlyAccessPilotDays || DEFAULT_EARLY_ACCESS_PILOT_DAYS;
    const now = new Date();

    await this.prisma.unscoped.pendingSignup.update({
      where: { id: pending.id },
      data: {
        status: PendingSignupStatus.provisioning,
        failureReason: null,
      },
    });

    const provisioned = await this.executeProvisioningJob(
      pending,
      trialDays,
      now,
      meta?.ipAddress,
      meta?.userAgent,
    );

    const updated = await this.prisma.unscoped.pendingSignup.update({
      where: { id: pending.id },
      data: {
        reviewedAt: now,
        reviewedBy: actorUserId,
        adminNotes: dto.adminNotes?.trim() || null,
      },
    });

    const loginUrl = provisioned.loginUrl ?? this.buildLoginUrl(pending.desiredSubdomain);
    const welcomeEmailSent = await this.dispatchEarlyAccessApprovedEmail(
      pending.workEmail,
      pending.companyName,
      pending.desiredSubdomain,
      loginUrl,
      trialDays,
    );

    await this.platformAudit.log({
      userId: actorUserId,
      action: 'early_access.approved',
      module: 'signup',
      recordId: pending.id,
      tenantId: provisioned.tenantId ?? null,
      reason: `Approved Early Access application for ${pending.companyName} (${trialDays}-day pilot)`,
      newValue: {
        pendingSignupId: pending.id,
        tenantId: provisioned.tenantId,
        subdomain: pending.desiredSubdomain,
        trialDays,
        welcomeEmailSent,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return {
      request: this.toEarlyAccessView(updated),
      tenantId: provisioned.tenantId!,
      subdomain: provisioned.subdomain ?? pending.desiredSubdomain,
      loginUrl,
      trialDays,
      welcomeEmailSent,
    };
  }

  async rejectEarlyAccessRequest(
    id: string,
    dto: RejectEarlyAccessInput,
    actorUserId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformEarlyAccessRequestView> {
    const pending = await this.prisma.unscoped.pendingSignup.findUnique({
      where: { id },
    });

    if (!pending) {
      throw new NotFoundException({
        code: 'EARLY_ACCESS_NOT_FOUND',
        message: 'Early Access request not found.',
      });
    }

    if (pending.status === PendingSignupStatus.provisioned) {
      throw new ConflictException({
        code: 'ALREADY_PROVISIONED',
        message: 'Cannot reject an application that has already been provisioned.',
      });
    }

    if (pending.status === PendingSignupStatus.rejected) {
      throw new ConflictException({
        code: 'ALREADY_REJECTED',
        message: 'This application has already been rejected.',
      });
    }

    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException({
        code: 'REJECTION_REASON_REQUIRED',
        message: 'A rejection reason is required.',
      });
    }

    const now = new Date();
    const updated = await this.prisma.unscoped.pendingSignup.update({
      where: { id: pending.id },
      data: {
        status: PendingSignupStatus.rejected,
        rejectionReason: reason,
        adminNotes: dto.adminNotes?.trim() || null,
        reviewedAt: now,
        reviewedBy: actorUserId,
        passwordHash: null,
      },
    });

    await this.dispatchEarlyAccessRejectedEmail(
      pending.workEmail,
      pending.companyName,
      reason,
    );

    await this.platformAudit.log({
      userId: actorUserId,
      action: 'early_access.rejected',
      module: 'signup',
      recordId: pending.id,
      reason,
      newValue: {
        pendingSignupId: pending.id,
        companyName: pending.companyName,
        desiredSubdomain: pending.desiredSubdomain,
        rejectionReason: reason,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return this.toEarlyAccessView(updated);
  }
}
