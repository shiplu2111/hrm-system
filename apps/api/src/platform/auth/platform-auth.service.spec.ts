import { BadRequestException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { FieldEncryptionService } from '../../crypto/field-encryption.service';
import { PrismaService } from '../../database/prisma.service';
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
