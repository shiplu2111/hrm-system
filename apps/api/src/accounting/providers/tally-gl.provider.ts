import { BadRequestException, Injectable } from '@nestjs/common';
import type { PayrollJournalPreview } from '@hrm/shared-types';
import type {
  AccountingGlProvider,
  AccountingOAuthTokens,
  AccountingOrgConnection,
  PushJournalResult,
} from './accounting-gl-provider.interface';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatTallyDate(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

export function buildTallyVoucherXml(input: {
  companyName: string;
  journal: PayrollJournalPreview;
  referenceNumber: string;
}): string {
  const tallyDate = formatTallyDate(input.journal.postingDate);
  const narration = `HRM Payroll Journal — ${input.journal.periodLabel} (${input.referenceNumber})`;

  const ledgerEntriesXml = input.journal.lines
    .map((line) => {
      const debitNum = Number(line.debit) || 0;
      const creditNum = Number(line.credit) || 0;
      const isDebit = debitNum > 0;
      // In Tally XML, Debits are negative amounts and Credits are positive amounts.
      const amount = isDebit
        ? (-Math.abs(debitNum)).toFixed(2)
        : Math.abs(creditNum).toFixed(2);
      const ledgerName = escapeXml(line.glAccountName || line.glAccountCode);
      return [
        '          <ALLLEDGERENTRIES.LIST>',
        `            <LEDGERNAME>${ledgerName}</LEDGERNAME>`,
        `            <ISDEEMEDPOSITIVE>${isDebit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>`,
        `            <AMOUNT>${amount}</AMOUNT>`,
        '          </ALLLEDGERENTRIES.LIST>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<ENVELOPE>',
    '  <HEADER>',
    '    <TALLYREQUEST>Import Data</TALLYREQUEST>',
    '  </HEADER>',
    '  <BODY>',
    '    <IMPORTDATA>',
    '      <REQUESTDESC>',
    '        <REPORTNAME>Vouchers</REPORTNAME>',
    '        <STATICVARIABLES>',
    `          <SVCURRENTCOMPANY>${escapeXml(input.companyName)}</SVCURRENTCOMPANY>`,
    '        </STATICVARIABLES>',
    '      </REQUESTDESC>',
    '      <REQUESTDATA>',
    '        <TALLYMESSAGE xmlns:UDF="TallyUDF">',
    '          <VOUCHER VCHTYPE="Journal" ACTION="Create">',
    `            <DATE>${tallyDate}</DATE>`,
    `            <VOUCHERNUMBER>${escapeXml(input.referenceNumber)}</VOUCHERNUMBER>`,
    `            <NARRATION>${escapeXml(narration)}</NARRATION>`,
    '            <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>',
    ledgerEntriesXml,
    '          </VOUCHER>',
    '        </TALLYMESSAGE>',
    '      </REQUESTDATA>',
    '    </IMPORTDATA>',
    '  </BODY>',
    '</ENVELOPE>',
  ].join('\n');
}

@Injectable()
export class TallyGlProvider implements AccountingGlProvider {
  readonly kind = 'tally' as const;

  buildAuthorizeUrl(): string {
    throw new BadRequestException({
      code: 'TALLY_DIRECT_CONNECT',
      message: 'Tally uses direct company & XML server configuration instead of OAuth.',
    });
  }

  async exchangeAuthorizationCode(): Promise<AccountingOAuthTokens> {
    throw new BadRequestException({
      code: 'TALLY_DIRECT_CONNECT',
      message: 'Tally uses direct company & XML server configuration instead of OAuth.',
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<AccountingOAuthTokens> {
    return {
      accessToken: refreshToken,
      refreshToken,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      scopes: 'tally:xml',
    };
  }

  async revokeRefreshToken(): Promise<void> {
    // Tally connections are local/XML server configs with no external OAuth grant to revoke.
  }

  async listOrganizations(): Promise<AccountingOrgConnection[]> {
    return [];
  }

  async pushManualJournal(input: {
    accessToken: string;
    externalTenantId: string;
    journal: PayrollJournalPreview;
    referenceNumber: string;
  }): Promise<PushJournalResult> {
    // externalTenantId stores "<companyName>" or "<serverUrl>|<companyName>"
    const [first, second] = input.externalTenantId.split('|');
    const isHttp = /^https?:\/\//i.test(first ?? '');
    const serverUrl = isHttp ? first.trim() : '';
    const companyName = (isHttp ? second : first)?.trim() || 'Default Company';

    const xml = buildTallyVoucherXml({
      companyName,
      journal: input.journal,
      referenceNumber: input.referenceNumber,
    });

    if (!serverUrl) {
      throw new BadRequestException({
        code: 'TALLY_XML_URL_MISSING',
        message:
          'No Tally XML HTTP endpoint is configured for auto-push. Download the Tally XML voucher file from Accounting Exports instead.',
      });
    }

    const response = await fetch(serverUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body: xml,
      signal: AbortSignal.timeout(15_000),
    });

    const responseText = await response.text();
    if (!response.ok) {
      throw new BadRequestException({
        code: 'TALLY_API_ERROR',
        message: `Tally XML server returned HTTP ${response.status}: ${responseText}`,
      });
    }

    if (/<ERRORS>\s*[1-9]\d*\s*<\/ERRORS>/i.test(responseText) || /<LINEERROR>/i.test(responseText)) {
      throw new BadRequestException({
        code: 'TALLY_IMPORT_ERROR',
        message: `Tally reported an XML import error: ${responseText.slice(0, 300)}`,
      });
    }

    const vchIdMatch = responseText.match(/<LASTVCHID>([^<]+)<\/LASTVCHID>/i);
    return {
      externalJournalId: vchIdMatch?.[1]?.trim() || `tally-${input.referenceNumber}`,
      externalReference: input.referenceNumber,
    };
  }
}
