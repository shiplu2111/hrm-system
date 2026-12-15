import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PlatformSettingCategory } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { FieldEncryptionService } from '../../crypto/field-encryption.service';
import { PrismaService } from '../../database/prisma.service';
import { MailService } from '../../settings/mail.service';
import { PlatformAuditService } from '../audit/platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import { TotpService } from './totp.service';

describe('PlatformAuthService.updateProfile', () => {
  let service: PlatformAuthService;
  let prismaMock: {
    unscoped: {
      platformUser: {
        findUnique: jest.Mock;
        update: jest.Mock;
      };
    };
  };
  let auditMock: { log: jest.Mock };

  beforeEach(async () => {
    const hash = await bcrypt.hash('MySecretPass1!', 4);
    prismaMock = {
      unscoped: {
        platformUser: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'owner-1',
            email: 'platform.owner@cmsnbd.com',
            firstName: 'Platform',
            lastName: 'Owner',
            passwordHash: hash,
            isActive: true,
            totpEnabled: true,
            roleId: 'role-owner',
            createdAt: new Date('2026-01-01T00:00:00Z'),
            lastLoginAt: null,
            role: {
              id: 'role-owner',
              name: 'Platform Owner',
              permissions: [{ module: 'platform', action: 'manage' }],
            },
          }),
          update: jest.fn().mockImplementation(async ({ data }) => ({
            id: 'owner-1',
            email: data.email ?? 'platform.owner@cmsnbd.com',
            firstName: data.firstName ?? 'Platform',
            lastName: data.lastName ?? 'Owner',
            isActive: true,
            totpEnabled: true,
            roleId: 'role-owner',
            createdAt: new Date('2026-01-01T00:00:00Z'),
            lastLoginAt: null,
            role: {
              id: 'role-owner',
              name: 'Platform Owner',
              permissions: [{ module: 'platform', action: 'manage' }],
            },
          })),
        },
      },
    };
    auditMock = { log: jest.fn().mockResolvedValue(undefined) };

    service = new PlatformAuthService(
      prismaMock as unknown as PrismaService,
      {} as JwtService,
      {} as TotpService,
      {} as FieldEncryptionService,
      auditMock as unknown as PlatformAuditService,
    );
  });

  it('requires valid currentPassword when changing login email', async () => {
    await expect(
      service.updateProfile('owner-1', { email: 'shiplujs2111@gmail.com' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateProfile('owner-1', {
        email: 'shiplujs2111@gmail.com',
        currentPassword: 'wrong-password',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate email when another platform user already holds it', async () => {
    prismaMock.unscoped.platformUser.findUnique
      .mockResolvedValueOnce(await prismaMock.unscoped.platformUser.findUnique())
      .mockResolvedValueOnce({ id: 'another-user' });

    await expect(
      service.updateProfile('owner-1', {
        email: 'taken@cmsnbd.com',
        currentPassword: 'MySecretPass1!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('updates lowercase email and logs audit entry when currentPassword matches', async () => {
    prismaMock.unscoped.platformUser.findUnique
      .mockResolvedValueOnce(await prismaMock.unscoped.platformUser.findUnique())
      .mockResolvedValueOnce(null);

    const updated = await service.updateProfile('owner-1', {
      email: 'ShipluJS2111@Gmail.com',
      firstName: 'Shiplu',
      currentPassword: 'MySecretPass1!',
    });

    expect(updated.email).toBe('shiplujs2111@gmail.com');
    expect(updated.firstName).toBe('Shiplu');
    expect(auditMock.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-1',
        action: 'update_profile',
        module: 'platform_auth',
      }),
    );
  });
});

describe('PlatformAuthService Email 2FA fallback', () => {
  it('sends a single-use 6-digit email OTP, verifies it, blocks reuse, and enforces cooldown', async () => {
    const encryption = new FieldEncryptionService();
    const jwt = new JwtService();
    const sendMail = jest.fn().mockResolvedValue({ messageId: '<otp-msg-1@monohr.io>' });

    const ownerRecord = {
      id: 'owner-1',
      email: 'shiplujs2111@gmail.com',
      firstName: 'Platform',
      lastName: 'Owner',
      passwordHash: 'hash',
      isActive: true,
      totpEnabled: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      roleId: 'role-owner',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      lastLoginAt: null,
      role: {
        id: 'role-owner',
        name: 'Platform Owner',
        permissions: [{ module: 'platform', action: 'manage' }],
      },
    };

    const prismaMock = {
      unscoped: {
        platformUser: {
          findUnique: jest.fn().mockResolvedValue(ownerRecord),
          update: jest.fn().mockResolvedValue(ownerRecord),
        },
        platformSetting: {
          findUnique: jest.fn().mockResolvedValue({
            category: PlatformSettingCategory.email,
            key: 'default',
            value: {
              provider: 'ses',
              host: 'email-smtp.ap-southeast-1.amazonaws.com',
              port: 587,
              secure: false,
              username: 'smtp-user',
              passwordEnc: encryption.encrypt('smtp-pass'),
              fromAddress: 'notifications@monohr.io',
              fromName: 'MonoHR Platform',
            },
          }),
        },
        platformSession: {
          create: jest.fn().mockResolvedValue({ id: 'sess-1' }),
        },
        platformLoginHistory: {
          create: jest.fn().mockResolvedValue({ id: 'hist-1' }),
        },
      },
    };
    const auditMock = { log: jest.fn().mockResolvedValue(undefined) };

    const service = new PlatformAuthService(
      prismaMock as unknown as PrismaService,
      jwt,
      new TotpService(),
      encryption,
      auditMock as unknown as PlatformAuditService,
      { sendMail } as unknown as MailService,
    );

    const mfaToken = await jwt.signAsync(
      { sub: 'owner-1', email: 'shiplujs2111@gmail.com', type: 'platform_mfa' },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? 'hrm_secret_jwt_access_super_secure_2026',
        expiresIn: '5m',
        audience: 'platform_mfa',
      },
    );

    const sent = await service.send2faEmailOtp({ mfaToken }, '127.0.0.1', 'jest');
    expect(sent.sent).toBe(true);
    expect(sent.maskedEmail).toBe('sh*****@gmail.com');
    expect(sendMail).toHaveBeenCalledTimes(1);

    // Cooldown prevents immediate resend
    await expect(service.send2faEmailOtp({ mfaToken })).rejects.toThrow(BadRequestException);

    const emailBody = sendMail.mock.calls[0][0].text as string;
    const match = emailBody.match(/Your 6-digit verification code:\s*(\d{6})/);
    expect(match).not.toBeNull();
    const otp = match![1];

    // Wrong code fails
    await expect(
      service.verify2fa({ mfaToken, totpCode: '000000', emailOtpToken: sent.emailOtpToken }),
    ).rejects.toThrow(UnauthorizedException);

    // Valid email OTP succeeds
    const authRes = await service.verify2fa({
      mfaToken,
      totpCode: otp,
      emailOtpToken: sent.emailOtpToken,
    });
    expect(authRes.accessToken).toBeDefined();
    expect(authRes.user.email).toBe('shiplujs2111@gmail.com');

    // Reusing the same OTP token is blocked
    await expect(
      service.verify2fa({ mfaToken, totpCode: otp, emailOtpToken: sent.emailOtpToken }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
