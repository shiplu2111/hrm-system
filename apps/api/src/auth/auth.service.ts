import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { randomInt, timingSafeEqual } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import {
  type Permission,
  PlatformSettingCategory,
  type RoleDataScope,
  TenantSettingCategory,
  type User,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { FieldEncryptionService } from '../crypto/field-encryption.service';
import { PrismaService } from '../database/prisma.service';
import { escapeHtml, MailService } from '../settings/mail.service';
import {
  type DecryptedSmtpSettings,
  resolvePlatformEmailToDecryptedSmtp,
} from '../settings/smtp-settings.utils';
import { AUTH_CONSTANTS, AUTH_ERROR_CODES, lockoutDurationMs } from './auth.constants';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
  AuthSessionView,
  PermissionClaim,
} from './auth.types';
import {
  generateRefreshTokenValue,
  generateTokenFamilyId,
  hashToken,
  parseDurationToMs,
  parseDurationToSeconds,
} from './auth.utils';
import type {
  ForgotPasswordResponse,
  ResetPasswordResponse,
  TenantMembershipView,
} from '@hrm/shared-types';
import type {
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
} from './dto/auth-swagger.dto';
import {
  assertPasswordMeetsPolicy,
  hashPassword,
} from './password-policy.utils';

type UserWithRole = User & {
  role: {
    name: string;
    dataScope: RoleDataScope;
    permissions: Permission[];
  };
};

export interface AuthTokenBundle {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthenticatedUser;
}

export interface RefreshContext {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessSecret: string;
  private readonly accessExpiry: string;
  private readonly refreshExpiryMs: number;
  private readonly accessExpiresInSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly fieldEncryption?: FieldEncryptionService,
    @Optional() private readonly auditService?: AuditService,
  ) {
    this.accessSecret =
      process.env.JWT_ACCESS_SECRET ||
      (process.env.NODE_ENV !== 'production'
        ? 'hrm_secret_jwt_access_super_secure_2026'
        : this.requireEnv('JWT_ACCESS_SECRET'));
    this.accessExpiry = process.env.JWT_ACCESS_EXPIRY ?? '15m';
    this.refreshExpiryMs = parseDurationToMs(
      process.env.JWT_REFRESH_EXPIRY ?? '30d',
    );
    this.accessExpiresInSeconds = parseDurationToSeconds(this.accessExpiry);
  }

  async login(dto: LoginDto, context: RefreshContext): Promise<AuthTokenBundle> {
    const user = await this.resolveUserForLogin(dto);

    if (!user.isActive) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.ACCOUNT_INACTIVE,
        message: 'Account is inactive',
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.ACCOUNT_LOCKED,
        message: 'Account is temporarily locked due to failed login attempts',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.recordFailedLogin(user.id, user.failedLoginAttempts);
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    if (user.tenantId) {
      const userTenant = await this.prisma.unscoped.tenant.findUnique({
        where: { id: user.tenantId },
      });
      if (!userTenant) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      this.assertTenantActive(userTenant.status, userTenant.suspensionMode);
    }

    await this.prisma.unscoped.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    return this.issueTokenBundle(user, context, generateTokenFamilyId());
  }

  async issueSsoSessionForEmail(
    tenantId: string,
    email: string,
    context: RefreshContext,
  ): Promise<AuthTokenBundle> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.unscoped.user.findFirst({
      where: {
        tenantId,
        email: normalizedEmail,
        isActive: true,
      },
      include: {
        role: {
          include: {
            permissions: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        message: `No active user found for SSO email "${normalizedEmail}" in this workspace.`,
      });
    }

    const userTenant = await this.prisma.unscoped.tenant.findUnique({
      where: { id: tenantId },
      select: { status: true, suspensionMode: true },
    });
    if (!userTenant) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
        message: 'Tenant not found',
      });
    }
    this.assertTenantActive(userTenant.status, userTenant.suspensionMode);

    await this.prisma.unscoped.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    return this.issueTokenBundle(user, context, generateTokenFamilyId());
  }

  async refresh(
    refreshToken: string,
    context: RefreshContext,
  ): Promise<AuthTokenBundle> {
    const tokenHash = hashToken(refreshToken);
    const storedToken = await this.prisma.unscoped.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            role: {
              include: { permissions: true },
            },
          },
        },
      },
    });

    if (!storedToken) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_REFRESH_TOKEN,
        message: 'Invalid refresh token',
      });
    }

    if (storedToken.revokedAt) {
      await this.revokeTokenFamily(storedToken.familyId);
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.REFRESH_TOKEN_REUSED,
        message: 'Refresh token has already been used',
      });
    }

    if (storedToken.expiresAt <= new Date()) {
      await this.revokeRefreshToken(storedToken.id);
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_REFRESH_TOKEN,
        message: 'Refresh token has expired',
      });
    }

    const user = storedToken.user;
    if (!user.isActive) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.ACCOUNT_INACTIVE,
        message: 'Account is inactive',
      });
    }

    if (user.tenantId) {
      const tenant = await this.prisma.unscoped.tenant.findUnique({
        where: { id: user.tenantId },
      });
      if (!tenant) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      this.assertTenantActive(tenant.status, tenant.suspensionMode);
    }

    await this.revokeRefreshToken(storedToken.id);

    return this.issueTokenBundle(user, context, storedToken.familyId);
  }

  async listSessions(
    userId: string,
    currentRefreshToken?: string,
  ): Promise<AuthSessionView[]> {
    const currentHash = currentRefreshToken
      ? hashToken(currentRefreshToken)
      : null;
    const rows = await this.prisma.unscoped.refreshToken.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      userAgent: row.userAgent,
      ipAddress: row.ipAddress,
      isCurrent: currentHash ? row.tokenHash === currentHash : false,
      isRevoked: row.revokedAt !== null,
      isExpired: row.expiresAt <= new Date(),
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const row = await this.prisma.unscoped.refreshToken.findFirst({
      where: { id: sessionId, userId },
    });
    if (!row) {
      throw new NotFoundException({
        code: AUTH_ERROR_CODES.SESSION_NOT_FOUND,
        message: 'Session not found',
      });
    }
    if (!row.revokedAt) {
      await this.revokeRefreshToken(row.id);
    }
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = hashToken(refreshToken);
    const stored = await this.prisma.unscoped.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (stored && !stored.revokedAt) {
      await this.revokeRefreshToken(stored.id);
    }
  }

  async logoutAll(userId: string, exceptRefreshToken?: string): Promise<number> {
    const exceptHash = exceptRefreshToken
      ? hashToken(exceptRefreshToken)
      : undefined;
    const result = await this.prisma.unscoped.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptHash ? { NOT: { tokenHash: exceptHash } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async listAccessibleTenants(
    user: AuthenticatedUser,
  ): Promise<TenantMembershipView[]> {
    const currentUser = await this.prisma.unscoped.user.findUnique({
      where: { id: user.id },
      select: { email: true, tenantId: true },
    });
    if (!currentUser?.email) {
      return [];
    }

    const normalizedEmail = currentUser.email.trim().toLowerCase();
    const memberships = await this.prisma.unscoped.user.findMany({
      where: {
        email: normalizedEmail,
        isActive: true,
        tenantId: { not: null },
        tenant: { status: 'active' },
      },
      include: {
        role: true,
        tenant: true,
      },
      orderBy: { tenant: { name: 'asc' } },
    });

    const logoUrls = await Promise.all(
      memberships.map((row) =>
        row.tenantId ? this.resolveTenantLogoUrl(row.tenantId) : null,
      ),
    );

    return memberships.map((row, index) => ({
      tenantId: row.tenantId!,
      tenantName: row.tenant!.name,
      subdomain: row.tenant!.subdomain,
      logoUrl: logoUrls[index] ?? null,
      roleName: row.role.name,
      isCurrent: row.tenantId === currentUser.tenantId,
    }));
  }

  async switchTenant(
    currentUser: AuthenticatedUser,
    tenantId: string,
    refreshToken: string,
    context: RefreshContext,
  ): Promise<AuthTokenBundle> {
    const sessionUser = await this.prisma.unscoped.user.findUnique({
      where: { id: currentUser.id },
      include: { role: { include: { permissions: true } } },
    });
    if (!sessionUser) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        message: 'User not found',
      });
    }

    if (sessionUser.tenantId === tenantId) {
      await this.logout(refreshToken);
      return this.issueTokenBundle(sessionUser, context, generateTokenFamilyId());
    }

    const normalizedEmail = sessionUser.email.trim().toLowerCase();
    const targetUser = await this.prisma.unscoped.user.findFirst({
      where: {
        email: normalizedEmail,
        tenantId,
        isActive: true,
        tenant: { status: 'active' },
      },
      include: {
        role: { include: { permissions: true } },
        tenant: true,
      },
    });

    if (!targetUser) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.TENANT_ACCESS_DENIED,
        message: 'You do not have access to this organization',
      });
    }

    await this.logout(refreshToken);

    return this.issueTokenBundle(targetUser, context, generateTokenFamilyId());
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    context: RefreshContext,
  ): Promise<AuthTokenBundle> {
    assertPasswordMeetsPolicy(newPassword);

    const user = await this.prisma.unscoped.user.findUnique({
      where: { id: userId },
      include: {
        role: { include: { permissions: true } },
      },
    });
    if (!user) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        message: 'User not found',
      });
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Current password is incorrect',
      });
    }

    const samePassword = await bcrypt.compare(newPassword, user.passwordHash);
    if (samePassword) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.WEAK_PASSWORD,
        message: 'New password must differ from the current password',
      });
    }

    const passwordHash = await hashPassword(newPassword);
    const updated = await this.prisma.unscoped.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        mustChangePassword: false,
      },
      include: {
        role: { include: { permissions: true } },
      },
    });

    await this.logoutAll(userId);

    return this.issueTokenBundle(updated, context, generateTokenFamilyId());
  }

  /**
   * Sends a single-use password reset link and 6-digit code to an active tenant user.
   * Always returns a generic confirmation so attackers cannot enumerate valid emails.
   */
  async requestPasswordReset(
    dto: ForgotPasswordDto,
    context: RefreshContext,
  ): Promise<ForgotPasswordResponse> {
    const expiresInSeconds = Math.floor(AUTH_CONSTANTS.PASSWORD_RESET_TTL_MS / 1000);
    const genericResponse: ForgotPasswordResponse = {
      sent: true,
      expiresInSeconds,
      message:
        'If an account matches that email in this workspace, we have sent a password reset link and 6-digit verification code.',
    };

    const user = await this.resolveUserForPasswordReset(dto);
    if (!user || !user.isActive || !user.tenantId) {
      return genericResponse;
    }

    const tenant = await this.prisma.unscoped.tenant.findUnique({
      where: { id: user.tenantId },
      select: { id: true, name: true, subdomain: true, status: true, suspensionMode: true },
    });
    if (!tenant) {
      return genericResponse;
    }
    try {
      this.assertTenantActive(tenant.status, tenant.suspensionMode);
    } catch {
      return genericResponse;
    }

    const recentToken = await this.prisma.unscoped.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (
      recentToken &&
      Date.now() - recentToken.createdAt.getTime() < AUTH_CONSTANTS.PASSWORD_RESET_COOLDOWN_MS
    ) {
      return genericResponse;
    }

    const rawToken = generateRefreshTokenValue();
    const otpCode = String(randomInt(100_000, 1_000_000));
    const expiresAt = new Date(Date.now() + AUTH_CONSTANTS.PASSWORD_RESET_TTL_MS);

    await this.prisma.unscoped.$transaction([
      this.prisma.unscoped.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.unscoped.passwordResetToken.create({
        data: {
          tenantId: user.tenantId,
          userId: user.id,
          tokenHash: hashToken(rawToken),
          otpHash: hashToken(`${user.id}:${otpCode}`),
          expiresAt,
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
      }),
    ]);

    const resetUrl = await this.buildTenantResetUrl(
      tenant,
      rawToken,
      dto.customDomain,
    );

    const smtp = await this.resolveSmtpForTenantOrPlatform(user.tenantId);
    if (smtp && this.mailService) {
      const safeTenantName = tenant.name.replace(/[\r\n]/g, ' ').trim();
      const expiryMinutes = Math.round(expiresInSeconds / 60);
      try {
        await this.mailService.sendMail({
          settings: smtp,
          to: user.email,
          subject: `${safeTenantName} — Password Reset Request`,
          text: [
            `Hello,`,
            ``,
            `We received a request to reset the password for your ${safeTenantName} account (${user.email}).`,
            ``,
            `Option 1 — Reset via link:`,
            resetUrl,
            ``,
            `Option 2 — 6-digit verification code:`,
            otpCode,
            ``,
            `This link and code expire in ${expiryMinutes} minutes and can only be used once.`,
            `If you did not request this password reset, you can safely ignore this email.`,
          ].join('\n'),
          html: [
            `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">`,
            `<h2 style="margin: 0 0 12px; font-size: 20px;">Reset your ${escapeHtml(safeTenantName)} password</h2>`,
            `<p style="color: #475569; line-height: 1.5;">We received a password reset request for <strong>${escapeHtml(user.email)}</strong>.</p>`,
            `<p style="margin: 20px 0;"><a href="${escapeHtml(resetUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 10px; font-weight: 600;">Reset Password</a></p>`,
            `<p style="color: #475569; margin: 16px 0 6px;">Or enter this 6-digit verification code on the portal screen:</p>`,
            `<div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 26px; font-weight: 700; letter-spacing: 6px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; display: inline-block; color: #0f172a;">${escapeHtml(otpCode)}</div>`,
            `<p style="color: #64748b; font-size: 13px; margin-top: 20px;">This link and verification code expire in ${expiryMinutes} minutes and work once. If you didn't request this reset, no changes were made to your account.</p>`,
            `</div>`,
          ].join(''),
        });
      } catch (err) {
        this.logger.warn(
          `[PASSWORD_RESET_EMAIL_FAILED] userId=${user.id} err=${err instanceof Error ? err.message : 'unknown'}`,
        );
      }
    } else {
      this.logger.warn(
        `[PASSWORD_RESET_NO_SMTP] SMTP not configured; reset email skipped for userId=${user.id}`,
      );
    }

    if (this.auditService) {
      await this.auditService.log({
        tenantId: user.tenantId,
        userId: user.id,
        action: 'create',
        module: 'auth',
        recordId: user.id,
        newValue: { event: 'password_reset_requested' },
        ipAddress: context.ipAddress,
        device: context.userAgent,
      });
    }

    return genericResponse;
  }

  /**
   * Completes a password reset via either single-use reset token (`?token=...`)
   * or email + 6-digit verification code within the tenant scope.
   */
  async resetPassword(
    dto: ResetPasswordDto,
    context: RefreshContext,
  ): Promise<ResetPasswordResponse> {
    assertPasswordMeetsPolicy(dto.newPassword);

    const trimmedToken = dto.token?.trim();
    const trimmedCode = dto.code?.trim();
    if (!trimmedToken && (!trimmedCode || !dto.email?.trim())) {
      throw new BadRequestException({
        code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
        message: 'Provide either a reset token link or both email and verification code.',
      });
    }

    const userInclude = {
      role: { include: { permissions: true } },
    } as const;

    let resetRecord = null;

    if (trimmedToken) {
      resetRecord = await this.prisma.unscoped.passwordResetToken.findUnique({
        where: { tokenHash: hashToken(trimmedToken) },
        include: { user: { include: userInclude } },
      });
      if (!resetRecord || resetRecord.usedAt !== null) {
        throw new BadRequestException({
          code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
          message: 'This password reset link is invalid or has already been used.',
        });
      }
    } else if (trimmedCode && dto.email) {
      const targetUser = await this.resolveUserForPasswordReset({
        email: dto.email,
        tenantSubdomain: dto.tenantSubdomain,
        tenantId: dto.tenantId,
        customDomain: dto.customDomain,
      });
      if (!targetUser) {
        throw new BadRequestException({
          code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
          message: 'Invalid verification code or email.',
        });
      }

      const candidate = await this.prisma.unscoped.passwordResetToken.findFirst({
        where: {
          userId: targetUser.id,
          usedAt: null,
        },
        orderBy: { createdAt: 'desc' },
        include: { user: { include: userInclude } },
      });
      if (!candidate) {
        throw new BadRequestException({
          code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
          message: 'Invalid or already used verification code.',
        });
      }

      if (candidate.expiresAt <= new Date()) {
        throw new BadRequestException({
          code: AUTH_ERROR_CODES.RESET_TOKEN_EXPIRED,
          message: 'This verification code has expired. Please request a new one.',
        });
      }

      const providedHash = Buffer.from(
        hashToken(`${targetUser.id}:${trimmedCode}`),
        'utf8',
      );
      const expectedHash = Buffer.from(candidate.otpHash, 'utf8');
      const matches =
        providedHash.length === expectedHash.length &&
        timingSafeEqual(providedHash, expectedHash);

      if (!matches) {
        const nextAttempts = candidate.attempts + 1;
        const exhausted = nextAttempts >= AUTH_CONSTANTS.PASSWORD_RESET_MAX_ATTEMPTS;
        await this.prisma.unscoped.passwordResetToken.update({
          where: { id: candidate.id },
          data: {
            attempts: nextAttempts,
            ...(exhausted ? { usedAt: new Date() } : {}),
          },
        });
        throw new BadRequestException({
          code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
          message: exhausted
            ? 'Too many invalid attempts. Please request a new password reset code.'
            : 'Invalid verification code.',
        });
      }

      resetRecord = candidate;
    }

    if (!resetRecord || resetRecord.usedAt !== null) {
      throw new BadRequestException({
        code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
        message: 'Invalid or already used password reset token.',
      });
    }

    if (resetRecord.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: AUTH_ERROR_CODES.RESET_TOKEN_EXPIRED,
        message: 'This password reset link has expired. Please request a new one.',
      });
    }

    const user = resetRecord.user;
    if (!user.isActive) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.ACCOUNT_INACTIVE,
        message: 'Account is inactive',
      });
    }

    if (user.tenantId) {
      const tenant = await this.prisma.unscoped.tenant.findUnique({
        where: { id: user.tenantId },
      });
      if (!tenant) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      this.assertTenantActive(tenant.status, tenant.suspensionMode);
    }

    const samePassword = await bcrypt.compare(dto.newPassword, user.passwordHash);
    if (samePassword) {
      throw new BadRequestException({
        code: AUTH_ERROR_CODES.WEAK_PASSWORD,
        message: 'New password must differ from your current password.',
      });
    }

    const passwordHash = await hashPassword(dto.newPassword);
    await this.prisma.unscoped.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: resetRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException({
          code: AUTH_ERROR_CODES.INVALID_RESET_TOKEN,
          message: 'This password reset link or code has already been used.',
        });
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          mustChangePassword: false,
        },
      });
    });

    await this.logoutAll(user.id);

    if (this.auditService) {
      await this.auditService.log({
        tenantId: user.tenantId ?? null,
        userId: user.id,
        action: 'update',
        module: 'auth',
        recordId: user.id,
        newValue: { event: 'password_reset_completed' },
        ipAddress: context.ipAddress,
        device: context.userAgent,
      });
    }

    return {
      reset: true,
      message: 'Your password has been reset successfully. You can now sign in.',
    };
  }

  buildAuthenticatedUser(user: UserWithRole): AuthenticatedUser {
    return {
      id: user.id,
      tenantId: user.tenantId,
      roleId: user.roleId,
      roleName: user.role.name,
      employeeId: user.employeeId,
      email: user.email,
      permissions: this.toPermissionClaims(user.role.permissions),
      dataScope: user.role.dataScope,
      mustChangePassword: user.mustChangePassword,
    };
  }

  private async issueTokenBundle(
    user: UserWithRole,
    context: RefreshContext,
    familyId: string,
  ): Promise<AuthTokenBundle> {
    const authenticatedUser = this.buildAuthenticatedUser(user);
    const accessToken = await this.signAccessToken(authenticatedUser);
    const refreshToken = generateRefreshTokenValue();
    const expiresAt = new Date(Date.now() + this.refreshExpiryMs);

    await this.prisma.unscoped.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt,
        userAgent: context.userAgent,
        ipAddress: context.ipAddress,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessExpiresInSeconds,
      user: authenticatedUser,
    };
  }

  private async signAccessToken(user: AuthenticatedUser): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      tenant_id: user.tenantId,
      role_id: user.roleId,
      role_name: user.roleName,
      employee_id: user.employeeId,
      permissions: user.permissions,
      ...(user.dataScope ? { data_scope: user.dataScope } : {}),
      ...(user.mustChangePassword ? { must_change_password: true } : {}),
    };

    return this.jwtService.signAsync(
      { ...payload },
      {
        secret: this.accessSecret,
        expiresIn: this.accessExpiresInSeconds,
      },
    );
  }

  private async resolveUserForLogin(dto: LoginDto): Promise<UserWithRole> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const roleInclude = {
      role: { include: { permissions: true } },
    } as const;

    if (dto.tenantSubdomain || dto.tenantId || dto.customDomain) {
      const tenant = await this.resolveTenantOrThrow(
        dto.tenantSubdomain,
        dto.tenantId,
        dto.customDomain,
      );
      this.assertTenantActive(tenant.status, tenant.suspensionMode);

      const user = await this.prisma.unscoped.user.findFirst({
        where: {
          email: normalizedEmail,
          tenantId: tenant.id,
        },
        include: roleInclude,
      });

      if (!user) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
          message: 'Invalid email or password',
        });
      }

      return user;
    }

    const matches = await this.prisma.unscoped.user.findMany({
      where: { email: normalizedEmail },
      include: roleInclude,
    });

    if (matches.length === 0) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    if (matches.length > 1) {
      throw new UnauthorizedException({
        code: 'TENANT_SELECTION_REQUIRED',
        message:
          'Multiple accounts found for this email — provide tenantSubdomain or tenantId',
      });
    }

    return matches[0];
  }

  private async resolveUserForPasswordReset(dto: {
    email: string;
    tenantSubdomain?: string;
    tenantId?: string;
    customDomain?: string;
  }): Promise<User | null> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    if (dto.tenantSubdomain || dto.tenantId || dto.customDomain) {
      let tenant = null;
      try {
        tenant = await this.resolveTenant(
          dto.tenantSubdomain,
          dto.tenantId,
          dto.customDomain,
        );
      } catch {
        return null;
      }
      if (!tenant) return null;

      return this.prisma.unscoped.user.findFirst({
        where: {
          email: normalizedEmail,
          tenantId: tenant.id,
        },
      });
    }

    const matches = await this.prisma.unscoped.user.findMany({
      where: {
        email: normalizedEmail,
        tenantId: { not: null },
      },
      take: 2,
    });

    if (matches.length > 1) {
      throw new UnauthorizedException({
        code: 'TENANT_SELECTION_REQUIRED',
        message:
          'Multiple accounts found for this email — provide tenantSubdomain or tenantId',
      });
    }

    return matches[0] ?? null;
  }

  private async buildTenantResetUrl(
    tenant: { id: string; subdomain: string },
    rawToken: string,
    requestedCustomDomain?: string,
  ): Promise<string> {
    const encodedToken = encodeURIComponent(rawToken);
    if (requestedCustomDomain) {
      const normalized = requestedCustomDomain.trim().toLowerCase();
      const verifiedDomain = await (this.prisma.unscoped as any).tenantCustomDomain?.findFirst?.({
        where: {
          tenantId: tenant.id,
          domain: normalized,
          status: 'active',
        },
      });
      if (verifiedDomain) {
        return `https://${normalized}/reset-password?token=${encodedToken}`;
      }
    }

    const rawBase =
      process.env.WEBSITE_URL ||
      process.env.APP_PORTAL_URL ||
      process.env.NEXT_PUBLIC_PORTAL_URL ||
      process.env.ADMIN_URL ||
      'http://localhost:5174';

    try {
      const parsed = new URL(rawBase);
      const host = parsed.hostname.toLowerCase();
      if (
        process.env.NODE_ENV !== 'production' ||
        host === 'localhost' ||
        host === '127.0.0.1'
      ) {
        return `http://localhost:5174/reset-password?token=${encodedToken}&tenant=${encodeURIComponent(tenant.subdomain)}`;
      }
      const rootDomain = host.replace(/^www\./, '');
      return `${parsed.protocol}//${tenant.subdomain}.${rootDomain}/reset-password?token=${encodedToken}`;
    } catch {
      return `http://localhost:5174/reset-password?token=${encodedToken}&tenant=${encodeURIComponent(tenant.subdomain)}`;
    }
  }

  private async resolveSmtpForTenantOrPlatform(
    tenantId: string,
  ): Promise<DecryptedSmtpSettings | null> {
    if (!this.fieldEncryption) return null;

    const tenantSmtpRows = await this.prisma.unscoped.tenantSetting.findMany({
      where: {
        tenantId,
        category: TenantSettingCategory.smtp,
      },
      orderBy: { updatedAt: 'desc' },
      take: 1,
    });
    const rawTenant = tenantSmtpRows[0]?.value;
    if (rawTenant && typeof rawTenant === 'object') {
      const r = rawTenant as Record<string, unknown>;
      const host = String(r.host ?? '').trim();
      const fromAddress = String(r.fromAddress ?? '').trim();
      const passwordEnc = r.passwordEnc ? String(r.passwordEnc) : null;
      if (host && fromAddress && passwordEnc) {
        return {
          host,
          port: Number(r.port ?? 587) || 587,
          username: String(r.username ?? '').trim(),
          password: this.fieldEncryption.decrypt(passwordEnc),
          fromAddress,
          fromName: String(r.fromName ?? '').trim() || 'MONO-HR',
          useTls: Boolean(r.useTls ?? true),
        };
      }
    }

    const platformRow = await this.prisma.unscoped.platformSetting?.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: 'default',
        },
      },
      select: { value: true },
    });
    if (!platformRow) return null;

    return resolvePlatformEmailToDecryptedSmtp(
      platformRow.value,
      (enc) => this.fieldEncryption!.decrypt(enc),
    );
  }

  private async resolveTenantOrThrow(
    tenantSubdomain?: string,
    tenantId?: string,
    customDomain?: string,
  ) {
    const tenant = await this.resolveTenant(tenantSubdomain, tenantId, customDomain);
    if (!tenant) {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
        message: 'Tenant not found',
      });
    }
    return tenant;
  }

  private async resolveTenant(
    tenantSubdomain?: string,
    tenantId?: string,
    customDomain?: string,
  ) {
    if (customDomain) {
      const normalizedDomain = customDomain.trim().toLowerCase();
      const domainRecord = await (this.prisma.unscoped as any).tenantCustomDomain.findFirst({
        where: {
          domain: normalizedDomain,
          status: 'active',
        },
        include: { tenant: true },
      });
      if (!domainRecord || !domainRecord.tenant) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
          message: `Custom domain '${customDomain}' is not registered or not active`,
        });
      }
      return domainRecord.tenant;
    }

    if (tenantSubdomain) {
      const tenant = await this.prisma.unscoped.tenant.findUnique({
        where: { subdomain: tenantSubdomain },
      });
      if (!tenant) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      return tenant;
    }

    if (tenantId) {
      const tenant = await this.prisma.unscoped.tenant.findUnique({
        where: { id: tenantId },
      });
      if (!tenant) {
        throw new UnauthorizedException({
          code: AUTH_ERROR_CODES.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      return tenant;
    }

    return null;
  }

  private async recordFailedLogin(
    userId: string,
    currentAttempts: number,
  ): Promise<void> {
    const nextAttempts = currentAttempts + 1;
    const lockMs = lockoutDurationMs(nextAttempts);

    await this.prisma.unscoped.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil:
          lockMs > 0 ? new Date(Date.now() + lockMs) : null,
      },
    });
  }

  private assertTenantActive(
    status: string,
    suspensionMode?: string | null,
  ): void {
    if (status === 'suspended' && suspensionMode === 'fully_blocked') {
      throw new UnauthorizedException({
        code: AUTH_ERROR_CODES.TENANT_SUSPENDED,
        message: 'Tenant workspace is fully suspended. Access is blocked.',
      });
    }

    if (
      status === 'cancelled' ||
      status === 'pending_deletion' ||
      status === 'deleted'
    ) {
      throw new UnauthorizedException({
        code: 'TENANT_INACTIVE',
        message: 'Tenant workspace is cancelled or inactive',
      });
    }
  }

  private async revokeRefreshToken(tokenId: string): Promise<void> {
    await this.prisma.unscoped.refreshToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });
  }

  private async revokeTokenFamily(familyId: string): Promise<void> {
    await this.prisma.unscoped.refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  private async resolveTenantLogoUrl(tenantId: string): Promise<string | null> {
    const setting = await this.prisma.unscoped.tenantSetting.findFirst({
      where: {
        tenantId,
        category: 'branding',
        key: 'default',
      },
    });
    if (!setting?.value || typeof setting.value !== 'object') {
      return null;
    }
    const value = setting.value as Record<string, unknown>;
    return typeof value.logoUrl === 'string' ? value.logoUrl : null;
  }

  private toPermissionClaims(permissions: Permission[]): PermissionClaim[] {
    return permissions.map((permission) => ({
      module: permission.module,
      action: permission.action,
    }));
  }

  private requireEnv(name: string): string {
    const value = process.env[name];
    if (!value) {
      throw new Error(`${name} is not configured`);
    }
    return value;
  }
}
