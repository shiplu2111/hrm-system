import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PlatformSettingCategory } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import type {
  PlatformLogin2faChallenge,
  PlatformLoginHistoryView,
  PlatformLoginResponse,
  PlatformLoginSuccess,
  PlatformSend2faEmailResponse,
  PlatformSessionView,
  PlatformTotpSetupView,
  PlatformUserView,
} from '@hrm/shared-types';
import { FieldEncryptionService } from '../../crypto/field-encryption.service';
import { PrismaService } from '../../database/prisma.service';
import { escapeHtml, MailService } from '../../settings/mail.service';
import { resolvePlatformEmailToDecryptedSmtp } from '../../settings/smtp-settings.utils';
import { PlatformAuditService } from '../audit/platform-audit.service';
import { PlatformLoginDto } from './dto/platform-login.dto';
import {
  PlatformChangePasswordDto,
  PlatformConfirm2faDto,
  PlatformUpdateProfileDto,
  SendPlatform2faEmailDto,
  Verify2faDto,
} from './dto/verify-2fa.dto';
import { TotpService } from './totp.service';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ACCESS_TOKEN_TTL = process.env.JWT_ACCESS_EXPIRY ?? '15m';
const EMAIL_OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const EMAIL_OTP_COOLDOWN_MS = 45 * 1000; // 45 seconds

function maskEmailAddress(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return '***';
  if (local.length <= 2) return `${local[0] ?? '*'}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(5, Math.max(2, local.length - 2)))}@${domain}`;
}

@Injectable()
export class PlatformAuthService {
  private readonly logger = new Logger(PlatformAuthService.name);
  private readonly jwtAccessSecret: string;
  private readonly jwtRefreshSecret: string;
  private readonly consumedEmailOtpJtis = new Map<string, number>();
  private readonly lastEmailOtpSentAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly totpService: TotpService,
    private readonly fieldEncryption: FieldEncryptionService,
    private readonly platformAudit: PlatformAuditService,
    @Optional() private readonly mailService?: MailService,
  ) {
    this.jwtAccessSecret =
      process.env.JWT_ACCESS_SECRET ?? 'hrm_secret_jwt_access_super_secure_2026';
    this.jwtRefreshSecret =
      process.env.JWT_REFRESH_SECRET ?? 'hrm_secret_jwt_refresh_super_secure_2026';
  }

  async login(
    dto: PlatformLoginDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PlatformLoginResponse> {
    const email = dto.email.trim().toLowerCase();

    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { email },
      include: {
        role: {
          include: {
            permissions: true,
          },
        },
      },
    });

    if (!user) {
      await this.recordLoginHistory(null, email, 'failed', 'User not found', ipAddress, userAgent);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (!user.isActive) {
      await this.recordLoginHistory(user.id, email, 'failed', 'Account inactive', ipAddress, userAgent);
      throw new ForbiddenException({
        code: 'ACCOUNT_INACTIVE',
        message: 'This platform staff account has been deactivated',
      });
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await this.recordLoginHistory(user.id, email, 'locked', 'Account locked', ipAddress, userAgent);
      throw new UnauthorizedException({
        code: 'ACCOUNT_LOCKED',
        message: 'Account temporarily locked due to multiple failed attempts. Please try again later.',
      });
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      await this.handleFailedAttempt(user, email, 'Invalid password', ipAddress, userAgent);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    // 2FA is mandatory for every platform user — no opt-out
    let secret = this.decryptSecret(user.totpSecretEncrypted);
    let setupRequired = false;

    if (!secret) {
      // First-time enrollment: generate and assign secret
      secret = this.totpService.generateSecret();
      await this.prisma.unscoped.platformUser.update({
        where: { id: user.id },
        data: {
          totpSecretEncrypted: this.fieldEncryption.encrypt(secret),
          totpEnabled: true,
        },
      });
      setupRequired = true;
    }

    // If TOTP code provided in the login body (1-step login flow)
    if (dto.totpCode) {
      const isValidTotp = this.totpService.verifyCode(secret, dto.totpCode);
      if (!isValidTotp) {
        await this.handleFailedAttempt(user, email, 'Invalid 2FA code', ipAddress, userAgent);
        throw new UnauthorizedException({
          code: 'INVALID_2FA_CODE',
          message: 'Invalid 2FA TOTP code',
        });
      }

      return this.issuePlatformAuthBundle(user, ipAddress, userAgent);
    }

    // 2-step challenge flow: return short-lived MFA challenge token
    const mfaToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        type: 'platform_mfa',
      },
      {
        secret: this.jwtAccessSecret,
        expiresIn: '5m',
        audience: 'platform_mfa',
      },
    );

    await this.recordLoginHistory(
      user.id,
      email,
      '2fa_challenge',
      '2FA challenge issued',
      ipAddress,
      userAgent,
    );

    const challenge: PlatformLogin2faChallenge = {
      requires2fa: true,
      mfaToken,
      ...(setupRequired
        ? {
          setupRequired: true,
          secret,
          qrUri: this.totpService.generateKeyUri(user.email, secret),
        }
        : {}),
    };

    return challenge;
  }

  async verify2fa(
    dto: Verify2faDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PlatformLoginSuccess> {
    let payload: { sub: string; email: string; type: string };
    try {
      payload = await this.jwtService.verifyAsync(dto.mfaToken, {
        secret: this.jwtAccessSecret,
        audience: 'platform_mfa',
      });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_TOKEN',
        message: 'MFA challenge session expired or invalid. Please sign in again.',
      });
    }

    if (payload.type !== 'platform_mfa' || !payload.sub) {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_TOKEN',
        message: 'Invalid MFA challenge token',
      });
    }

    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: payload.sub },
      include: {
        role: {
          include: {
            permissions: true,
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Platform staff user not found or deactivated',
      });
    }

    if (dto.emailOtpToken) {
      const otpValid = await this.verifyEmailOtpChallenge(
        user.id,
        dto.emailOtpToken,
        dto.totpCode,
      );
      if (!otpValid) {
        await this.handleFailedAttempt(
          user,
          user.email,
          'Invalid email 2FA code during verification',
          ipAddress,
          userAgent,
        );
        throw new UnauthorizedException({
          code: 'INVALID_2FA_CODE',
          message: 'Invalid or expired email verification code',
        });
      }

      await this.platformAudit.log({
        userId: user.id,
        action: 'verify_2fa_email_otp',
        module: 'platform_auth',
        ipAddress,
        userAgent,
      });

      return this.issuePlatformAuthBundle(user, ipAddress, userAgent);
    }

    const secret = this.decryptSecret(user.totpSecretEncrypted);
    if (!secret) {
      throw new InternalServerErrorException({
        code: 'TOTP_NOT_CONFIGURED',
        message: '2FA secret not found for user',
      });
    }

    const isValid = this.totpService.verifyCode(secret, dto.totpCode);
    if (!isValid) {
      await this.handleFailedAttempt(user, user.email, 'Invalid 2FA code during verification', ipAddress, userAgent);
      throw new UnauthorizedException({
        code: 'INVALID_2FA_CODE',
        message: 'Invalid 2FA code',
      });
    }

    return this.issuePlatformAuthBundle(user, ipAddress, userAgent);
  }

  async send2faEmailOtp(
    dto: SendPlatform2faEmailDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PlatformSend2faEmailResponse> {
    let mfaPayload: { sub: string; email: string; type: string };
    try {
      mfaPayload = await this.jwtService.verifyAsync(dto.mfaToken, {
        secret: this.jwtAccessSecret,
        audience: 'platform_mfa',
      });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_TOKEN',
        message: 'MFA challenge session expired or invalid. Please sign in again.',
      });
    }

    if (mfaPayload.type !== 'platform_mfa' || !mfaPayload.sub) {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_TOKEN',
        message: 'Invalid MFA challenge token',
      });
    }

    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: mfaPayload.sub },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Platform staff user not found or deactivated',
      });
    }

    const nowMs = Date.now();
    if (user.lockedUntil && user.lockedUntil.getTime() > nowMs) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_LOCKED',
        message: 'Account temporarily locked due to multiple failed attempts. Please try again later.',
      });
    }

    const lastSent = this.lastEmailOtpSentAt.get(user.id) ?? 0;
    const elapsedMs = nowMs - lastSent;
    if (elapsedMs < EMAIL_OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((EMAIL_OTP_COOLDOWN_MS - elapsedMs) / 1000);
      throw new BadRequestException({
        code: 'OTP_COOLDOWN',
        message: `Please wait ${waitSec}s before requesting another email verification code.`,
      });
    }

    const emailRow = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: 'default',
        },
      },
      select: { value: true },
    });

    const smtpSettings = resolvePlatformEmailToDecryptedSmtp(
      emailRow?.value,
      (enc) => this.fieldEncryption.decrypt(enc),
    );

    if (!smtpSettings || !this.mailService) {
      if (process.env.NODE_ENV === 'production') {
        throw new BadRequestException({
          code: 'SMTP_NOT_CONFIGURED',
          message:
            'Platform SMTP email is not configured on this server. Use your Authenticator App to verify.',
        });
      }
    }

    const otp = randomInt(100000, 1000000).toString();
    const jti = randomBytes(16).toString('hex');
    const otpHash = this.hashEmailOtp(user.id, jti, otp);

    const emailOtpToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        jti,
        otpHash,
        type: 'platform_email_otp',
      },
      {
        secret: this.jwtAccessSecret,
        expiresIn: `${EMAIL_OTP_TTL_SECONDS}s`,
        audience: 'platform_email_otp',
      },
    );

    const subject = 'Your MONO-HR Platform Super Admin 2FA Code';
    const text = [
      `Hello ${user.firstName || 'Platform Operator'},`,
      '',
      'You requested a backup 2FA verification code to sign in to the MONO-HR Platform Console.',
      '',
      `Your 6-digit verification code: ${otp}`,
      '',
      'This code expires in 10 minutes and can only be used once.',
      'If you did not request this login, please change your password immediately.',
    ].join('\n');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 14px; background: #ffffff;">
        <h2 style="margin: 0 0 8px 0; color: #0f172a; font-size: 18px;">Platform Super Admin Verification Code</h2>
        <p style="color: #475569; font-size: 14px; line-height: 1.5; margin: 0 0 18px 0;">
          Hi ${escapeHtml(user.firstName || 'Platform Operator')}, enter the 6-digit code below to complete your sign in to <strong>MONO-HR Platform Console</strong>.
        </p>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; text-align: center; margin-bottom: 18px;">
          <div style="font-size: 28px; font-weight: 800; letter-spacing: 0.3em; color: #0f172a; font-family: monospace;">${otp}</div>
          <div style="font-size: 12px; color: #64748b; margin-top: 6px;">Valid for 10 minutes · Single use</div>
        </div>
        <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; margin: 0;">
          If you did not attempt to sign in, ignore this email and review your account security immediately.
        </p>
      </div>
    `;

    if (smtpSettings && this.mailService) {
      await this.mailService.sendMail({
        settings: smtpSettings,
        to: user.email,
        subject,
        text,
        html,
      });
    } else {
      this.logger.log(`[DEV_PLATFORM_2FA_EMAIL_OTP] to=${user.email} code=${otp}`);
    }

    this.lastEmailOtpSentAt.set(user.id, nowMs);

    await this.platformAudit.log({
      userId: user.id,
      action: 'send_2fa_email_otp',
      module: 'platform_auth',
      ipAddress,
      userAgent,
    });

    return {
      sent: true,
      maskedEmail: maskEmailAddress(user.email),
      expiresInSeconds: EMAIL_OTP_TTL_SECONDS,
      emailOtpToken,
    };
  }

  private hashEmailOtp(userId: string, jti: string, code: string): string {
    return createHmac('sha256', this.jwtAccessSecret)
      .update(`${userId}:${jti}:${code}`)
      .digest('hex');
  }

  private async verifyEmailOtpChallenge(
    expectedUserId: string,
    emailOtpToken: string,
    code: string,
  ): Promise<boolean> {
    const normalized = code.trim();
    if (!/^\d{6}$/.test(normalized)) {
      return false;
    }

    const nowMs = Date.now();
    for (const [key, exp] of this.consumedEmailOtpJtis.entries()) {
      if (exp <= nowMs) this.consumedEmailOtpJtis.delete(key);
    }

    let otpPayload: { sub: string; jti: string; otpHash: string; type: string };
    try {
      otpPayload = await this.jwtService.verifyAsync(emailOtpToken, {
        secret: this.jwtAccessSecret,
        audience: 'platform_email_otp',
      });
    } catch {
      return false;
    }

    if (
      otpPayload.type !== 'platform_email_otp' ||
      otpPayload.sub !== expectedUserId ||
      !otpPayload.jti ||
      !otpPayload.otpHash
    ) {
      return false;
    }

    if (this.consumedEmailOtpJtis.has(otpPayload.jti)) {
      return false;
    }

    const expectedHex = this.hashEmailOtp(expectedUserId, otpPayload.jti, normalized);
    const actualBuf = Buffer.from(otpPayload.otpHash, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (
      actualBuf.length !== expectedBuf.length ||
      !timingSafeEqual(actualBuf, expectedBuf)
    ) {
      return false;
    }

    this.consumedEmailOtpJtis.set(
      otpPayload.jti,
      nowMs + EMAIL_OTP_TTL_SECONDS * 1000,
    );
    return true;
  }

  async refreshToken(
    rawRefreshToken: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PlatformLoginSuccess> {
    const tokenHash = this.hashToken(rawRefreshToken);

    const session = await this.prisma.unscoped.platformSession.findFirst({
      where: {
        refreshTokenHash: tokenHash,
        isRevoked: false,
        expiresAt: { gt: new Date() },
      },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: true,
              },
            },
          },
        },
      },
    });

    if (!session || !session.user || !session.user.isActive) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid or expired platform refresh token',
      });
    }

    // Revoke old session (refresh token rotation)
    await this.prisma.unscoped.platformSession.update({
      where: { id: session.id },
      data: { isRevoked: true },
    });

    return this.issuePlatformAuthBundle(session.user, ipAddress, userAgent);
  }

  async logout(userId: string, rawRefreshToken?: string, ipAddress?: string, userAgent?: string): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = this.hashToken(rawRefreshToken);
      await this.prisma.unscoped.platformSession.updateMany({
        where: { userId, refreshTokenHash: tokenHash },
        data: { isRevoked: true },
      });
    } else {
      await this.prisma.unscoped.platformSession.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true },
      });
    }

    await this.platformAudit.log({
      userId,
      action: 'logout',
      module: 'platform_auth',
      ipAddress,
      userAgent,
    });
  }

  async getProfile(userId: string): Promise<PlatformUserView> {
    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: {
            permissions: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Platform user not found',
      });
    }

    return this.toPlatformUserView(user);
  }

  async changePassword(
    userId: string,
    dto: PlatformChangePasswordDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ success: boolean }> {
    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Platform user not found',
      });
    }

    const isMatch = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new BadRequestException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password does not match',
      });
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.unscoped.platformUser.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash },
    });

    await this.platformAudit.log({
      userId,
      action: 'change_password',
      module: 'platform_auth',
      ipAddress,
      userAgent,
    });

    return { success: true };
  }

  async updateProfile(
    userId: string,
    dto: PlatformUpdateProfileDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PlatformUserView> {
    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: userId },
      include: {
        role: { include: { permissions: { select: { module: true, action: true } } } },
      },
    });
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Platform user not found',
      });
    }

    const nextEmail = dto.email ? dto.email.trim().toLowerCase() : undefined;
    const emailChanged = Boolean(nextEmail && nextEmail !== user.email.toLowerCase());

    if (emailChanged) {
      if (!dto.currentPassword) {
        throw new BadRequestException({
          code: 'CURRENT_PASSWORD_REQUIRED',
          message: 'Current password is required to change your login email.',
        });
      }
      const isMatch = await bcrypt.compare(dto.currentPassword, user.passwordHash);
      if (!isMatch) {
        throw new BadRequestException({
          code: 'INVALID_CURRENT_PASSWORD',
          message: 'Current password does not match.',
        });
      }

      const duplicate = await this.prisma.unscoped.platformUser.findUnique({
        where: { email: nextEmail },
        select: { id: true },
      });
      if (duplicate && duplicate.id !== userId) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_IN_USE',
          message: 'Another platform staff account already uses this email.',
        });
      }
    }

    const updated = await this.prisma.unscoped.platformUser.update({
      where: { id: userId },
      data: {
        ...(emailChanged && nextEmail ? { email: nextEmail } : {}),
        ...(dto.firstName ? { firstName: dto.firstName.trim() } : {}),
        ...(dto.lastName ? { lastName: dto.lastName.trim() } : {}),
      },
      include: {
        role: { include: { permissions: { select: { module: true, action: true } } } },
      },
    });

    await this.platformAudit.log({
      userId,
      action: 'update_profile',
      module: 'platform_auth',
      recordId: userId,
      oldValue: { email: user.email, firstName: user.firstName, lastName: user.lastName },
      newValue: { email: updated.email, firstName: updated.firstName, lastName: updated.lastName },
      ipAddress,
      userAgent,
    });

    return this.toPlatformUserView(updated);
  }

  async listSessions(
    userId: string,
    currentRefreshToken?: string,
  ): Promise<PlatformSessionView[]> {
    const currentHash = currentRefreshToken ? this.hashToken(currentRefreshToken) : null;
    const sessions = await this.prisma.unscoped.platformSession.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    return sessions.map((s) => ({
      id: s.id,
      userId: s.userId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      expiresAt: s.expiresAt.toISOString(),
      isRevoked: s.isRevoked,
      createdAt: s.createdAt.toISOString(),
      isCurrent: Boolean(currentHash && s.refreshTokenHash === currentHash),
    }));
  }

  async revokeSession(
    userId: string,
    sessionId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    const session = await this.prisma.unscoped.platformSession.findFirst({
      where: { id: sessionId, userId },
    });
    if (!session) {
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Platform session not found',
      });
    }

    await this.prisma.unscoped.platformSession.update({
      where: { id: sessionId },
      data: { isRevoked: true },
    });

    await this.platformAudit.log({
      userId,
      action: 'revoke_session',
      module: 'platform_auth',
      recordId: sessionId,
      ipAddress,
      userAgent,
    });
  }

  async revokeOtherSessions(
    userId: string,
    currentRefreshToken?: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    const currentHash = currentRefreshToken ? this.hashToken(currentRefreshToken) : null;

    if (currentHash) {
      await this.prisma.unscoped.platformSession.updateMany({
        where: {
          userId,
          isRevoked: false,
          refreshTokenHash: { not: currentHash },
        },
        data: { isRevoked: true },
      });
    } else {
      await this.prisma.unscoped.platformSession.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true },
      });
    }

    await this.platformAudit.log({
      userId,
      action: 'revoke_other_sessions',
      module: 'platform_auth',
      ipAddress,
      userAgent,
    });
  }

  async listLoginHistory(userId: string, limit = 40): Promise<PlatformLoginHistoryView[]> {
    const history = await this.prisma.unscoped.platformLoginHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return history.map((h) => ({
      id: h.id,
      userId: h.userId,
      email: h.email,
      status: h.status,
      failureReason: h.failureReason,
      ipAddress: h.ipAddress,
      userAgent: h.userAgent,
      createdAt: h.createdAt.toISOString(),
    }));
  }

  async setup2fa(userId: string): Promise<PlatformTotpSetupView> {
    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Platform user not found',
      });
    }

    const secret = this.totpService.generateSecret();
    const qrUri = this.totpService.generateKeyUri(user.email, secret);
    return { secret, qrUri };
  }

  async confirm2fa(
    userId: string,
    dto: PlatformConfirm2faDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ success: boolean }> {
    const user = await this.prisma.unscoped.platformUser.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Platform user not found',
      });
    }

    const isValid = this.totpService.verifyCode(dto.secret, dto.totpCode);
    if (!isValid) {
      throw new BadRequestException({
        code: 'INVALID_2FA_CODE',
        message: 'Invalid 2FA verification code',
      });
    }

    const encrypted = this.fieldEncryption.encrypt(dto.secret);
    await this.prisma.unscoped.platformUser.update({
      where: { id: userId },
      data: {
        totpSecretEncrypted: encrypted,
        totpEnabled: true,
      },
    });

    await this.platformAudit.log({
      userId,
      action: 'enroll_2fa',
      module: 'platform_auth',
      ipAddress,
      userAgent,
    });

    return { success: true };
  }

  private async issuePlatformAuthBundle(
    user: any,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PlatformLoginSuccess> {
    // Reset failed login attempts & update lastLoginAt
    await this.prisma.unscoped.platformUser.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const permissions = (user.role?.permissions ?? []).map((p: any) => ({
      module: p.module,
      action: p.action,
    }));

    // Issue platform JWT with audience "platform"
    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        role_id: user.roleId,
        role_name: user.role?.name ?? '',
        permissions,
      },
      {
        secret: this.jwtAccessSecret,
        expiresIn: ACCESS_TOKEN_TTL as any,
        audience: 'platform',
      },
    );

    // Issue rotating refresh token
    const rawRefreshToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await this.prisma.unscoped.platformSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: tokenHash,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
        expiresAt,
      },
    });

    await this.recordLoginHistory(
      user.id,
      user.email,
      'success',
      null,
      ipAddress,
      userAgent,
    );

    await this.platformAudit.log({
      userId: user.id,
      action: 'login',
      module: 'platform_auth',
      ipAddress,
      userAgent,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 900,
      user: this.toPlatformUserView(user),
    };
  }

  private toPlatformUserView(user: any): PlatformUserView {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roleId: user.roleId,
      roleName: user.role?.name ?? '',
      isActive: user.isActive,
      totpEnabled: user.totpEnabled,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
      permissions: (user.role?.permissions ?? []).map((p: any) => ({
        module: p.module,
        action: p.action,
      })),
    };
  }

  private async handleFailedAttempt(
    user: any,
    email: string,
    reason: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    const attempts = user.failedLoginAttempts + 1;
    let lockedUntil: Date | null = user.lockedUntil;

    if (attempts >= MAX_FAILED_ATTEMPTS) {
      lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
    }

    await this.prisma.unscoped.platformUser.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil,
      },
    });

    await this.recordLoginHistory(
      user.id,
      email,
      attempts >= MAX_FAILED_ATTEMPTS ? 'locked' : 'failed',
      reason,
      ipAddress,
      userAgent,
    );
  }

  private async recordLoginHistory(
    userId: string | null,
    email: string,
    status: string,
    failureReason: string | null,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    try {
      await this.prisma.unscoped.platformLoginHistory.create({
        data: {
          userId,
          email,
          status,
          failureReason,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        },
      });
    } catch (e) {
      this.logger.error(`Failed to record platform login history: ${e}`);
    }
  }

  private decryptSecret(encrypted: string | null): string | null {
    if (!encrypted) return null;
    try {
      return this.fieldEncryption.decrypt(encrypted);
    } catch {
      // In case of unencrypted plaintext (e.g. seed data)
      if (/^[A-Z2-7]{16,64}$/i.test(encrypted.trim())) {
        return encrypted.trim();
      }
      return null;
    }
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
