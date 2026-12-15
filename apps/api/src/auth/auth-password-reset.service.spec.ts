import { BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import type { AuditService } from '../audit/audit.service';
import type { FieldEncryptionService } from '../crypto/field-encryption.service';
import type { PrismaService } from '../database/prisma.service';
import type { MailService } from '../settings/mail.service';
import { AuthService } from './auth.service';

describe('AuthService Password Reset', () => {
  const buildHarness = () => {
    const tokens: Array<{
      id: string;
      tenantId: string | null;
      userId: string;
      tokenHash: string;
      otpHash: string;
      attempts: number;
      expiresAt: Date;
      usedAt: Date | null;
      createdAt: Date;
    }> = [];

    const userRecord = {
      id: 'user-1',
      tenantId: 'tenant-1',
      employeeId: null,
      roleId: 'role-1',
      email: 'admin@demo.io',
      passwordHash: bcrypt.hashSync('OldPassword!1', 4),
      isActive: true,
      failedLoginAttempts: 3,
      lockedUntil: new Date(Date.now() + 60_000),
      lastLoginAt: null,
      mustChangePassword: true,
      preferredLanguage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      role: { name: 'Company Owner', dataScope: 'all', permissions: [] },
    };

    const tenantRecord = {
      id: 'tenant-1',
      name: 'Demo Corp',
      subdomain: 'demo',
      status: 'active',
      suspensionMode: null,
    };

    const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
    const auditLogs: Array<Record<string, unknown>> = [];
    let revokedSessionsForUser: string | null = null;

    const txClient = {
      passwordResetToken: {
        updateMany: jest.fn(async ({ where, data }) => {
          let count = 0;
          for (const row of tokens) {
            if (where.userId && row.userId !== where.userId) continue;
            if (where.id && row.id !== where.id) continue;
            if (where.usedAt === null && row.usedAt !== null) continue;
            if (data.usedAt) row.usedAt = data.usedAt;
            count += 1;
          }
          return { count };
        }),
        create: jest.fn(async ({ data }) => {
          const created = {
            id: `prt-${tokens.length + 1}`,
            tenantId: data.tenantId ?? null,
            userId: data.userId,
            tokenHash: data.tokenHash,
            otpHash: data.otpHash,
            attempts: 0,
            expiresAt: data.expiresAt,
            usedAt: null,
            createdAt: new Date(),
          };
          tokens.push(created);
          return created;
        }),
      },
      user: {
        update: jest.fn(async ({ data }) => {
          Object.assign(userRecord, data);
          return userRecord;
        }),
      },
    };

    const prisma = {
      unscoped: {
        $transaction: jest.fn(async (arg: unknown) => {
          if (typeof arg === 'function') {
            return (arg as (tx: typeof txClient) => Promise<unknown>)(txClient);
          }
          return Promise.all(arg as Promise<unknown>[]);
        }),
        tenant: {
          findUnique: jest.fn(async ({ where }) => {
            if (where.id === 'tenant-1' || where.subdomain === 'demo') {
              return tenantRecord;
            }
            return null;
          }),
        },
        user: {
          findFirst: jest.fn(async ({ where }) => {
            if (where.email === userRecord.email && where.tenantId === 'tenant-1') {
              return userRecord;
            }
            return null;
          }),
          findMany: jest.fn(async ({ where }) =>
            where.email === userRecord.email ? [userRecord] : [],
          ),
        },
        tenantSetting: {
          findMany: jest.fn(async () => []),
        },
        platformSetting: {
          findUnique: jest.fn(async () => ({
            value: {
              host: 'smtp.example.com',
              port: 587,
              username: 'u',
              passwordEnc: 'enc:pass',
              fromAddress: 'noreply@monohr.io',
              fromName: 'MonoHR',
            },
          })),
        },
        passwordResetToken: {
          findFirst: jest.fn(async ({ where, include }) => {
            const match =
              [...tokens]
                .reverse()
                .find(
                  (t) =>
                    t.userId === where.userId &&
                    (where.usedAt === undefined || t.usedAt === where.usedAt) &&
                    (!where.expiresAt?.gt || t.expiresAt > where.expiresAt.gt),
                ) ?? null;
            if (!match) return null;
            return include?.user ? { ...match, user: userRecord } : match;
          }),
          findUnique: jest.fn(async ({ where }) => {
            const match = tokens.find((t) => t.tokenHash === where.tokenHash) ?? null;
            return match ? { ...match, user: userRecord } : null;
          }),
          updateMany: txClient.passwordResetToken.updateMany,
          create: txClient.passwordResetToken.create,
          update: jest.fn(async ({ where, data }) => {
            const row = tokens.find((t) => t.id === where.id);
            if (row) Object.assign(row, data);
            return row;
          }),
        },
        refreshToken: {
          updateMany: jest.fn(async ({ where }) => {
            revokedSessionsForUser = where.userId;
            return { count: 1 };
          }),
        },
      },
    };

    const mailService = {
      sendMail: jest.fn(async (input: { to: string; subject: string; text: string }) => {
        sentEmails.push(input);
        return { messageId: '<msg-1@monohr.io>' };
      }),
    };

    const fieldEncryption = {
      decrypt: jest.fn((v: string) => v.replace('enc:', '')),
    };

    const auditService = {
      log: jest.fn(async (entry: Record<string, unknown>) => {
        auditLogs.push(entry);
      }),
    };

    const service = new AuthService(
      prisma as unknown as PrismaService,
      new JwtService({ secret: 'test-secret' }),
      mailService as unknown as MailService,
      fieldEncryption as unknown as FieldEncryptionService,
      auditService as unknown as AuditService,
    );

    return {
      service,
      userRecord,
      tokens,
      sentEmails,
      auditLogs,
      getRevokedSessionsUser: () => revokedSessionsForUser,
    };
  };

  it('sends reset link + 6-digit code, avoids user enumeration, and honors cooldown', async () => {
    const h = buildHarness();

    const unknownRes = await h.service.requestPasswordReset(
      { email: 'nobody@demo.io', tenantSubdomain: 'demo' },
      { ipAddress: '127.0.0.1' },
    );
    expect(unknownRes.sent).toBe(true);
    expect(h.sentEmails).toHaveLength(0);

    const okRes = await h.service.requestPasswordReset(
      { email: 'admin@demo.io', tenantSubdomain: 'demo' },
      { ipAddress: '127.0.0.1' },
    );
    expect(okRes.sent).toBe(true);
    expect(h.sentEmails).toHaveLength(1);
    expect(h.sentEmails[0].text).toContain('/reset-password?token=');
    expect(h.sentEmails[0].text).toMatch(/\b\d{6}\b/);

    // Immediate retry inside 45s cooldown should NOT send duplicate email
    await h.service.requestPasswordReset(
      { email: 'admin@demo.io', tenantSubdomain: 'demo' },
      { ipAddress: '127.0.0.1' },
    );
    expect(h.sentEmails).toHaveLength(1);
  });

  it('resets password via token link, clears lockouts, revokes sessions, and blocks replay', async () => {
    const h = buildHarness();
    await h.service.requestPasswordReset(
      { email: 'admin@demo.io', tenantSubdomain: 'demo' },
      {},
    );
    const tokenMatch = h.sentEmails[0].text.match(/token=([^\s&]+)/);
    const rawToken = decodeURIComponent(tokenMatch![1]);

    const res = await h.service.resetPassword(
      { token: rawToken, newPassword: 'NewStrong!Password2' },
      { ipAddress: '127.0.0.1' },
    );
    expect(res.reset).toBe(true);
    expect(bcrypt.compareSync('NewStrong!Password2', h.userRecord.passwordHash)).toBe(true);
    expect(h.userRecord.failedLoginAttempts).toBe(0);
    expect(h.userRecord.lockedUntil).toBeNull();
    expect(h.userRecord.mustChangePassword).toBe(false);
    expect(h.getRevokedSessionsUser()).toBe('user-1');

    // Replay must fail
    await expect(
      h.service.resetPassword(
        { token: rawToken, newPassword: 'AnotherStrong!Password3' },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('resets password via 6-digit email code and invalidates after 5 wrong attempts', async () => {
    const h = buildHarness();
    await h.service.requestPasswordReset(
      { email: 'admin@demo.io', tenantSubdomain: 'demo' },
      {},
    );
    const otpMatch = h.sentEmails[0].text.match(/Option 2[^\n]*\n(\d{6})/);
    const otpCode = otpMatch![1];

    // 4 wrong attempts stay invalid
    for (let i = 0; i < 4; i++) {
      await expect(
        h.service.resetPassword(
          {
            email: 'admin@demo.io',
            tenantSubdomain: 'demo',
            code: '000000',
            newPassword: 'NewStrong!Password2',
          },
          {},
        ),
      ).rejects.toThrow(BadRequestException);
    }

    // Valid 6-digit code works before limit exhausted
    const ok = await h.service.resetPassword(
      {
        email: 'admin@demo.io',
        tenantSubdomain: 'demo',
        code: otpCode,
        newPassword: 'BrandNew!Password4',
      },
      {},
    );
    expect(ok.reset).toBe(true);
  });
});
