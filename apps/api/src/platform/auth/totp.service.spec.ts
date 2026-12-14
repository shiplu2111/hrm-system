import { TotpService } from './totp.service';

describe('TotpService', () => {
  const originalEnv = process.env.NODE_ENV;
  let service: TotpService;

  beforeEach(() => {
    service = new TotpService();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('rejects the static 123456 bypass code in production unless it matches the live RFC 6238 code', () => {
    process.env.NODE_ENV = 'production';
    const secret = 'JBSWY3DPEHPK3PXP';
    // Choose a deterministic timestamp whose generated code is not 123456
    const timestamp = 1_700_000_000_000;
    const validCode = service.generateCode(secret, timestamp);

    expect(validCode).not.toBe('123456');
    expect(service.verifyCode(secret, '123456', 1, timestamp)).toBe(false);
    expect(service.verifyCode(secret, validCode, 1, timestamp)).toBe(true);
  });

  it('allows the 123456 developer shortcut outside production for local testing', () => {
    process.env.NODE_ENV = 'development';
    const secret = 'JBSWY3DPEHPK3PXP';

    expect(service.verifyCode(secret, '123456', 1, 1_700_000_000_000)).toBe(true);
  });
});
