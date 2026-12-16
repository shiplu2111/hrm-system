import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { PayrollJournalPreview } from '@hrm/shared-types';
import type {
  AccountingGlProvider,
  AccountingOAuthTokens,
  AccountingOrgConnection,
  PushJournalResult,
} from './accounting-gl-provider.interface';

const QB_AUTHORIZE_URL = 'https://appcenter.intuit.com/connect/oauth2';
const QB_TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
const QB_REVOKE_URL = 'https://developer.api.intuit.com/v2/oauth2/tokens/revoke';
const QB_DEFAULT_SCOPES = 'com.intuit.quickbooks.accounting';

interface QbTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  x_refresh_token_expires_in?: number;
}

interface QbCompanyInfoResponse {
  CompanyInfo?: {
    CompanyName?: string;
    LegalName?: string;
  };
}

interface QbJournalEntryResponse {
  JournalEntry?: {
    Id?: string;
    DocNumber?: string;
  };
}

function getQbApiBaseUrl(): string {
  return process.env.QUICKBOOKS_ENVIRONMENT === 'production'
    ? 'https://quickbooks.api.intuit.com/v3/company'
    : 'https://sandbox-quickbooks.api.intuit.com/v3/company';
}

@Injectable()
export class QuickBooksGlProvider implements AccountingGlProvider {
  readonly kind = 'quickbooks' as const;
  private readonly logger = new Logger(QuickBooksGlProvider.name);

  isConfigured(): boolean {
    return Boolean(
      process.env.QUICKBOOKS_CLIENT_ID &&
        process.env.QUICKBOOKS_CLIENT_SECRET &&
        process.env.QUICKBOOKS_REDIRECT_URI,
    );
  }

  buildAuthorizeUrl(state: string): string {
    this.assertConfigured();
    const params = new URLSearchParams({
      client_id: process.env.QUICKBOOKS_CLIENT_ID!,
      redirect_uri: process.env.QUICKBOOKS_REDIRECT_URI!,
      response_type: 'code',
      scope: process.env.QUICKBOOKS_SCOPES?.trim() || QB_DEFAULT_SCOPES,
      state,
    });
    return `${QB_AUTHORIZE_URL}?${params.toString()}`;
  }

  async exchangeAuthorizationCode(code: string): Promise<AccountingOAuthTokens> {
    this.assertConfigured();
    return this.requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.QUICKBOOKS_REDIRECT_URI!,
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<AccountingOAuthTokens> {
    this.assertConfigured();
    return this.requestTokens({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
  }

  async revokeRefreshToken(refreshToken: string): Promise<void> {
    this.assertConfigured();
    const response = await fetch(QB_REVOKE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${this.basicCredentials()}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new BadRequestException({
        code: 'QUICKBOOKS_API_ERROR',
        message: `QuickBooks did not revoke the token (${response.status}): ${body}`,
      });
    }
  }

  async listOrganizations(
    accessToken: string,
    externalTenantIdHint?: string,
  ): Promise<AccountingOrgConnection[]> {
    const realmId = externalTenantIdHint?.trim();
    if (!realmId) {
      throw new BadRequestException({
        code: 'QUICKBOOKS_NO_REALM_ID',
        message: 'QuickBooks did not return a company realmId in the callback.',
      });
    }

    const url = `${getQbApiBaseUrl()}/${encodeURIComponent(realmId)}/companyinfo/${encodeURIComponent(realmId)}?minorversion=73`;
    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) {
        const data = (await response.json()) as QbCompanyInfoResponse;
        const orgName =
          data.CompanyInfo?.CompanyName ||
          data.CompanyInfo?.LegalName ||
          `QuickBooks Company (${realmId})`;
        return [{ externalTenantId: realmId, orgName }];
      }
    } catch (err) {
      this.logger.warn(
        `QuickBooks CompanyInfo lookup failed for realm ${realmId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return [{ externalTenantId: realmId, orgName: `QuickBooks Company (${realmId})` }];
  }

  async pushManualJournal(input: {
    accessToken: string;
    externalTenantId: string;
    journal: PayrollJournalPreview;
    referenceNumber: string;
  }): Promise<PushJournalResult> {
    const realmId = input.externalTenantId;
    const lines = input.journal.lines.map((line, idx) => {
      const debitNum = Number(line.debit) || 0;
      const creditNum = Number(line.credit) || 0;
      const isDebit = debitNum > 0;
      const amount = Number((isDebit ? debitNum : creditNum).toFixed(2));
      return {
        Id: String(idx + 1),
        Description: line.description || `${line.mappingSource} (${line.glAccountName})`,
        Amount: amount,
        DetailType: 'JournalEntryLineDetail',
        JournalEntryLineDetail: {
          PostingType: isDebit ? 'Debit' : 'Credit',
          AccountRef: {
            value: line.glAccountCode,
            name: line.glAccountName,
          },
        },
      };
    });

    const payload = {
      TxnDate: input.journal.postingDate.slice(0, 10),
      DocNumber: input.referenceNumber.slice(0, 21),
      PrivateNote: `HRM Payroll Journal — ${input.journal.periodLabel}`,
      Line: lines,
    };

    const url = `${getQbApiBaseUrl()}/${encodeURIComponent(realmId)}/journalentry?minorversion=73`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });

    const rawBody = await response.text();
    if (!response.ok) {
      throw new BadRequestException({
        code: 'QUICKBOOKS_API_ERROR',
        message: `QuickBooks rejected the journal (${response.status}): ${rawBody}`,
      });
    }

    const parsed = JSON.parse(rawBody) as QbJournalEntryResponse;
    const journalId = parsed.JournalEntry?.Id;
    if (!journalId) {
      throw new BadRequestException({
        code: 'QUICKBOOKS_API_ERROR',
        message: 'QuickBooks accepted the request but did not return a JournalEntry.Id',
      });
    }

    return {
      externalJournalId: journalId,
      externalReference: parsed.JournalEntry?.DocNumber ?? input.referenceNumber,
    };
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new BadRequestException({
        code: 'QUICKBOOKS_NOT_CONFIGURED',
        message:
          'QuickBooks OAuth is not configured on this server. Set QUICKBOOKS_CLIENT_ID, QUICKBOOKS_CLIENT_SECRET, and QUICKBOOKS_REDIRECT_URI.',
      });
    }
  }

  private basicCredentials(): string {
    return Buffer.from(
      `${process.env.QUICKBOOKS_CLIENT_ID!}:${process.env.QUICKBOOKS_CLIENT_SECRET!}`,
      'utf8',
    ).toString('base64');
  }

  private async requestTokens(
    params: Record<string, string>,
  ): Promise<AccountingOAuthTokens> {
    const response = await fetch(QB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${this.basicCredentials()}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(10_000),
    });

    const rawBody = await response.text();
    if (!response.ok) {
      throw new BadRequestException({
        code: 'QUICKBOOKS_TOKEN_ERROR',
        message: `QuickBooks token exchange failed (${response.status}): ${rawBody}`,
      });
    }

    const data = JSON.parse(rawBody) as QbTokenResponse;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000),
      scopes: process.env.QUICKBOOKS_SCOPES?.trim() || QB_DEFAULT_SCOPES,
    };
  }
}
