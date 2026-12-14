import { PlatformSettingCategory } from '@prisma/client';
import { FirebasePushService, normalizeFirebasePrivateKey } from './firebase-push.service';

const sendEachForMulticast = jest.fn();
const getAccessToken = jest.fn();

jest.mock('firebase-admin', () => ({
  apps: [],
  initializeApp: jest.fn(() => ({})),
  credential: {
    cert: jest.fn(() => ({ getAccessToken })),
  },
  messaging: jest.fn(() => ({
    sendEachForMulticast,
  })),
}));

describe('FirebasePushService', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    getAccessToken.mockResolvedValue({ access_token: 'oauth-token-123', expires_in: 3600 });
    process.env = {
      ...originalEnv,
      FIREBASE_PROJECT_ID: 'test-project',
      FIREBASE_CLIENT_EMAIL: 'firebase@test.iam.gserviceaccount.com',
      FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\ntest\\n-----END PRIVATE KEY-----',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('normalizes escaped newlines and quotes in private keys', () => {
    expect(
      normalizeFirebasePrivateKey('"-----BEGIN PRIVATE KEY-----\\nABC\\r\\n-----END PRIVATE KEY-----"'),
    ).toBe('-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----');
  });

  it('reports configured when all env vars are present', () => {
    const service = new FirebasePushService();
    expect(service.isConfigured()).toBe(true);
  });

  it('prefers encrypted PlatformSetting push credentials over env vars', async () => {
    const prisma = {
      unscoped: {
        platformSetting: {
          findUnique: jest.fn().mockResolvedValue({
            category: PlatformSettingCategory.push,
            key: 'default',
            value: {
              provider: 'firebase',
              projectId: 'db-project-id',
              clientEmail: 'db@db-project-id.iam.gserviceaccount.com',
              privateKeyEnc: 'encrypted-pem',
            },
          }),
        },
      },
    };
    const fieldEncryption = {
      decrypt: jest.fn().mockReturnValue('-----BEGIN PRIVATE KEY-----\\nDBKEY\\n-----END PRIVATE KEY-----'),
    };

    const service = new FirebasePushService(prisma as never, fieldEncryption as never);
    expect(await service.hasConfiguredPush()).toBe(true);
    expect(service.isConfigured()).toBe(true);

    const creds = await service.resolveCredentials();
    expect(creds?.source).toBe('platform_setting');
    expect(creds?.projectId).toBe('db-project-id');
    expect(creds?.privateKey).toContain('\nDBKEY\n');
  });

  it('verifies Firebase service account credentials via OAuth token + FCM v1 validate_only probe', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({
          error: {
            code: 400,
            status: 'INVALID_ARGUMENT',
            message: 'The registration token is not a valid FCM registration token',
          },
        }),
    }) as never;

    const service = new FirebasePushService();
    const res = await service.verifyCredentials({
      projectId: 'monohr',
      clientEmail: 'firebase-adminsdk@monohr.iam.gserviceaccount.com',
      privateKey: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----',
    });

    expect(res).toEqual({ projectId: 'monohr', fcmApiVerified: true });
    expect(getAccessToken).toHaveBeenCalled();
  });

  it('fails verification cleanly when FCM v1 returns 403 disabled/forbidden', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () =>
        JSON.stringify({
          error: {
            code: 403,
            status: 'PERMISSION_DENIED',
            message: 'Firebase Cloud Messaging API has not been used in project monohr before or it is disabled.',
          },
        }),
    }) as never;

    const service = new FirebasePushService();
    await expect(
      service.verifyCredentials({
        projectId: 'monohr',
        clientEmail: 'firebase-adminsdk@monohr.iam.gserviceaccount.com',
        privateKey: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----',
      }),
    ).rejects.toThrow('Firebase Cloud Messaging API');
  });

  it('returns invalid tokens from FCM responses', async () => {
    sendEachForMulticast.mockResolvedValue({
      successCount: 1,
      responses: [
        { success: true },
        {
          success: false,
          error: { code: 'messaging/registration-token-not-registered' },
        },
      ],
    });

    const service = new FirebasePushService();
    const result = await service.sendToTokens({
      tokens: ['valid-token', 'stale-token'],
      title: 'Leave approved',
      body: 'Your leave was approved.',
    });

    expect(result.successCount).toBe(1);
    expect(result.invalidTokens).toEqual(['stale-token']);
  });
});
