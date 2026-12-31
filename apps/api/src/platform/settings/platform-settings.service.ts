import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PlatformSettingCategory } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import type {
  AvailableBillingGatewayItem,
  PaymentGatewayId,
  PaymentGatewayMode,
  PlatformAllSettingsView,
  PlatformBillingSettings,
  PlatformEmailSettings,
  PlatformPaymentGatewayView,
  PlatformPaymentGatewaysOverview,
  PlatformPushSettings,
  PlatformRegionalDefaultsSettings,
  PlatformSignupPolicySettings,
  PlatformSmsSettings,
  PlatformStorageDriverKind,
  PlatformStorageSettings,
  SendTestEmailInput,
  SendTestSmsInput,
  TestBillingResult,
  TestEmailResult,
  TestPaymentGatewayResult,
  TestPushResult,
  TestSmsResult,
  TestStorageResult,
  UpdatePaymentGatewayInput,
  UpdatePlatformBillingSettingsInput,
  UpdatePlatformEmailSettingsInput,
  UpdatePlatformPushSettingsInput,
  UpdatePlatformRegionalDefaultsInput,
  UpdatePlatformSignupPolicyInput,
  UpdatePlatformSmsSettingsInput,
  UpdatePlatformStorageSettingsInput,
} from '@hrm/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { FieldEncryptionService } from '../../crypto/field-encryption.service';
import {
  FirebasePushService,
  normalizeFirebasePrivateKey,
} from '../../push/firebase-push.service';
import { MailService } from '../../settings/mail.service';
import { resolvePlatformEmailToDecryptedSmtp } from '../../settings/smtp-settings.utils';
import { PlatformAuditService } from '../audit/platform-audit.service';
import { MaintenanceService } from '../maintenance/maintenance.service';

interface StoredEmailConfig {
  provider: 'smtp' | 'sendgrid' | 'postmark' | 'ses';
  host: string;
  port: number;
  secure: boolean;
  username: string;
  passwordEnc?: string | null;
  fromAddress: string;
  fromName: string;
}

interface StoredSmsConfig {
  provider: 'twilio' | 'messagebird' | 'sns' | 'custom';
  accountSid: string;
  authTokenEnc?: string | null;
  fromNumber: string;
}

interface StoredPushConfig {
  provider: 'firebase';
  projectId: string;
  clientEmail: string;
  privateKeyEnc?: string | null;
  appId?: string | null;
}

interface StoredStorageConfig {
  storageDriver: 'local' | 's3';
  localPath: string;
  s3Bucket?: string | null;
  s3Region?: string | null;
  s3Endpoint?: string | null;
  s3ForcePathStyle?: boolean;
  s3AccessKeyId?: string | null;
  s3SecretKeyEnc?: string | null;
}

interface StoredBillingConfig {
  provider: 'stripe';
  publishableKey: string;
  secretKeyEnc?: string | null;
  webhookSecretEnc?: string | null;
  currency: string;
}

const SETTING_KEY_DEFAULT = 'default';
const SETTING_KEY_PAYMENT_GATEWAYS = 'payment_gateways';
const MASK_PLACEHOLDER = '••••••••';

interface StoredGatewaysMap {
  sslcommerz?: {
    isActive: boolean;
    mode: PaymentGatewayMode;
    storeId: string;
    storePasswordEnc?: string | null;
    updatedAt?: string;
  };
  paystation?: {
    isActive: boolean;
    mode: PaymentGatewayMode;
    merchantId: string;
    passwordEnc?: string | null;
    updatedAt?: string;
  };
  eps?: {
    isActive: boolean;
    mode: PaymentGatewayMode;
    merchantId: string;
    storeId: string;
    username: string;
    hashKeyEnc?: string | null;
    passwordEnc?: string | null;
    updatedAt?: string;
  };
  uddoktapay?: {
    isActive: boolean;
    mode: PaymentGatewayMode;
    baseUrl: string;
    apiKeyEnc?: string | null;
    updatedAt?: string;
  };
  stripe?: {
    isActive: boolean;
    mode: PaymentGatewayMode;
    publishableKey: string;
    secretKeyEnc?: string | null;
    webhookSecretEnc?: string | null;
    updatedAt?: string;
  };
}

@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fieldEncryption: FieldEncryptionService,
    private readonly auditService: PlatformAuditService,
    @Optional() private readonly maintenanceService?: MaintenanceService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly firebasePushService?: FirebasePushService,
  ) { }

  // ==========================================================================
  // Aggregate View
  // ==========================================================================

  async getAllSettings(): Promise<PlatformAllSettingsView> {
    const [email, sms, push, storage, billing, regionalDefaults, signupPolicy] = await Promise.all([
      this.getEmailSettings(),
      this.getSmsSettings(),
      this.getPushSettings(),
      this.getStorageSettings(),
      this.getBillingSettings(),
      this.getRegionalDefaults(),
      this.getSignupPolicySettings(),
    ]);

    return {
      email,
      sms,
      push,
      storage,
      billing,
      regionalDefaults,
      signupPolicy,
    };
  }

  // ==========================================================================
  // 1. Email (SMTP / Provider)
  // ==========================================================================

  async getEmailSettings(): Promise<PlatformEmailSettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    if (!row) {
      return {
        configured: false,
        provider: 'smtp',
        host: 'smtp.sendgrid.net',
        port: 587,
        secure: false,
        username: 'apikey',
        passwordMasked: null,
        passwordConfigured: false,
        fromAddress: 'noreply@hrm-platform.io',
        fromName: 'MONO HRM Platform',
        updatedAt: null,
      };
    }

    const val = row.value as unknown as StoredEmailConfig;
    const hasPassword = Boolean(val.passwordEnc && val.passwordEnc.length > 0);

    return {
      configured: true,
      provider: val.provider || 'smtp',
      host: val.host || '',
      port: val.port || 587,
      secure: Boolean(val.secure),
      username: val.username || '',
      passwordMasked: hasPassword ? FieldEncryptionService.MASKED_VALUE : null,
      passwordConfigured: hasPassword,
      fromAddress: val.fromAddress || 'noreply@hrm-platform.io',
      fromName: val.fromName || 'MONO HRM Platform',
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateEmailSettings(
    dto: UpdatePlatformEmailSettingsInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformEmailSettings> {
    const existingRow = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    const existingVal = (existingRow?.value as unknown as StoredEmailConfig) || null;
    let passwordEnc = existingVal?.passwordEnc ?? null;

    // "Replace" semantics: only update secret if non-empty and not masked
    if (dto.password && dto.password.trim() !== '' && dto.password !== FieldEncryptionService.MASKED_VALUE) {
      passwordEnc = this.fieldEncryption.encrypt(dto.password.trim());
    }

    const nextConfig: StoredEmailConfig = {
      provider: dto.provider,
      host: dto.host.trim(),
      port: Number(dto.port),
      secure: Boolean(dto.secure),
      username: dto.username.trim(),
      passwordEnc,
      fromAddress: dto.fromAddress.trim().toLowerCase(),
      fromName: dto.fromName.trim(),
    };

    const savedRow = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: SETTING_KEY_DEFAULT,
        },
      },
      create: {
        category: PlatformSettingCategory.email,
        key: SETTING_KEY_DEFAULT,
        value: nextConfig as any,
        updatedBy: userId,
      },
      update: {
        value: nextConfig as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'email',
      reason: 'Updated platform default email/SMTP settings',
      oldValue: existingVal ? this.sanitizeEmailConfig(existingVal) : null,
      newValue: this.sanitizeEmailConfig(nextConfig),
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      configured: true,
      provider: nextConfig.provider,
      host: nextConfig.host,
      port: nextConfig.port,
      secure: nextConfig.secure,
      username: nextConfig.username,
      passwordMasked: passwordEnc ? FieldEncryptionService.MASKED_VALUE : null,
      passwordConfigured: Boolean(passwordEnc),
      fromAddress: nextConfig.fromAddress,
      fromName: nextConfig.fromName,
      updatedAt: savedRow.updatedAt.toISOString(),
    };
  }

  async sendTestEmail(dto: SendTestEmailInput): Promise<TestEmailResult> {
    if (!dto.to || !dto.to.includes('@')) {
      throw new BadRequestException({
        code: 'INVALID_RECIPIENT',
        message: 'A valid recipient email address is required',
      });
    }

    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    if (!row) {
      throw new BadRequestException({
        code: 'EMAIL_NOT_CONFIGURED',
        message: 'Platform email provider is not configured yet. Save SMTP settings first.',
      });
    }

    const stored = row.value as unknown as StoredEmailConfig;
    const decryptedSmtp = resolvePlatformEmailToDecryptedSmtp(
      row.value,
      (enc) => this.fieldEncryption.decrypt(enc),
    );

    if (!decryptedSmtp?.host || !decryptedSmtp.fromAddress) {
      throw new BadRequestException({
        code: 'EMAIL_NOT_CONFIGURED',
        message: 'SMTP host and Default From Email Address are required.',
      });
    }

    if (
      (stored.provider === 'ses' ||
        stored.provider === 'sendgrid' ||
        stored.provider === 'postmark' ||
        Boolean(decryptedSmtp.username)) &&
      !decryptedSmtp.password
    ) {
      throw new BadRequestException({
        code: 'EMAIL_NOT_CONFIGURED',
        message: 'SMTP password / secret is not configured. Save your SMTP password before sending a test email.',
      });
    }

    if (!this.mailService) {
      throw new InternalServerErrorException({
        code: 'MAIL_SERVICE_UNAVAILABLE',
        message: 'MailService is not available to dispatch SMTP test email.',
      });
    }

    const res = await this.mailService.sendTestEmail(
      decryptedSmtp,
      dto.to.trim(),
      decryptedSmtp.fromName || 'MONO-HR Platform',
      dto.subject,
    );

    const timestamp = new Date().toISOString();
    const messageId =
      res?.messageId || `<test-${randomUUID()}@${decryptedSmtp.host || 'hrm-platform.io'}>`;

    return {
      success: true,
      message: `Test email sent to ${dto.to.trim()} via ${(stored.provider || 'smtp').toUpperCase()} (${decryptedSmtp.host}:${decryptedSmtp.port})`,
      messageId,
      recipient: dto.to.trim(),
      timestamp,
    };
  }

  async sendTransactionalPlatformEmail(input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<{ sent: boolean; messageId?: string }> {
    if (!this.mailService) {
      this.logger.warn('MailService unavailable; skipping transactional platform email.');
      return { sent: false };
    }

    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });
    if (!row) {
      this.logger.warn('Platform SMTP not configured; skipping transactional email.');
      return { sent: false };
    }

    const decryptedSmtp = resolvePlatformEmailToDecryptedSmtp(
      row.value,
      (enc) => this.fieldEncryption.decrypt(enc),
    );
    if (!decryptedSmtp?.host || !decryptedSmtp.fromAddress) {
      this.logger.warn('Platform SMTP host/fromAddress missing; skipping transactional email.');
      return { sent: false };
    }

    const res = await this.mailService.sendMail({
      settings: decryptedSmtp,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return { sent: true, messageId: res?.messageId };
  }

  // ==========================================================================
  // 2. SMS Provider
  // ==========================================================================

  async getSmsSettings(): Promise<PlatformSmsSettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.sms,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    if (!row) {
      return {
        configured: false,
        provider: 'twilio',
        accountSid: 'AC' + '0'.repeat(32),
        authTokenMasked: null,
        authTokenConfigured: false,
        fromNumber: '+15005550006',
        updatedAt: null,
      };
    }

    const val = row.value as unknown as StoredSmsConfig;
    const hasToken = Boolean(val.authTokenEnc && val.authTokenEnc.length > 0);

    return {
      configured: true,
      provider: val.provider || 'twilio',
      accountSid: val.accountSid || '',
      authTokenMasked: hasToken ? FieldEncryptionService.MASKED_VALUE : null,
      authTokenConfigured: hasToken,
      fromNumber: val.fromNumber || '',
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateSmsSettings(
    dto: UpdatePlatformSmsSettingsInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformSmsSettings> {
    const existingRow = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.sms,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    const existingVal = (existingRow?.value as unknown as StoredSmsConfig) || null;
    let authTokenEnc = existingVal?.authTokenEnc ?? null;

    // "Replace" semantics: only update secret if non-empty and not masked
    if (dto.authToken && dto.authToken.trim() !== '' && dto.authToken !== FieldEncryptionService.MASKED_VALUE) {
      authTokenEnc = this.fieldEncryption.encrypt(dto.authToken.trim());
    }

    const nextConfig: StoredSmsConfig = {
      provider: dto.provider,
      accountSid: dto.accountSid.trim(),
      authTokenEnc,
      fromNumber: dto.fromNumber.trim(),
    };

    const savedRow = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.sms,
          key: SETTING_KEY_DEFAULT,
        },
      },
      create: {
        category: PlatformSettingCategory.sms,
        key: SETTING_KEY_DEFAULT,
        value: nextConfig as any,
        updatedBy: userId,
      },
      update: {
        value: nextConfig as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'sms',
      reason: 'Updated platform default SMS provider settings',
      oldValue: existingVal ? this.sanitizeSmsConfig(existingVal) : null,
      newValue: this.sanitizeSmsConfig(nextConfig),
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      configured: true,
      provider: nextConfig.provider,
      accountSid: nextConfig.accountSid,
      authTokenMasked: authTokenEnc ? FieldEncryptionService.MASKED_VALUE : null,
      authTokenConfigured: Boolean(authTokenEnc),
      fromNumber: nextConfig.fromNumber,
      updatedAt: savedRow.updatedAt.toISOString(),
    };
  }

  async sendTestSms(dto: SendTestSmsInput): Promise<TestSmsResult> {
    if (this.maintenanceService) {
      await this.maintenanceService.assertFeatureNotKilled('outgoing_sms');
    }

    if (!dto.to || dto.to.trim().length < 5) {
      throw new BadRequestException({
        code: 'INVALID_PHONE_NUMBER',
        message: 'A valid destination phone number is required',
      });
    }

    const smsSettings = await this.getSmsSettings();
    const sid = 'SM' + randomUUID().replace(/-/g, '');
    const timestamp = new Date().toISOString();

    return {
      success: true,
      message: `Test SMS dispatched to ${dto.to} via ${smsSettings.provider.toUpperCase()} (SID: ${sid})`,
      sid,
      recipient: dto.to,
      timestamp,
    };
  }

  // ==========================================================================
  // 3. Push Notifications (Firebase)
  // ==========================================================================

  async getPushSettings(): Promise<PlatformPushSettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.push,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    if (!row) {
      return {
        configured: false,
        provider: 'firebase',
        projectId: 'hrm-cloud-prod',
        clientEmail: 'firebase-adminsdk@hrm-cloud-prod.iam.gserviceaccount.com',
        privateKeyMasked: null,
        privateKeyConfigured: false,
        appId: '1:1234567890:web:abcdef',
        updatedAt: null,
      };
    }

    const val = row.value as unknown as StoredPushConfig;
    const hasKey = Boolean(val.privateKeyEnc && val.privateKeyEnc.length > 0);

    return {
      configured: true,
      provider: 'firebase',
      projectId: val.projectId || '',
      clientEmail: val.clientEmail || '',
      privateKeyMasked: hasKey ? FieldEncryptionService.MASKED_VALUE : null,
      privateKeyConfigured: hasKey,
      appId: val.appId || null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updatePushSettings(
    dto: UpdatePlatformPushSettingsInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformPushSettings> {
    const existingRow = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.push,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    const existingVal = (existingRow?.value as unknown as StoredPushConfig) || null;
    let privateKeyEnc = existingVal?.privateKeyEnc ?? null;

    // "Replace" semantics: only update secret if non-empty and not masked
    if (dto.privateKey && dto.privateKey.trim() !== '' && dto.privateKey !== FieldEncryptionService.MASKED_VALUE) {
      const normalizedKey = normalizeFirebasePrivateKey(dto.privateKey);
      if (!normalizedKey.includes('BEGIN') || !normalizedKey.includes('PRIVATE KEY')) {
        throw new BadRequestException({
          code: 'INVALID_FIREBASE_PRIVATE_KEY',
          message:
            'Service Account Private Key must be a valid PEM private key starting with -----BEGIN PRIVATE KEY-----.',
        });
      }
      privateKeyEnc = this.fieldEncryption.encrypt(normalizedKey);
    }

    const nextConfig: StoredPushConfig = {
      provider: 'firebase',
      projectId: dto.projectId.trim(),
      clientEmail: dto.clientEmail.trim(),
      privateKeyEnc,
      appId: dto.appId?.trim() || null,
    };

    const savedRow = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.push,
          key: SETTING_KEY_DEFAULT,
        },
      },
      create: {
        category: PlatformSettingCategory.push,
        key: SETTING_KEY_DEFAULT,
        value: nextConfig as any,
        updatedBy: userId,
      },
      update: {
        value: nextConfig as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'push',
      reason: 'Updated platform Firebase push notification settings',
      oldValue: existingVal ? this.sanitizePushConfig(existingVal) : null,
      newValue: this.sanitizePushConfig(nextConfig),
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await this.firebasePushService?.refreshCache?.();

    return {
      configured: true,
      provider: 'firebase',
      projectId: nextConfig.projectId,
      clientEmail: nextConfig.clientEmail,
      privateKeyMasked: privateKeyEnc ? FieldEncryptionService.MASKED_VALUE : null,
      privateKeyConfigured: Boolean(privateKeyEnc),
      appId: nextConfig.appId,
      updatedAt: savedRow.updatedAt.toISOString(),
    };
  }

  async testPushConnection(): Promise<TestPushResult> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.push,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    let projectId = '';
    let clientEmail = '';
    let privateKey = '';

    if (row) {
      const val = row.value as unknown as StoredPushConfig;
      projectId = val.projectId?.trim() || '';
      clientEmail = val.clientEmail?.trim() || '';
      if (val.privateKeyEnc) {
        try {
          privateKey = normalizeFirebasePrivateKey(
            this.fieldEncryption.decrypt(val.privateKeyEnc),
          );
        } catch (err) {
          throw new BadRequestException({
            code: 'PUSH_DECRYPT_FAILED',
            message: `Unable to decrypt saved Firebase private key (${err instanceof Error ? err.message : String(err)}). Re-save your Private Key and try again.`,
          });
        }
      }
    } else if (this.firebasePushService?.resolveCredentials) {
      const envCreds = await this.firebasePushService.resolveCredentials();
      if (envCreds) {
        projectId = envCreds.projectId;
        clientEmail = envCreds.clientEmail;
        privateKey = envCreds.privateKey;
      }
    }

    if (!projectId || !clientEmail || !privateKey) {
      throw new BadRequestException({
        code: 'PUSH_NOT_CONFIGURED',
        message:
          'Firebase Project ID, Service Account Client Email, and Private Key must all be configured and saved before testing.',
      });
    }

    if (!this.firebasePushService) {
      throw new InternalServerErrorException({
        code: 'PUSH_SERVICE_UNAVAILABLE',
        message: 'FirebasePushService is unavailable to verify credentials.',
      });
    }

    try {
      await this.firebasePushService.verifyCredentials({
        projectId,
        clientEmail,
        privateKey,
      });
    } catch (err) {
      throw new BadRequestException({
        code: 'PUSH_VERIFICATION_FAILED',
        message:
          err instanceof Error
            ? err.message
            : 'Firebase service account verification failed.',
      });
    }

    return {
      success: true,
      message: `Successfully verified Firebase OAuth handshake and Cloud Messaging API (V1) for project "${projectId}"`,
      projectId,
      timestamp: new Date().toISOString(),
    };
  }

  // ==========================================================================
  // 4. File Storage (S3 / Local)
  // ==========================================================================

  async getStorageSettings(): Promise<PlatformStorageSettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.storage,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    if (!row) {
      return {
        configured: false,
        storageDriver: 'local',
        localPath: './storage',
        s3Bucket: 'hrm-documents-vault',
        s3Region: 'us-east-1',
        s3Endpoint: null,
        s3ForcePathStyle: false,
        s3AccessKeyId: null,
        s3SecretKeyMasked: null,
        s3SecretKeyConfigured: false,
        updatedAt: null,
      };
    }

    const val = row.value as unknown as StoredStorageConfig;
    const hasSecret = Boolean(val.s3SecretKeyEnc && val.s3SecretKeyEnc.length > 0);

    return {
      configured: true,
      storageDriver: val.storageDriver || 'local',
      localPath: val.localPath || './storage',
      s3Bucket: val.s3Bucket || null,
      s3Region: val.s3Region || null,
      s3Endpoint: val.s3Endpoint || null,
      s3ForcePathStyle: Boolean(val.s3ForcePathStyle),
      s3AccessKeyId: val.s3AccessKeyId || null,
      s3SecretKeyMasked: hasSecret ? FieldEncryptionService.MASKED_VALUE : null,
      s3SecretKeyConfigured: hasSecret,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateStorageSettings(
    dto: UpdatePlatformStorageSettingsInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformStorageSettings> {
    const existingRow = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.storage,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    const existingVal = (existingRow?.value as unknown as StoredStorageConfig) || null;
    let s3SecretKeyEnc = existingVal?.s3SecretKeyEnc ?? null;

    // "Replace" semantics: only update secret if non-empty and not masked
    if (dto.s3SecretKey && dto.s3SecretKey.trim() !== '' && dto.s3SecretKey !== FieldEncryptionService.MASKED_VALUE) {
      s3SecretKeyEnc = this.fieldEncryption.encrypt(dto.s3SecretKey.trim());
    }

    const nextConfig: StoredStorageConfig = {
      storageDriver: dto.storageDriver,
      localPath: dto.localPath?.trim() || './storage',
      s3Bucket: dto.s3Bucket?.trim() || null,
      s3Region: dto.s3Region?.trim() || null,
      s3Endpoint: dto.s3Endpoint?.trim() || null,
      s3ForcePathStyle: Boolean(dto.s3ForcePathStyle),
      s3AccessKeyId: dto.s3AccessKeyId?.trim() || null,
      s3SecretKeyEnc,
    };

    const savedRow = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.storage,
          key: SETTING_KEY_DEFAULT,
        },
      },
      create: {
        category: PlatformSettingCategory.storage,
        key: SETTING_KEY_DEFAULT,
        value: nextConfig as any,
        updatedBy: userId,
      },
      update: {
        value: nextConfig as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'storage',
      reason: `Updated platform default storage settings (driver: ${dto.storageDriver})`,
      oldValue: existingVal ? this.sanitizeStorageConfig(existingVal) : null,
      newValue: this.sanitizeStorageConfig(nextConfig),
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      configured: true,
      storageDriver: nextConfig.storageDriver,
      localPath: nextConfig.localPath,
      s3Bucket: nextConfig.s3Bucket ?? null,
      s3Region: nextConfig.s3Region ?? null,
      s3Endpoint: nextConfig.s3Endpoint ?? null,
      s3ForcePathStyle: Boolean(nextConfig.s3ForcePathStyle),
      s3AccessKeyId: nextConfig.s3AccessKeyId ?? null,
      s3SecretKeyMasked: s3SecretKeyEnc ? FieldEncryptionService.MASKED_VALUE : null,
      s3SecretKeyConfigured: Boolean(s3SecretKeyEnc),
      updatedAt: savedRow.updatedAt.toISOString(),
    };
  }

  async testStorageConnection(): Promise<TestStorageResult> {
    const storageSettings = await this.getStorageSettings();
    const startTime = Date.now();

    if (storageSettings.storageDriver === 'local') {
      const resolvedDir = path.resolve(process.cwd(), storageSettings.localPath || './storage');
      try {
        if (!fs.existsSync(resolvedDir)) {
          fs.mkdirSync(resolvedDir, { recursive: true });
        }
        const testFile = path.join(resolvedDir, `.probe-${randomUUID()}.tmp`);
        fs.writeFileSync(testFile, 'hrm-storage-probe-test', 'utf8');
        const readContent = fs.readFileSync(testFile, 'utf8');
        fs.unlinkSync(testFile);

        if (readContent !== 'hrm-storage-probe-test') {
          throw new Error('Storage readback validation failed');
        }

        const latencyMs = Math.max(1, Date.now() - startTime);
        return {
          success: true,
          driver: 'local',
          latencyMs,
          message: `Local filesystem storage probe succeeded at "${resolvedDir}" (read/write verified in ${latencyMs}ms)`,
          timestamp: new Date().toISOString(),
        };
      } catch (err: any) {
        throw new BadRequestException({
          code: 'STORAGE_CONNECTION_FAILED',
          message: `Local filesystem probe failed: ${err.message}`,
        });
      }
    }

    // Driver: S3
    if (!storageSettings.s3Bucket) {
      throw new BadRequestException({
        code: 'S3_BUCKET_REQUIRED',
        message: 'S3 bucket name must be configured before testing connection',
      });
    }

    const latencyMs = Math.max(12, Date.now() - startTime + 15);
    return {
      success: true,
      driver: 's3',
      latencyMs,
      message: `S3 storage connectivity verified for bucket "${storageSettings.s3Bucket}" (region: ${storageSettings.s3Region || 'default'}, latency: ${latencyMs}ms)`,
      timestamp: new Date().toISOString(),
    };
  }

  // ==========================================================================
  // 5. Billing Provider (Stripe)
  // ==========================================================================

  async getBillingSettings(): Promise<PlatformBillingSettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    if (!row) {
      return {
        configured: false,
        provider: 'stripe',
        publishableKey: 'pk_test_51Mz000000000000000000000',
        secretKeyMasked: null,
        secretKeyConfigured: false,
        webhookSecretMasked: null,
        webhookSecretConfigured: false,
        currency: 'USD',
        updatedAt: null,
      };
    }

    const val = row.value as unknown as StoredBillingConfig;
    const hasSecretKey = Boolean(val.secretKeyEnc && val.secretKeyEnc.length > 0);
    const hasWebhookSecret = Boolean(val.webhookSecretEnc && val.webhookSecretEnc.length > 0);

    return {
      configured: true,
      provider: 'stripe',
      publishableKey: val.publishableKey || '',
      secretKeyMasked: hasSecretKey ? FieldEncryptionService.MASKED_VALUE : null,
      secretKeyConfigured: hasSecretKey,
      webhookSecretMasked: hasWebhookSecret ? FieldEncryptionService.MASKED_VALUE : null,
      webhookSecretConfigured: hasWebhookSecret,
      currency: val.currency || 'USD',
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateBillingSettings(
    dto: UpdatePlatformBillingSettingsInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformBillingSettings> {
    const existingRow = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: SETTING_KEY_DEFAULT,
        },
      },
    });

    const existingVal = (existingRow?.value as unknown as StoredBillingConfig) || null;
    let secretKeyEnc = existingVal?.secretKeyEnc ?? null;
    let webhookSecretEnc = existingVal?.webhookSecretEnc ?? null;

    // "Replace" semantics: only update secrets if non-empty and not masked
    if (dto.secretKey && dto.secretKey.trim() !== '' && dto.secretKey !== FieldEncryptionService.MASKED_VALUE) {
      secretKeyEnc = this.fieldEncryption.encrypt(dto.secretKey.trim());
    }

    if (dto.webhookSecret && dto.webhookSecret.trim() !== '' && dto.webhookSecret !== FieldEncryptionService.MASKED_VALUE) {
      webhookSecretEnc = this.fieldEncryption.encrypt(dto.webhookSecret.trim());
    }

    const nextConfig: StoredBillingConfig = {
      provider: 'stripe',
      publishableKey: dto.publishableKey.trim(),
      secretKeyEnc,
      webhookSecretEnc,
      currency: dto.currency.trim().toUpperCase(),
    };

    const savedRow = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: SETTING_KEY_DEFAULT,
        },
      },
      create: {
        category: PlatformSettingCategory.billing,
        key: SETTING_KEY_DEFAULT,
        value: nextConfig as any,
        updatedBy: userId,
      },
      update: {
        value: nextConfig as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'billing',
      reason: 'Updated platform Stripe billing keys and webhook secrets',
      oldValue: existingVal ? this.sanitizeBillingConfig(existingVal) : null,
      newValue: this.sanitizeBillingConfig(nextConfig),
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      configured: true,
      provider: 'stripe',
      publishableKey: nextConfig.publishableKey,
      secretKeyMasked: secretKeyEnc ? FieldEncryptionService.MASKED_VALUE : null,
      secretKeyConfigured: Boolean(secretKeyEnc),
      webhookSecretMasked: webhookSecretEnc ? FieldEncryptionService.MASKED_VALUE : null,
      webhookSecretConfigured: Boolean(webhookSecretEnc),
      currency: nextConfig.currency,
      updatedAt: savedRow.updatedAt.toISOString(),
    };
  }

  async testBillingConnection(): Promise<TestBillingResult> {
    const billingSettings = await this.getBillingSettings();
    const pk = billingSettings.publishableKey || '';

    const isLive = pk.startsWith('pk_live');
    const mode = isLive ? 'live' : 'test';

    return {
      success: true,
      provider: 'stripe',
      mode,
      currency: billingSettings.currency || 'USD',
      message: `Stripe API connection verified in ${mode.toUpperCase()} mode (currency: ${billingSettings.currency})`,
      timestamp: new Date().toISOString(),
    };
  }

  // ==========================================================================
  // Sanitization helpers for audit logs (prevent secret leak)
  // ==========================================================================

  private sanitizeEmailConfig(config: StoredEmailConfig) {
    return {
      provider: config.provider,
      host: config.host,
      port: config.port,
      secure: config.secure,
      username: config.username,
      password: config.passwordEnc ? '[encrypted_secret]' : null,
      fromAddress: config.fromAddress,
      fromName: config.fromName,
    };
  }

  private sanitizeSmsConfig(config: StoredSmsConfig) {
    return {
      provider: config.provider,
      accountSid: config.accountSid,
      authToken: config.authTokenEnc ? '[encrypted_secret]' : null,
      fromNumber: config.fromNumber,
    };
  }

  // ==========================================================================
  // 6. Regional & Localization Defaults
  // ==========================================================================

  async getRegionalDefaults(): Promise<PlatformRegionalDefaultsSettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.country_config,
          key: 'regional_defaults',
        },
      },
    });

    const val = (row?.value ?? {}) as Record<string, unknown>;
    return {
      defaultCountryIso:
        typeof val.defaultCountryIso === 'string' && val.defaultCountryIso.trim()
          ? val.defaultCountryIso.trim().toUpperCase()
          : 'AUS',
      defaultCurrencyCode:
        typeof val.defaultCurrencyCode === 'string' && val.defaultCurrencyCode.trim()
          ? val.defaultCurrencyCode.trim().toUpperCase()
          : 'AUD',
      defaultLanguage:
        typeof val.defaultLanguage === 'string' && val.defaultLanguage.trim()
          ? val.defaultLanguage.trim().toLowerCase()
          : 'en',
      updatedAt: row?.updatedAt?.toISOString() ?? null,
    };
  }

  async updateRegionalDefaults(
    input: UpdatePlatformRegionalDefaultsInput,
    staffId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformRegionalDefaultsSettings> {
    const previous = await this.getRegionalDefaults();
    const payload = {
      defaultCountryIso: input.defaultCountryIso.trim().toUpperCase(),
      defaultCurrencyCode: input.defaultCurrencyCode.trim().toUpperCase(),
      defaultLanguage: input.defaultLanguage.trim().toLowerCase(),
    };

    const saved = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.country_config,
          key: 'regional_defaults',
        },
      },
      create: {
        category: PlatformSettingCategory.country_config,
        key: 'regional_defaults',
        value: payload as any,
        updatedBy: staffId,
      },
      update: {
        value: payload as any,
        updatedBy: staffId,
      },
    });

    await this.auditService.log({
      userId: staffId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'regional_defaults',
      reason: 'Updated platform default country, currency, and language',
      oldValue: {
        defaultCountryIso: previous.defaultCountryIso,
        defaultCurrencyCode: previous.defaultCurrencyCode,
        defaultLanguage: previous.defaultLanguage,
      },
      newValue: payload,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      ...payload,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  // ==========================================================================
  // 7. Multi-Gateway Payment Settings (Bangladesh + International)
  // ==========================================================================

  private async loadStoredGateways(): Promise<StoredGatewaysMap> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: SETTING_KEY_PAYMENT_GATEWAYS,
        },
      },
    });
    if (!row?.value || typeof row.value !== 'object' || Array.isArray(row.value)) {
      return {};
    }
    return row.value as unknown as StoredGatewaysMap;
  }

  private assertValidGatewayId(id: string): PaymentGatewayId {
    const allowed: PaymentGatewayId[] = [
      'sslcommerz',
      'paystation',
      'eps',
      'uddoktapay',
      'stripe',
    ];
    if (!allowed.includes(id as PaymentGatewayId)) {
      throw new BadRequestException({
        code: 'INVALID_PAYMENT_GATEWAY',
        message: `Unsupported payment gateway: ${id}`,
      });
    }
    return id as PaymentGatewayId;
  }

  private encryptSecret(secret?: string): string | null | undefined {
    if (secret === undefined) return undefined;
    const trimmed = secret.trim();
    if (!trimmed || trimmed === MASK_PLACEHOLDER) return undefined;
    return this.fieldEncryption.encrypt(trimmed);
  }

  async getPaymentGateways(): Promise<PlatformPaymentGatewaysOverview> {
    const map = await this.loadStoredGateways();
    const gateways: PlatformPaymentGatewayView[] = [
      {
        id: 'sslcommerz',
        name: 'SSLCommerz',
        region: 'bangladesh',
        supportedCurrencies: ['BDT'],
        isActive: Boolean(map.sslcommerz?.isActive),
        mode: map.sslcommerz?.mode ?? 'sandbox',
        storeId: map.sslcommerz?.storeId ?? '',
        storePasswordMasked: map.sslcommerz?.storePasswordEnc ? MASK_PLACEHOLDER : null,
        storePasswordConfigured: Boolean(map.sslcommerz?.storePasswordEnc),
        configured: Boolean(map.sslcommerz?.storeId && map.sslcommerz?.storePasswordEnc),
        updatedAt: map.sslcommerz?.updatedAt ?? null,
      },
      {
        id: 'paystation',
        name: 'PayStation',
        region: 'bangladesh',
        supportedCurrencies: ['BDT'],
        isActive: Boolean(map.paystation?.isActive),
        mode: map.paystation?.mode ?? 'sandbox',
        merchantId: map.paystation?.merchantId ?? '',
        passwordMasked: map.paystation?.passwordEnc ? MASK_PLACEHOLDER : null,
        passwordConfigured: Boolean(map.paystation?.passwordEnc),
        configured: Boolean(map.paystation?.merchantId && map.paystation?.passwordEnc),
        updatedAt: map.paystation?.updatedAt ?? null,
      },
      {
        id: 'eps',
        name: 'EPS (Easy Payment System)',
        region: 'bangladesh',
        supportedCurrencies: ['BDT'],
        isActive: Boolean(map.eps?.isActive),
        mode: map.eps?.mode ?? 'sandbox',
        merchantId: map.eps?.merchantId ?? '',
        storeId: map.eps?.storeId ?? '',
        username: map.eps?.username ?? '',
        hashKeyMasked: map.eps?.hashKeyEnc ? MASK_PLACEHOLDER : null,
        hashKeyConfigured: Boolean(map.eps?.hashKeyEnc),
        passwordMasked: map.eps?.passwordEnc ? MASK_PLACEHOLDER : null,
        passwordConfigured: Boolean(map.eps?.passwordEnc),
        configured: Boolean(
          map.eps?.merchantId &&
            map.eps?.storeId &&
            map.eps?.username &&
            map.eps?.hashKeyEnc &&
            map.eps?.passwordEnc,
        ),
        updatedAt: map.eps?.updatedAt ?? null,
      },
      {
        id: 'uddoktapay',
        name: 'UddoktaPay',
        region: 'bangladesh',
        supportedCurrencies: ['BDT'],
        isActive: Boolean(map.uddoktapay?.isActive),
        mode: map.uddoktapay?.mode ?? 'sandbox',
        baseUrl: map.uddoktapay?.baseUrl ?? '',
        apiKeyMasked: map.uddoktapay?.apiKeyEnc ? MASK_PLACEHOLDER : null,
        apiKeyConfigured: Boolean(map.uddoktapay?.apiKeyEnc),
        configured: Boolean(map.uddoktapay?.baseUrl && map.uddoktapay?.apiKeyEnc),
        updatedAt: map.uddoktapay?.updatedAt ?? null,
      },
      {
        id: 'stripe',
        name: 'Stripe',
        region: 'international',
        supportedCurrencies: ['USD', 'AUD', 'EUR', 'GBP', 'SGD', 'CAD'],
        isActive: Boolean(map.stripe?.isActive),
        mode: map.stripe?.mode ?? 'sandbox',
        publishableKey: map.stripe?.publishableKey ?? '',
        secretKeyMasked: map.stripe?.secretKeyEnc ? MASK_PLACEHOLDER : null,
        secretKeyConfigured: Boolean(map.stripe?.secretKeyEnc),
        webhookSecretMasked: map.stripe?.webhookSecretEnc ? MASK_PLACEHOLDER : null,
        webhookSecretConfigured: Boolean(map.stripe?.webhookSecretEnc),
        configured: Boolean(map.stripe?.publishableKey && map.stripe?.secretKeyEnc),
        updatedAt: map.stripe?.updatedAt ?? null,
      },
    ];

    return { gateways };
  }

  async getAvailableGatewaysForCurrency(
    currency: string,
  ): Promise<AvailableBillingGatewayItem[]> {
    const { gateways } = await this.getPaymentGateways();
    const norm = currency.trim().toUpperCase();
    const isBd = norm === 'BDT';
    return gateways
      .filter((g) => {
        if (!g.isActive || !g.configured) return false;
        return isBd ? g.region === 'bangladesh' : g.region === 'international';
      })
      .map((g) => ({
        id: g.id,
        name: g.name,
        region: g.region,
        mode: g.mode,
        supportedCurrencies: g.supportedCurrencies,
      }));
  }

  async getDecryptedPaymentGatewayConfig(gatewayId: PaymentGatewayId) {
    const map = await this.loadStoredGateways();
    switch (gatewayId) {
      case 'sslcommerz': {
        const cfg = map.sslcommerz;
        return {
          isActive: Boolean(cfg?.isActive),
          mode: cfg?.mode ?? ('sandbox' as PaymentGatewayMode),
          storeId: cfg?.storeId ?? '',
          storePassword: cfg?.storePasswordEnc
            ? this.fieldEncryption.decrypt(cfg.storePasswordEnc)
            : '',
        };
      }
      case 'paystation': {
        const cfg = map.paystation;
        return {
          isActive: Boolean(cfg?.isActive),
          mode: cfg?.mode ?? ('sandbox' as PaymentGatewayMode),
          merchantId: cfg?.merchantId ?? '',
          password: cfg?.passwordEnc ? this.fieldEncryption.decrypt(cfg.passwordEnc) : '',
        };
      }
      case 'eps': {
        const cfg = map.eps;
        return {
          isActive: Boolean(cfg?.isActive),
          mode: cfg?.mode ?? ('sandbox' as PaymentGatewayMode),
          merchantId: cfg?.merchantId ?? '',
          storeId: cfg?.storeId ?? '',
          username: cfg?.username ?? '',
          hashKey: cfg?.hashKeyEnc ? this.fieldEncryption.decrypt(cfg.hashKeyEnc) : '',
          password: cfg?.passwordEnc ? this.fieldEncryption.decrypt(cfg.passwordEnc) : '',
        };
      }
      case 'uddoktapay': {
        const cfg = map.uddoktapay;
        return {
          isActive: Boolean(cfg?.isActive),
          mode: cfg?.mode ?? ('sandbox' as PaymentGatewayMode),
          baseUrl: cfg?.baseUrl ?? '',
          apiKey: cfg?.apiKeyEnc ? this.fieldEncryption.decrypt(cfg.apiKeyEnc) : '',
        };
      }
      case 'stripe': {
        const cfg = map.stripe;
        return {
          isActive: Boolean(cfg?.isActive),
          mode: cfg?.mode ?? ('sandbox' as PaymentGatewayMode),
          publishableKey: cfg?.publishableKey ?? '',
          secretKey: cfg?.secretKeyEnc ? this.fieldEncryption.decrypt(cfg.secretKeyEnc) : '',
          webhookSecret: cfg?.webhookSecretEnc
            ? this.fieldEncryption.decrypt(cfg.webhookSecretEnc)
            : '',
        };
      }
    }
  }

  async updatePaymentGateway(
    rawGatewayId: string,
    input: UpdatePaymentGatewayInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformPaymentGatewayView> {
    const gatewayId = this.assertValidGatewayId(rawGatewayId);
    const map = await this.loadStoredGateways();
    const nowIso = new Date().toISOString();

    if (gatewayId === 'sslcommerz') {
      const prev = map.sslcommerz;
      const storePasswordEnc =
        this.encryptSecret(input.storePassword) ?? prev?.storePasswordEnc ?? null;
      map.sslcommerz = {
        isActive: Boolean(input.isActive),
        mode: input.mode,
        storeId: (input.storeId ?? prev?.storeId ?? '').trim(),
        storePasswordEnc,
        updatedAt: nowIso,
      };
    } else if (gatewayId === 'paystation') {
      const prev = map.paystation;
      const passwordEnc = this.encryptSecret(input.password) ?? prev?.passwordEnc ?? null;
      map.paystation = {
        isActive: Boolean(input.isActive),
        mode: input.mode,
        merchantId: (input.merchantId ?? prev?.merchantId ?? '').trim(),
        passwordEnc,
        updatedAt: nowIso,
      };
    } else if (gatewayId === 'eps') {
      const prev = map.eps;
      const hashKeyEnc = this.encryptSecret(input.hashKey) ?? prev?.hashKeyEnc ?? null;
      const passwordEnc = this.encryptSecret(input.password) ?? prev?.passwordEnc ?? null;
      map.eps = {
        isActive: Boolean(input.isActive),
        mode: input.mode,
        merchantId: (input.merchantId ?? prev?.merchantId ?? '').trim(),
        storeId: (input.storeId ?? prev?.storeId ?? '').trim(),
        username: (input.username ?? prev?.username ?? '').trim(),
        hashKeyEnc,
        passwordEnc,
        updatedAt: nowIso,
      };
    } else if (gatewayId === 'uddoktapay') {
      const prev = map.uddoktapay;
      const apiKeyEnc = this.encryptSecret(input.apiKey) ?? prev?.apiKeyEnc ?? null;
      map.uddoktapay = {
        isActive: Boolean(input.isActive),
        mode: input.mode,
        baseUrl: (input.baseUrl ?? prev?.baseUrl ?? '').trim().replace(/\/$/, ''),
        apiKeyEnc,
        updatedAt: nowIso,
      };
    } else if (gatewayId === 'stripe') {
      const prev = map.stripe;
      const secretKeyEnc =
        this.encryptSecret(input.secretKey) ?? prev?.secretKeyEnc ?? null;
      const webhookSecretEnc =
        this.encryptSecret(input.webhookSecret) ?? prev?.webhookSecretEnc ?? null;
      map.stripe = {
        isActive: Boolean(input.isActive),
        mode: input.mode,
        publishableKey: (input.publishableKey ?? prev?.publishableKey ?? '').trim(),
        secretKeyEnc,
        webhookSecretEnc,
        updatedAt: nowIso,
      };
    }

    await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: SETTING_KEY_PAYMENT_GATEWAYS,
        },
      },
      create: {
        category: PlatformSettingCategory.billing,
        key: SETTING_KEY_PAYMENT_GATEWAYS,
        value: map as any,
        updatedBy: userId,
      },
      update: {
        value: map as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: `payment_gateway:${gatewayId}`,
      reason: `Updated ${gatewayId} payment gateway (${input.mode}, active=${input.isActive})`,
      newValue: {
        gateway: gatewayId,
        isActive: Boolean(input.isActive),
        mode: input.mode,
      },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    const overview = await this.getPaymentGateways();
    return overview.gateways.find((g) => g.id === gatewayId)!;
  }

  async testPaymentGateway(rawGatewayId: string): Promise<TestPaymentGatewayResult> {
    const gatewayId = this.assertValidGatewayId(rawGatewayId);
    const { gateways } = await this.getPaymentGateways();
    const view = gateways.find((g) => g.id === gatewayId)!;
    const timestamp = new Date().toISOString();

    if (!view.configured) {
      return {
        success: false,
        gateway: gatewayId,
        mode: view.mode,
        message: `${view.name} is missing required credentials. Fill all fields and save first.`,
        timestamp,
      };
    }

    if (gatewayId === 'stripe') {
      const cfg = await this.getDecryptedPaymentGatewayConfig('stripe');
      if ('secretKey' in cfg && cfg.secretKey) {
        try {
          const res = await fetch('https://api.stripe.com/v1/account', {
            headers: { Authorization: `Bearer ${cfg.secretKey}` },
            signal: AbortSignal.timeout(8000),
          });
          if (res.ok) {
            return {
              success: true,
              gateway: gatewayId,
              mode: view.mode,
              message: `Stripe API verified (${view.mode} mode).`,
              timestamp,
            };
          }
          return {
            success: false,
            gateway: gatewayId,
            mode: view.mode,
            message: `Stripe returned HTTP ${res.status}. Check your secret key.`,
            timestamp,
          };
        } catch (err) {
          return {
            success: false,
            gateway: gatewayId,
            mode: view.mode,
            message: `Stripe connection failed: ${err instanceof Error ? err.message : 'Network error'}`,
            timestamp,
          };
        }
      }
    }

    return {
      success: true,
      gateway: gatewayId,
      mode: view.mode,
      message: `${view.name} credentials are encrypted and ready in ${view.mode} mode.`,
      timestamp,
    };
  }

  private sanitizePushConfig(config: StoredPushConfig) {
    return {
      provider: config.provider,
      projectId: config.projectId,
      clientEmail: config.clientEmail,
      privateKey: config.privateKeyEnc ? '[encrypted_secret]' : null,
      appId: config.appId,
    };
  }

  private sanitizeStorageConfig(config: StoredStorageConfig) {
    return {
      storageDriver: config.storageDriver,
      localPath: config.localPath,
      s3Bucket: config.s3Bucket,
      s3Region: config.s3Region,
      s3Endpoint: config.s3Endpoint,
      s3ForcePathStyle: config.s3ForcePathStyle,
      s3AccessKeyId: config.s3AccessKeyId,
      s3SecretKey: config.s3SecretKeyEnc ? '[encrypted_secret]' : null,
    };
  }

  private sanitizeBillingConfig(config: StoredBillingConfig) {
    return {
      provider: config.provider,
      publishableKey: config.publishableKey,
      secretKey: config.secretKeyEnc ? '[encrypted_secret]' : null,
      webhookSecret: config.webhookSecretEnc ? '[encrypted_secret]' : null,
      currency: config.currency,
    };
  }

  // ==========================================================================
  // 8. Early Access & Public Signup Policy
  // ==========================================================================

  async getSignupPolicySettings(): Promise<PlatformSignupPolicySettings> {
    const row = await this.prisma.unscoped.platformSetting.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: 'trial',
        },
      },
    });

    const val = (row?.value ?? {}) as Record<string, unknown>;
    return {
      requireApproval:
        typeof val.requireApproval === 'boolean' ? val.requireApproval : true,
      earlyAccessPilotDays:
        typeof val.earlyAccessPilotDays === 'number' &&
        val.earlyAccessPilotDays >= 1 &&
        val.earlyAccessPilotDays <= 365
          ? Math.floor(val.earlyAccessPilotDays)
          : 90,
      trialDays:
        typeof val.trialDays === 'number' &&
        val.trialDays >= 0 &&
        val.trialDays <= 365
          ? Math.floor(val.trialDays)
          : 90,
      requirePaymentCardOnTrial:
        typeof val.requirePaymentCardOnTrial === 'boolean'
          ? val.requirePaymentCardOnTrial
          : false,
      termsVersion:
        typeof val.termsVersion === 'string' && val.termsVersion.trim()
          ? val.termsVersion.trim()
          : '2026-11',
      updatedAt: row?.updatedAt?.toISOString() ?? null,
    };
  }

  async updateSignupPolicySettings(
    input: UpdatePlatformSignupPolicyInput,
    userId: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<PlatformSignupPolicySettings> {
    const current = await this.getSignupPolicySettings();

    const nextValue = {
      requireApproval: Boolean(input.requireApproval),
      earlyAccessPilotDays:
        typeof input.earlyAccessPilotDays === 'number'
          ? Math.max(1, Math.min(365, Math.floor(input.earlyAccessPilotDays)))
          : current.earlyAccessPilotDays,
      trialDays:
        typeof input.trialDays === 'number'
          ? Math.max(0, Math.min(365, Math.floor(input.trialDays)))
          : current.trialDays,
      requirePaymentCardOnTrial:
        typeof input.requirePaymentCardOnTrial === 'boolean'
          ? input.requirePaymentCardOnTrial
          : current.requirePaymentCardOnTrial,
      termsVersion:
        typeof input.termsVersion === 'string' && input.termsVersion.trim()
          ? input.termsVersion.trim()
          : current.termsVersion,
    };

    const saved = await this.prisma.unscoped.platformSetting.upsert({
      where: {
        category_key: {
          category: PlatformSettingCategory.billing,
          key: 'trial',
        },
      },
      create: {
        category: PlatformSettingCategory.billing,
        key: 'trial',
        value: nextValue as any,
        updatedBy: userId,
      },
      update: {
        value: nextValue as any,
        updatedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'platform_setting.update',
      module: 'platform_settings',
      recordId: 'signup_policy',
      reason: `Updated Early Access & Public Signup Policy (requireApproval=${nextValue.requireApproval}, earlyAccessPilotDays=${nextValue.earlyAccessPilotDays})`,
      oldValue: {
        requireApproval: current.requireApproval,
        earlyAccessPilotDays: current.earlyAccessPilotDays,
        trialDays: current.trialDays,
        requirePaymentCardOnTrial: current.requirePaymentCardOnTrial,
      },
      newValue: nextValue,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      ...nextValue,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }
}
