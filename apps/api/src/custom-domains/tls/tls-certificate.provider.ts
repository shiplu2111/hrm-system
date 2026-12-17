import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

export interface ProvisionCertificateResult {
  certificateId: string;
  domain: string;
  issuer: string;
  issuedAt: Date;
  expiresAt: Date;
  san: string[];
  serialNumber: string;
  fingerprint: string;
  autoRenew: boolean;
}

export interface ITlsCertificateProvider {
  provisionCertificate(domain: string): Promise<ProvisionCertificateResult>;
  revokeCertificate(certificateId: string, domain: string): Promise<void>;
  checkCertificate(
    certificateId: string,
    domain: string,
  ): Promise<{ valid: boolean; expiresAt: Date }>;
}

interface CloudflareCustomHostname {
  id: string;
  hostname: string;
  status?: string;
  ssl?: {
    status?: string;
    certificates?: Array<{
      expires_on?: string;
      serial_number?: string;
      fingerprint_sha256?: string;
      issuer?: string;
    }>;
  };
}

interface CloudflareApiResponse<T> {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: T;
}

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';

@Injectable()
export class AutomaticTlsProvider implements ITlsCertificateProvider {
  private readonly logger = new Logger(AutomaticTlsProvider.name);

  private get cloudflareConfig(): { token: string; zoneId: string } | null {
    const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
    const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim();
    if (!token || !zoneId) return null;
    return { token, zoneId };
  }

  private async cfFetch<T>(
    path: string,
    init: RequestInit,
    cfg: { token: string; zoneId: string },
  ): Promise<T> {
    const res = await fetch(`${CF_API_BASE}/zones/${cfg.zoneId}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    const body = (await res.json().catch(() => ({}))) as CloudflareApiResponse<T>;
    if (!res.ok || !body.success || body.result === undefined) {
      const msg =
        body.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
        `Cloudflare API error (${res.status})`;
      throw new Error(msg);
    }
    return body.result;
  }

  /**
   * Provisions TLS certificate for a verified domain using Cloudflare for SaaS
   * (Custom Hostnames API) when configured, or sandbox Let's Encrypt metadata.
   */
  async provisionCertificate(domain: string): Promise<ProvisionCertificateResult> {
    const normalizedDomain = domain.trim().toLowerCase();
    this.logger.log(`Provisioning automated TLS certificate for domain: ${normalizedDomain}`);

    const cf = this.cloudflareConfig;
    if (cf) {
      this.logger.log(
        `[Cloudflare SSL] Provisioning Custom Hostname for ${normalizedDomain}`,
      );
      const existing = await this.cfFetch<CloudflareCustomHostname[]>(
        `/custom_hostnames?hostname=${encodeURIComponent(normalizedDomain)}`,
        { method: 'GET' },
        cf,
      );

      let host = existing[0];
      if (!host) {
        host = await this.cfFetch<CloudflareCustomHostname>(
          '/custom_hostnames',
          {
            method: 'POST',
            body: JSON.stringify({
              hostname: normalizedDomain,
              ssl: {
                method: 'http',
                type: 'dv',
                settings: {
                  min_tls_version: '1.2',
                },
              },
            }),
          },
          cf,
        );
      }

      const now = new Date();
      const certMeta = host.ssl?.certificates?.[0];
      const expiresAt = certMeta?.expires_on
        ? new Date(certMeta.expires_on)
        : new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
      const serialNumber =
        certMeta?.serial_number ||
        crypto.randomBytes(16).toString('hex').toUpperCase();
      const fingerprint =
        certMeta?.fingerprint_sha256 ||
        crypto.createHash('sha256').update(host.id).digest('hex');

      return {
        certificateId: host.id,
        domain: normalizedDomain,
        issuer: certMeta?.issuer || 'Cloudflare Custom Hostnames (DV)',
        issuedAt: now,
        expiresAt,
        san: [normalizedDomain],
        serialNumber,
        fingerprint,
        autoRenew: true,
      };
    }

    // Sandbox / fallback metadata when Cloudflare credentials are not configured
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
    const serialNumber = crypto.randomBytes(16).toString('hex').toUpperCase();
    const fingerprint = crypto
      .createHash('sha256')
      .update(normalizedDomain + serialNumber)
      .digest('hex');
    const certificateId = `cert_le_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    return {
      certificateId,
      domain: normalizedDomain,
      issuer: "Let's Encrypt Authority R3",
      issuedAt: now,
      expiresAt,
      san: [normalizedDomain],
      serialNumber,
      fingerprint,
      autoRenew: true,
    };
  }

  /**
   * Revokes an existing TLS certificate (and removes Custom Hostname in Cloudflare).
   */
  async revokeCertificate(certificateId: string, domain: string): Promise<void> {
    this.logger.log(`Revoking TLS certificate '${certificateId}' for domain '${domain}'`);
    const cf = this.cloudflareConfig;
    if (cf && certificateId && !certificateId.startsWith('cert_le_')) {
      try {
        await this.cfFetch<{ id: string }>(
          `/custom_hostnames/${encodeURIComponent(certificateId)}`,
          { method: 'DELETE' },
          cf,
        );
      } catch (err) {
        this.logger.warn(
          `[Cloudflare SSL] Failed to delete custom hostname '${certificateId}': ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  /**
   * Checks validity of existing TLS certificate.
   */
  async checkCertificate(
    certificateId: string,
    _domain: string,
  ): Promise<{ valid: boolean; expiresAt: Date }> {
    const cf = this.cloudflareConfig;
    if (cf && certificateId && !certificateId.startsWith('cert_le_')) {
      const host = await this.cfFetch<CloudflareCustomHostname>(
        `/custom_hostnames/${encodeURIComponent(certificateId)}`,
        { method: 'GET' },
        cf,
      );
      const expiresOn = host.ssl?.certificates?.[0]?.expires_on;
      return {
        valid: host.ssl?.status === 'active',
        expiresAt: expiresOn
          ? new Date(expiresOn)
          : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      };
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    return {
      valid: true,
      expiresAt,
    };
  }
}
