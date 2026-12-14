import {
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { PlatformSettingCategory } from '@prisma/client';
import * as admin from 'firebase-admin';
import type { App } from 'firebase-admin/app';
import type { Messaging } from 'firebase-admin/messaging';
import { createHash } from 'node:crypto';
import { FieldEncryptionService } from '../crypto/field-encryption.service';
import { PrismaService } from '../database/prisma.service';

export interface PushMessageInput {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushSendResult {
  successCount: number;
  invalidTokens: string[];
}

export interface FirebaseCredentialsInput {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export interface ResolvedFirebaseCredentials extends FirebaseCredentialsInput {
  source: 'platform_setting' | 'env';
  signature: string;
}

export interface FirebaseVerifyResult {
  projectId: string;
  fcmApiVerified: boolean;
}

interface StoredPlatformPushValue {
  provider?: string;
  projectId?: string;
  clientEmail?: string;
  privateKeyEnc?: string | null;
  appId?: string | null;
}

const PUSH_CACHE_TTL_MS = 30_000;
const FIREBASE_APP_NAME = 'hrm-fcm-push';
const FCM_VERIFY_TIMEOUT_MS = 8_000;

export function normalizeFirebasePrivateKey(raw: string): string {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  return trimmed
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
}

@Injectable()
export class FirebasePushService implements OnModuleInit {
  private readonly logger = new Logger(FirebasePushService.name);
  private app: App | null = null;
  private activeSignature: string | null = null;
  private cachedDbCredentials: ResolvedFirebaseCredentials | null = null;
  private cacheExpiresAt = 0;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly fieldEncryption?: FieldEncryptionService,
  ) {}

  async onModuleInit(): Promise<void> {
    const configured = await this.hasConfiguredPush();
    if (!configured) {
      this.logger.warn(
        'Firebase FCM is not configured — configure Push (Firebase) in Platform Settings or set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY',
      );
    }
  }

  invalidateCache(): void {
    this.cachedDbCredentials = null;
    this.cacheExpiresAt = 0;
  }

  async refreshCache(): Promise<void> {
    this.invalidateCache();
    await this.disposeActiveApp();
    await this.resolveCredentials();
  }

  isConfigured(): boolean {
    return Boolean(this.cachedDbCredentials || this.getEnvCredentials());
  }

  async hasConfiguredPush(): Promise<boolean> {
    const creds = await this.resolveCredentials();
    return Boolean(creds);
  }

  private buildSignature(projectId: string, clientEmail: string, privateKey: string): string {
    return createHash('sha256')
      .update(`${projectId}\n${clientEmail}\n${privateKey}`)
      .digest('hex');
  }

  private getEnvCredentials(): ResolvedFirebaseCredentials | null {
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.trim();

    if (!projectId || !clientEmail || !privateKeyRaw) {
      return null;
    }

    const privateKey = normalizeFirebasePrivateKey(privateKeyRaw);
    return {
      projectId,
      clientEmail,
      privateKey,
      source: 'env',
      signature: this.buildSignature(projectId, clientEmail, privateKey),
    };
  }

  async resolveCredentials(): Promise<ResolvedFirebaseCredentials | null> {
    const now = Date.now();
    if (now < this.cacheExpiresAt && this.cachedDbCredentials) {
      return this.cachedDbCredentials;
    }

    if (this.prisma && this.fieldEncryption) {
      try {
        const row = await this.prisma.unscoped.platformSetting.findUnique({
          where: {
            category_key: {
              category: PlatformSettingCategory.push,
              key: 'default',
            },
          },
        });

        const val = row?.value as StoredPlatformPushValue | undefined;
        const projectId = val?.projectId?.trim() || '';
        const clientEmail = val?.clientEmail?.trim() || '';
        let privateKey = '';

        if (val?.privateKeyEnc) {
          try {
            privateKey = normalizeFirebasePrivateKey(
              this.fieldEncryption.decrypt(val.privateKeyEnc),
            );
          } catch (decryptErr) {
            this.logger.warn(
              `Unable to decrypt Platform Firebase private key (${decryptErr instanceof Error ? decryptErr.message : String(decryptErr)}); falling back to env vars if configured`,
            );
          }
        }

        if (projectId && clientEmail && privateKey) {
          const resolved: ResolvedFirebaseCredentials = {
            projectId,
            clientEmail,
            privateKey,
            source: 'platform_setting',
            signature: this.buildSignature(projectId, clientEmail, privateKey),
          };
          this.cachedDbCredentials = resolved;
          this.cacheExpiresAt = now + PUSH_CACHE_TTL_MS;
          return resolved;
        }
      } catch (err) {
        this.logger.warn(
          `Failed loading Platform Firebase settings from DB: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    this.cachedDbCredentials = null;
    this.cacheExpiresAt = now + PUSH_CACHE_TTL_MS;
    return this.getEnvCredentials();
  }

  private async disposeActiveApp(): Promise<void> {
    const current = this.app;
    this.app = null;
    this.activeSignature = null;
    if (!current) return;

    try {
      const appMod = await import('firebase-admin/app');
      if (typeof appMod.deleteApp === 'function') {
        await appMod.deleteApp(current);
      }
    } catch {
      // Ignore cleanup failures in mocked unit test environments
    }
  }

  private async getMessaging(): Promise<Messaging | null> {
    const creds = await this.resolveCredentials();
    if (!creds) return null;

    if (!this.app || this.activeSignature !== creds.signature) {
      await this.disposeActiveApp();
      const existingNamed = Array.isArray(admin.apps)
        ? admin.apps.find((candidate) => candidate?.name === FIREBASE_APP_NAME)
        : undefined;
      if (existingNamed) {
        try {
          const appMod = await import('firebase-admin/app');
          await appMod.deleteApp(existingNamed);
        } catch {
          // Ignore stale app cleanup errors
        }
      }

      this.app = admin.initializeApp(
        {
          credential: admin.credential.cert({
            projectId: creds.projectId,
            clientEmail: creds.clientEmail,
            privateKey: creds.privateKey,
          }),
        },
        FIREBASE_APP_NAME,
      );
      this.activeSignature = creds.signature;
    }

    return admin.messaging(this.app);
  }

  async verifyCredentials(
    input: FirebaseCredentialsInput,
  ): Promise<FirebaseVerifyResult> {
    const projectId = input.projectId.trim();
    const clientEmail = input.clientEmail.trim();
    const privateKey = normalizeFirebasePrivateKey(input.privateKey);

    if (!projectId || !clientEmail || !privateKey) {
      throw new Error('Firebase Project ID, Client Email, and Private Key are all required.');
    }

    if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
      throw new Error(
        'Service Account Private Key must be a valid PEM private key starting with -----BEGIN PRIVATE KEY-----.',
      );
    }

    const credential = admin.credential.cert({
      projectId,
      clientEmail,
      privateKey,
    });

    const tokenResult = await credential.getAccessToken();
    if (!tokenResult?.access_token) {
      throw new Error('Google OAuth2 did not return an access token for this service account.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FCM_VERIFY_TIMEOUT_MS);

    try {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenResult.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            validate_only: true,
            message: {
              token: 'fcm-connection-probe-invalid-token',
              notification: { title: 'Probe', body: 'Probe' },
            },
          }),
          signal: controller.signal,
        },
      );

      if (response.ok) {
        return { projectId, fcmApiVerified: true };
      }

      const bodyText = await response.text().catch(() => '');
      let parsedMessage = '';
      let parsedStatus = '';
      try {
        const json = JSON.parse(bodyText) as {
          error?: { message?: string; status?: string };
        };
        parsedMessage = json.error?.message ?? '';
        parsedStatus = json.error?.status ?? '';
      } catch {
        parsedMessage = bodyText;
      }

      // 400 INVALID_ARGUMENT is expected because of the synthetic probe registration token:
      // it proves OAuth auth succeeded AND Firebase Cloud Messaging API (V1) routed to this project.
      if (response.status === 400 && parsedStatus === 'INVALID_ARGUMENT') {
        return { projectId, fcmApiVerified: true };
      }

      if (response.status === 403) {
        throw new Error(
          parsedMessage ||
            `Service account lacks permission or Firebase Cloud Messaging API (V1) is disabled for project "${projectId}".`,
        );
      }

      if (response.status === 404) {
        throw new Error(
          parsedMessage || `Firebase Project ID "${projectId}" was not found.`,
        );
      }

      throw new Error(
        parsedMessage || `FCM API returned HTTP ${response.status} during verification.`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async sendToTokens(input: PushMessageInput): Promise<PushSendResult> {
    const messaging = await this.getMessaging();
    if (!messaging) {
      throw new Error('Firebase FCM is not configured');
    }

    if (input.tokens.length === 0) {
      return { successCount: 0, invalidTokens: [] };
    }

    const response = await messaging.sendEachForMulticast({
      tokens: input.tokens,
      notification: {
        title: input.title,
        body: input.body,
      },
      data: input.data,
      android: { priority: 'high' },
      apns: { payload: { aps: { sound: 'default' } } },
    });

    const invalidTokens: string[] = [];
    response.responses.forEach((result, index) => {
      if (result.success) return;
      const code = result.error?.code ?? '';
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        invalidTokens.push(input.tokens[index]!);
      }
    });

    return {
      successCount: response.successCount,
      invalidTokens,
    };
  }
}
